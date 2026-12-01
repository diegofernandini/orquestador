/**
 * monitor.js
 * Monitoreo continuo: Ollama health, blackboard changes, alertas de anomalías.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { EventEmitter } from "events";
import { OLLAMA_BASE_URL } from "./config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VAULT_ROOT = path.resolve(__dirname, "../../");
const BLACKBOARD = path.join(VAULT_ROOT, "01_Blackboard/Current_Task.md");

export class Monitor extends EventEmitter {
  constructor() {
    super();
    this.alerts = [];
    this.metrics = { ollamaOnline: false, lastBlackboardChange: null, tasksPending: 0, tasksDone: 0 };
    this._intervals = [];
    this._lastBlackboardHash = "";
  }

  start(intervalMs = 5000) {
    this._intervals.push(setInterval(() => this._checkOllama(), intervalMs));
    this._intervals.push(setInterval(() => this._checkBlackboard(), 3000));
  }

  stop() {
    this._intervals.forEach(clearInterval);
    this._intervals = [];
  }

  async _checkOllama() {
    try {
      const r = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { signal: AbortSignal.timeout(3000) });
      const data = await r.json();
      const online = Array.isArray(data.models);
      if (!this.metrics.ollamaOnline && online) this._alert("info", "Ollama volvió a estar online");
      if (this.metrics.ollamaOnline && !online) this._alert("error", "Ollama se desconectó");
      this.metrics.ollamaOnline = online;
      this.metrics.ollamaModels = data.models?.map((m) => m.name) || [];
    } catch {
      if (this.metrics.ollamaOnline) this._alert("error", "Ollama no responde");
      this.metrics.ollamaOnline = false;
    }
    this.emit("metrics", this.metrics);
  }

  _checkBlackboard() {
    try {
      const content = fs.readFileSync(BLACKBOARD, "utf-8");
      const hash = Buffer.from(content).toString("base64").slice(0, 32);
      if (hash !== this._lastBlackboardHash) {
        this._lastBlackboardHash = hash;
        this.metrics.lastBlackboardChange = new Date().toISOString();
        const pending = (content.match(/\[ \]/g) || []).length;
        const done = (content.match(/\[x\]/gi) || []).length;
        this.metrics.tasksPending = pending;
        this.metrics.tasksDone = done;
        // Alerta si todas las tareas están completas
        if (pending === 0 && done > 0) this._alert("success", `Pipeline completo: ${done} tareas finalizadas`);
        this.emit("blackboard:change", { content, pending, done });
      }
    } catch {}
  }

  _alert(level, message) {
    const alert = { level, message, ts: new Date().toISOString() };
    this.alerts.unshift(alert);
    if (this.alerts.length > 50) this.alerts.pop();
    this.emit("alert", alert);
  }

  addAlert(level, message) { this._alert(level, message); }

  getAlerts() { return this.alerts; }
  getMetrics() { return this.metrics; }
}

export const monitor = new Monitor();
