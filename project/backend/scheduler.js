/**
 * scheduler.js
 * Pipeline automático: Orquestador → Arquitecto → Implementador → Review
 * Una tarea = una sesión. El orquestador decide el flujo.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { EventEmitter } from "events";
import { OLLAMA_BASE_URL } from "./config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VAULT_ROOT = path.resolve(__dirname, "../../");
const BLACKBOARD = path.join(VAULT_ROOT, "01_Blackboard/Current_Task.md");
const OLLAMA_URL = `${OLLAMA_BASE_URL}/api/chat`;

// Pipeline de roles en orden SDLC
const PIPELINE = [
  { role: "orquestador", model: "llama3" },
  { role: "arquitectura", model: "qwen" },
  { role: "implementacion", model: "deepseek" },
  { role: "review", model: "llama3" },
];

const RULES_PATH = (role) =>
  path.join(VAULT_ROOT, "02_Agent_Memory", {
    orquestador: "OrquestadorRules.md",
    arquitectura: "ArquitecturaRules.md",
    implementacion: "ImplementacionRules.md",
    review: "ReviewRules.md",
  }[role] || "OrquestadorRules.md");

export class Scheduler extends EventEmitter {
  constructor() {
    super();
    this.running = false;
    this.currentStep = -1;
    this.log = [];
  }

  _loadRule(role) {
    try { return fs.readFileSync(RULES_PATH(role), "utf-8"); }
    catch { return "Eres un agente de software."; }
  }

  async _callOllama(model, systemPrompt, userInput) {
    const payload = {
      model,
      messages: [
        { role: "system", content: systemPrompt + "\n\nSalida: Markdown puro. Sin preámbulos. Usa [ ] para sub-tareas." },
        { role: "user", content: userInput },
      ],
      stream: false,
      options: { temperature: 0.2 },
    };
    const r = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await r.json();
    let content = data?.message?.content || "";
    // Strip fences
    if (content.startsWith("```")) {
      const lines = content.split("\n");
      content = lines.slice(1, lines[lines.length - 1].startsWith("```") ? -1 : undefined).join("\n");
    }
    return content.trim();
  }

  _writeBlackboard(content) {
    fs.mkdirSync(path.dirname(BLACKBOARD), { recursive: true });
    fs.writeFileSync(BLACKBOARD, content, "utf-8");
  }

  _readBlackboard() {
    try { return fs.readFileSync(BLACKBOARD, "utf-8"); }
    catch { return ""; }
  }

  async runPipeline(initialInput, steps = PIPELINE) {
    if (this.running) throw new Error("Pipeline ya en ejecución");
    this.running = true;
    this.log = [];
    let context = initialInput;

    for (let i = 0; i < steps.length; i++) {
      const { role, model } = steps[i];
      this.currentStep = i;
      this.emit("step:start", { step: i, role, model });

      try {
        const systemPrompt = this._loadRule(role);
        const output = await this._callOllama(model, systemPrompt, context);
        this._writeBlackboard(output);
        this.log.push({ role, model, output, ts: Date.now(), status: "ok" });
        this.emit("step:done", { step: i, role, output });
        context = output; // salida de un agente = entrada del siguiente
      } catch (err) {
        this.log.push({ role, model, error: err.message, ts: Date.now(), status: "error" });
        this.emit("step:error", { step: i, role, error: err.message });
        break;
      }
    }

    this.running = false;
    this.currentStep = -1;
    this.emit("pipeline:done", { log: this.log });
    return this.log;
  }

  getStatus() {
    return {
      running: this.running,
      currentStep: this.currentStep,
      pipeline: PIPELINE,
      log: this.log,
    };
  }
}

export const scheduler = new Scheduler();
