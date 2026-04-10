import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { scheduler } from "./scheduler.js";
import { monitor } from "./monitor.js";
import { taskManager } from "./taskManager.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(cors());
app.use(express.json());

const OLLAMA_URL = "http://localhost:11434/api/chat";
const VAULT_ROOT = path.resolve(__dirname, "../../");
const BLACKBOARD = path.join(VAULT_ROOT, "01_Blackboard/Current_Task.md");
const RULES = {
  orquestador: path.join(VAULT_ROOT, "02_Agent_Memory/OrquestadorRules.md"),
  arquitectura: path.join(VAULT_ROOT, "02_Agent_Memory/ArquitecturaRules.md"),
  implementacion: path.join(VAULT_ROOT, "02_Agent_Memory/ImplementacionRules.md"),
  review: path.join(VAULT_ROOT, "02_Agent_Memory/ReviewRules.md"),
  kiro: path.join(VAULT_ROOT, "02_Agent_Memory/KiroRules.md"),
};

// GET blackboard
app.get("/api/blackboard", (req, res) => {
  try {
    const content = fs.readFileSync(BLACKBOARD, "utf-8");
    res.json({ content });
  } catch {
    res.json({ content: "" });
  }
});

// POST chat -> Ollama proxy
app.post("/api/chat", async (req, res) => {
  const { model = "llama3", role = "orquestador", userInput } = req.body;
  if (!userInput) return res.status(400).json({ error: "userInput requerido" });

  let systemPrompt = "";
  try {
    systemPrompt = fs.readFileSync(RULES[role] || RULES.orquestador, "utf-8");
  } catch {
    systemPrompt = "Eres un agente de software.";
  }

  const payload = {
    model,
    messages: [
      {
        role: "system",
        content:
          systemPrompt +
          "\n\nINSTRUCCIÓN CRÍTICA: Tu salida debe ser ÚNICAMENTE texto en formato Markdown puro, listo para ser sobreescrito en Current_Task.md. No incluyas preámbulos. Usa listas con `[ ]` para sub-tareas. Sé directo y técnico.",
      },
      { role: "user", content: userInput },
    ],
    stream: false,
    options: { temperature: 0.2 },
  };

  try {
    const response = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    let content = data?.message?.content || "";

    // Strip markdown code fences if present
    if (content.startsWith("```")) {
      const lines = content.split("\n");
      content = lines.slice(1, lines[lines.length - 1].startsWith("```") ? -1 : undefined).join("\n");
    }
    content = content.trim();

    // Write to blackboard
    fs.mkdirSync(path.dirname(BLACKBOARD), { recursive: true });
    fs.writeFileSync(BLACKBOARD, content, "utf-8");

    res.json({ content });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET available models from Ollama
app.get("/api/models", async (req, res) => {
  try {
    const r = await fetch("http://localhost:11434/api/tags");
    const data = await r.json();
    res.json(data);
  } catch {
    res.json({ models: [] });
  }
});

// ── AUTOMATION ROUTES ────────────────────────────────────────────────

// SSE stream: eventos del pipeline y monitor en tiempo real
const sseClients = new Set();

app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  sseClients.add(res);
  req.on("close", () => sseClients.delete(res));
});

function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  sseClients.forEach((c) => c.write(msg));
}

// Conectar scheduler y monitor al broadcast SSE
scheduler.on("step:start", (d) => broadcast("step:start", d));
scheduler.on("step:done",  (d) => broadcast("step:done", d));
scheduler.on("step:error", (d) => broadcast("step:error", d));
scheduler.on("pipeline:done", (d) => broadcast("pipeline:done", d));
monitor.on("alert",   (d) => broadcast("alert", d));
monitor.on("metrics", (d) => broadcast("metrics", d));
monitor.on("blackboard:change", (d) => broadcast("blackboard:change", d));

// POST /api/pipeline/run — lanza el pipeline completo
app.post("/api/pipeline/run", async (req, res) => {
  const { input } = req.body;
  if (!input) return res.status(400).json({ error: "input requerido" });
  if (scheduler.running) return res.status(409).json({ error: "Pipeline ya en ejecución" });
  // Lanzar en background, responder inmediatamente
  scheduler.runPipeline(input).catch((e) => monitor.addAlert("error", e.message));
  res.json({ status: "started" });
});

// GET /api/pipeline/status
app.get("/api/pipeline/status", (req, res) => {
  res.json(scheduler.getStatus());
});

// ── TASK MANAGER ─────────────────────────────────────────────────────

app.get("/api/tasks", (req, res) => res.json(taskManager.getAll()));

app.post("/api/tasks", (req, res) => {
  const { title, description, priority, assignedRole } = req.body;
  if (!title) return res.status(400).json({ error: "title requerido" });
  res.json(taskManager.enqueue({ title, description, priority, assignedRole }));
});

app.patch("/api/tasks/:id", (req, res) => {
  const task = taskManager.update(req.params.id, req.body);
  if (!task) return res.status(404).json({ error: "Tarea no encontrada" });
  res.json(task);
});

app.delete("/api/tasks", (req, res) => {
  taskManager.clear();
  res.json({ ok: true });
});

// ── MONITOR ──────────────────────────────────────────────────────────

app.get("/api/monitor/alerts",  (req, res) => res.json(monitor.getAlerts()));
app.get("/api/monitor/metrics", (req, res) => res.json(monitor.getMetrics()));

// ── BOOT ─────────────────────────────────────────────────────────────

export { app };

if (process.env.NODE_ENV !== "test") {
  monitor.start();
  app.listen(3001, () => console.log("Backend running on http://localhost:3001"));
}
