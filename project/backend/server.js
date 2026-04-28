import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";
import { scheduler } from "./scheduler.js";
import { monitor } from "./monitor.js";
import { taskManager } from "./taskManager.js";
import { requireAuth, requireAdmin, loginUser, loadUsers, saveUsers } from "./auth.js";
import { metrics } from "./metrics.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(cors());
app.use(express.json());

const OLLAMA_URL = "http://localhost:11434/api/chat";
const VAULT_ROOT = path.resolve(__dirname, "../../");
const BLACKBOARD = path.join(VAULT_ROOT, "01_Blackboard/Current_Task.md");
const KB_PATH = path.join(__dirname, "../knowledge_management/knowledge_db.json");
const NOTIF_PATH = path.join(__dirname, "notification_queue.json");

const RULES = {
  orquestador: path.join(VAULT_ROOT, "02_Agent_Memory/OrquestadorRules.md"),
  arquitectura: path.join(VAULT_ROOT, "02_Agent_Memory/ArquitecturaRules.md"),
  implementacion: path.join(VAULT_ROOT, "02_Agent_Memory/ImplementacionRules.md"),
  review: path.join(VAULT_ROOT, "02_Agent_Memory/ReviewRules.md"),
  kiro: path.join(VAULT_ROOT, "02_Agent_Memory/KiroRules.md"),
};

// ── BLACKBOARD ────────────────────────────────────────────────────────

app.get("/api/blackboard", (req, res) => {
  try { res.json({ content: fs.readFileSync(BLACKBOARD, "utf-8") }); }
  catch { res.json({ content: "" }); }
});

app.get("/api/pipeline/state", (req, res) => {
  try {
    const content = fs.readFileSync(BLACKBOARD, "utf-8");
    const completed = [];
    if (/## 1\. Plan del Orquestador/.test(content)) completed.push("orquestador");
    if (/## 2\. (Arquitectura|Diseño)/.test(content)) completed.push("arquitectura");
    if (/## 3\. Implementaci/.test(content)) completed.push("implementacion");
    if (/## 4\. Review/.test(content)) completed.push("review");

    // Inferir project name desde ### FILE: <name>/
    const projMatch = content.match(/###\s*FILE:\s*([^/\n]+)\//);
    const projectName = projMatch ? projMatch[1].trim() : null;

    // Recuperar goal original
    const goalMatch = content.match(/^# Goal:\s*(.+)$/m);
    const goal = goalMatch ? goalMatch[1].trim() : null;

    const nextStep = completed.length < 4 ? completed.length : null;
    const hasPending = completed.length > 0 && completed.length < 4;
    res.json({ completed, projectName, nextStep, hasPending, goal, pipelineRunning });
  } catch {
    res.json({ completed: [], projectName: null, nextStep: null, hasPending: false, pipelineRunning });
  }
});

// Permite al frontend resetear el lock si quedó colgado (ej: tras un refresh)
app.post("/api/pipeline/reset-lock", (req, res) => {
  const wasRunning = pipelineRunning;
  // Abortar el stream de Ollama activo si lo hay
  if (pipelineAbortController) {
    pipelineAbortController.abort();
    pipelineAbortController = null;
  }
  pipelineRunning = false;
  // Marcar todos los runs "running" como aborted en disco
  metrics.recoverStale();
  res.json({ ok: true, wasRunning });
});

// ── CHAT → OLLAMA (streaming) ─────────────────────────────────────────

app.post("/api/chat/stream", async (req, res) => {
  const { model = "llama3.1", role = "orquestador", userInput } = req.body;
  if (!userInput) return res.status(400).json({ error: "userInput requerido" });

  let systemPrompt = "";
  try { systemPrompt = fs.readFileSync(RULES[role] || RULES.orquestador, "utf-8"); }
  catch { systemPrompt = "Eres un agente de software."; }

  const payload = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userInput },
    ],
    stream: true,
    options: { temperature: 0.2 },
  };

  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Transfer-Encoding", "chunked");

  try {
    const ollamaRes = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    let fullContent = "";
    const reader = ollamaRes.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      for (const line of chunk.split("\n")) {
        if (!line.trim()) continue;
        try {
          const json = JSON.parse(line);
          fullContent += json?.message?.content || "";
          res.write(line + "\n");
        } catch {}
      }
    }

    // Guardar en blackboard al terminar
    if (fullContent) {
      fs.mkdirSync(path.dirname(BLACKBOARD), { recursive: true });
      fs.writeFileSync(BLACKBOARD, fullContent.trim(), "utf-8");
    }
    res.end();
  } catch (err) {
    res.end();
  }
});

// ── CHAT → OLLAMA (no-stream, compatibilidad) ─────────────────────────

app.post("/api/chat", async (req, res) => {
  const { model = "llama3.1", role = "orquestador", userInput } = req.body;
  if (!userInput) return res.status(400).json({ error: "userInput requerido" });

  let systemPrompt = "";
  try { systemPrompt = fs.readFileSync(RULES[role] || RULES.orquestador, "utf-8"); }
  catch { systemPrompt = "Eres un agente de software."; }

  const payload = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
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
    const content = (data?.message?.content || "").trim();
    fs.mkdirSync(path.dirname(BLACKBOARD), { recursive: true });
    fs.writeFileSync(BLACKBOARD, content, "utf-8");
    res.json({ content });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── MODELS ────────────────────────────────────────────────────────────

app.get("/api/models", async (req, res) => {
  try {
    const r = await fetch("http://localhost:11434/api/tags");
    res.json(await r.json());
  } catch { res.json({ models: [] }); }
});

// ── KNOWLEDGE BASE (mensajes de agentes) ─────────────────────────────

function loadKB() {
  try { return JSON.parse(fs.readFileSync(KB_PATH, "utf-8")); }
  catch { return []; }
}

function saveKB(entries) {
  fs.mkdirSync(path.dirname(KB_PATH), { recursive: true });
  fs.writeFileSync(KB_PATH, JSON.stringify(entries, null, 2), "utf-8");
}

app.get("/api/messages", (req, res) => {
  res.json(loadKB());
});

app.post("/api/messages", (req, res) => {
  const { message, agent = "user" } = req.body;
  if (!message) return res.status(400).json({ error: "message requerido" });
  const entries = loadKB();
  const record = { ts: new Date().toISOString(), agent, content: message };
  entries.push(record);
  saveKB(entries);
  broadcast("kb:update", record);
  res.status(201).json(record);
});

app.delete("/api/messages", (req, res) => {
  saveKB([]);
  res.json({ ok: true });
});

// ── NOTIFICATIONS ─────────────────────────────────────────────────────

function loadNotifQueue() {
  try { return JSON.parse(fs.readFileSync(NOTIF_PATH, "utf-8")); }
  catch { return []; }
}

// Poll notification_queue.json y emitir via SSE
setInterval(() => {
  const queue = loadNotifQueue();
  if (queue.length > 0) {
    queue.forEach((n) => broadcast("alert", n));
    fs.writeFileSync(NOTIF_PATH, "[]", "utf-8");
  }
}, 2000);

// ── SSE ───────────────────────────────────────────────────────────────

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

scheduler.on("step:start",   (d) => broadcast("step:start", d));
scheduler.on("step:done",    (d) => broadcast("step:done", d));
scheduler.on("step:error",   (d) => broadcast("step:error", d));
scheduler.on("pipeline:done",(d) => broadcast("pipeline:done", d));
monitor.on("alert",          (d) => broadcast("alert", d));
monitor.on("metrics",        (d) => broadcast("metrics", d));
monitor.on("blackboard:change", (d) => broadcast("blackboard:change", d));

// ── FILE SYSTEM TREE ─────────────────────────────────────────────────

const IGNORED = new Set(["node_modules", ".git", "dist", ".obsidian", ".vscode", "02_Agent_Memory", "03_Knowledge_Base", "01_Blackboard", "project"]);

function buildTree(dirPath, depth = 0) {
  if (depth > 4) return [];
  let entries;
  try { entries = fs.readdirSync(dirPath, { withFileTypes: true }); }
  catch { return []; }

  return entries
    .filter((e) => !IGNORED.has(e.name) && !e.name.startsWith("."))
    .map((e) => {
      if (e.isDirectory()) {
        return { name: e.name, type: "dir", children: buildTree(path.join(dirPath, e.name), depth + 1) };
      }
      const stat = fs.statSync(path.join(dirPath, e.name));
      return { name: e.name, type: "file", size: stat.size };
    })
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

app.get("/api/fs/tree", (req, res) => {
  const root = path.join(VAULT_ROOT, "proyectos");
  const tree = buildTree(root, 0)
    .filter((e) => e.type === "dir");
  res.json({ tree });
});

const VAULT_ROOT_PY = path.resolve(__dirname, "../../");
const AGENT_RULES = {
  orquestador:    { file: "OrquestadorRules.md",    model: "llama3.1" },
  arquitectura:   { file: "ArquitecturaRules.md",   model: "qwen2.5:7b" },
  implementacion: { file: "ImplementacionRules.md", model: "qwen2.5:32b" },
  review:         { file: "ReviewRules.md",          model: "llama3.1" },
};

const STEP_LABELS = {
  orquestador:    "1/4 Orquestador",
  arquitectura:   "2/4 Arquitecto",
  implementacion: "3/4 Implementador",
  review:         "4/4 Review",
};

const STEP_COLORS = {
  orquestador:    "#7c3aed",
  arquitectura:   "#0ea5e9",
  implementacion: "#22c55e",
  review:         "#eab308",
};

function loadRule(role) {
  try {
    const p = path.join(VAULT_ROOT_PY, "02_Agent_Memory", AGENT_RULES[role].file);
    return fs.readFileSync(p, "utf-8");
  } catch { return "Eres un agente de software."; }
}

function getProjectTree(projectPath) {
  let tree = "";
  let filesFound = false;
  function walk(dir, level) {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      if (["node_modules", ".git", "dist"].includes(e.name)) continue;
      const indent = "    ".repeat(level);
      if (e.isDirectory()) {
        tree += `${indent}${e.name}/\n`;
        walk(path.join(dir, e.name), level + 1);
      } else {
        filesFound = true;
        tree += `${indent}${e.name}\n`;
      }
    }
  }
  walk(projectPath, 1);
  return filesFound ? tree : "    (Directorio nuevo o vacío. Crea toda la estructura necesaria.)\n";
}

function extractAndSaveFiles(response, projectName, baseDir) {
  const PROJECTS_DIR = path.join(baseDir, "proyectos");
  const projectRoot = path.resolve(path.join(PROJECTS_DIR, projectName));

  // Garantía: projectRoot debe estar dentro de PROJECTS_DIR
  if (!projectRoot.startsWith(path.resolve(PROJECTS_DIR) + path.sep)) {
    console.error(`[extractAndSaveFiles] projectRoot inseguro: ${projectRoot}`);
    return [];
  }

  const pattern = /###\s*FILE:\s*([^\n]+)\n[\s\S]*?```(?:\w+)?\n([\s\S]*?)```/g;
  const saved = [];
  let match;

  while ((match = pattern.exec(response)) !== null) {
    const rawPath = match[1].trim().replace(/\\/g, "/").replace(/^\//, "");
    const content = match[2];

    // Quitar el primer segmento (siempre es el nombre del proyecto o un alias)
    // Si el path tiene al menos un '/', quitar el primer parte
    let relative = rawPath.includes("/") ? rawPath.split("/").slice(1).join("/") : rawPath;

    // Normalizar y rechazar path traversal
    relative = path.normalize(relative);
    if (relative.startsWith("..")) {
      console.warn(`[extractAndSaveFiles] Path inseguro ignorado: ${rawPath}`);
      continue;
    }

    const full = path.resolve(path.join(projectRoot, relative));

    // Validar que el destino esté dentro de projectRoot
    if (!full.startsWith(projectRoot + path.sep) && full !== projectRoot) {
      console.warn(`[extractAndSaveFiles] Path fuera de proyectos/ bloqueado: ${rawPath} → ${full}`);
      continue;
    }

    fs.mkdirSync(path.dirname(full), { recursive: true });
    try {
      fs.writeFileSync(full, content, "utf-8");
      console.log(`    [write] ${full}`);
      saved.push(path.join(projectName, relative));
    } catch (e) {
      console.error(`[extractAndSaveFiles] Error escribiendo ${full}: ${e.message}`);
    }
  }
  return saved;
}

async function streamOllama(model, systemPrompt, userInput, onToken, signal) {
  const payload = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user",   content: userInput },
    ],
    stream: true,
    options: { temperature: 0.2, repeat_penalty: 1.15, repeat_last_n: 128 },
  };
  const res = await fetch(OLLAMA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const line of decoder.decode(value, { stream: true }).split("\n")) {
      if (!line.trim()) continue;
      try {
        const json = JSON.parse(line);
        const token = json?.message?.content || "";
        if (token) { full += token; onToken(token); }
      } catch {}
    }
  }
  return full;
}

// ── IMPROVE MODE UTILITIES ───────────────────────────────────────────

const IMPROVE_IGNORE = new Set(["node_modules", ".git", "dist", "__pycache__"]);

function hasExistingFiles(projectPath) {
  function walk(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
    for (const e of entries) {
      if (IMPROVE_IGNORE.has(e.name) || e.name.startsWith(".")) continue;
      if (e.isDirectory()) { if (walk(path.join(dir, e.name))) return true; }
      else return true;
    }
    return false;
  }
  return walk(projectPath);
}

function getProjectFiles(projectPath, maxChars = 50000) {
  const files = [];
  function walk(dir, depth = 0) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (IMPROVE_IGNORE.has(e.name) || e.name.startsWith(".")) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else {
        let size = 0;
        try { size = fs.statSync(full).size; } catch {}
        files.push({ full, rel: path.relative(projectPath, full), depth, size });
      }
    }
  }
  walk(projectPath);
  files.sort((a, b) => a.depth - b.depth || a.size - b.size);

  let output = "";
  const omitted = [];
  for (const f of files) {
    let content;
    try { content = fs.readFileSync(f.full, "utf-8"); } catch { continue; }
    const ext = path.extname(f.rel).slice(1) || "txt";
    const block = `### EXISTING FILE: ${f.rel}\n\`\`\`${ext}\n${content}\n\`\`\`\n\n`;
    if (output.length + block.length > maxChars) { omitted.push(f.rel); continue; }
    output += block;
  }
  if (omitted.length) output += `<!-- Archivos omitidos por límite de contexto: ${omitted.join(", ")} -->`;
  return output;
}

// ── PIPELINE LOCK ─────────────────────────────────────────────────────
let pipelineRunning = false;
let pipelineAbortController = null; // para cancelar el stream de Ollama activo

app.post("/api/pipeline/run-stream", async (req, res) => {
  const { goal, projectName = "project", fromStep = 0, arqModel } = req.body;
  if (!goal) return res.status(400).json({ error: "goal requerido" });

  if (pipelineRunning) {
    return res.status(409).json({ error: "Ya hay un pipeline en ejecución. Espera a que termine o detén el actual." });
  }
  pipelineRunning = true;
  pipelineAbortController = new AbortController();

  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Transfer-Encoding", "chunked");

  const send = (obj) => res.write(JSON.stringify(obj) + "\n");
  const baseDir = VAULT_ROOT_PY;
  const runId = metrics.start(goal, projectName, req.user?.username || "anonymous");

  // Si reanudamos, intentar recuperar contexto previo del blackboard
  let orqResult = "", arqResult = "", impResult = "";
  if (fromStep > 0) {
    try {
      const prev = fs.readFileSync(BLACKBOARD, "utf-8");
      const orqMatch = prev.match(/## 1\. Plan del Orquestador\n([\s\S]*?)(?=\n## 2\.|$)/);
      const arqMatch = prev.match(/## 2\. Arquitectura\n([\s\S]*?)(?=\n## 3\.|$)/);
      const impMatch = prev.match(/## 3\. Implementación\n([\s\S]*?)(?=\n## 4\.|$)/);
      if (orqMatch) orqResult = orqMatch[1].trim();
      if (arqMatch) arqResult = arqMatch[1].trim();
      if (impMatch) impResult = impMatch[1].trim();
    } catch {}
    // Si el contexto necesario para el paso no está disponible, retroceder al inicio
    if (fromStep >= 1 && !orqResult) fromStep = 0;
    if (fromStep >= 2 && !arqResult) fromStep = 1;
    if (fromStep >= 3 && !impResult) fromStep = 2;
  }

  try {
    // Detectar modo de operación
    const projectPath = path.join(baseDir, projectName);
    const improveMode = hasExistingFiles(projectPath);
    send({ type: "mode", value: improveMode ? "improve" : "create" });
    const existingFiles = improveMode ? getProjectFiles(projectPath, 12000) : "";

    // Notificar si el paso fue ajustado por falta de contexto
    if (fromStep > 0 && !orqResult) { fromStep = 0; send({ type: "info", message: "⚠ Contexto previo no encontrado — reiniciando desde el orquestador" }); }
    else if (fromStep > 1 && !arqResult) { fromStep = 1; send({ type: "info", message: "⚠ Contexto del arquitecto no encontrado — reiniciando desde arquitectura" }); }
    else if (fromStep > 2 && !impResult) { fromStep = 2; send({ type: "info", message: "⚠ Contexto del implementador no encontrado — reiniciando desde implementación" }); }

    // 1. ORQUESTADOR
    if (fromStep <= 0) {
      send({ type: "step_start", label: STEP_LABELS.orquestador, model: AGENT_RULES.orquestador.model, color: STEP_COLORS.orquestador, role: "orquestador" });
      const t1 = Date.now(); let orqTokens = 0;
      const orqPrompt = loadRule("orquestador") + "\n\nINSTRUCCIÓN: Descompón la siguiente tarea en requerimientos claros. Sé directo.";
      orqResult = await streamOllama(AGENT_RULES.orquestador.model, orqPrompt, goal, (t) => { send({ type: "token", token: t }); orqTokens += t.length; }, pipelineAbortController?.signal);
      metrics.recordStep(runId, "orquestador", AGENT_RULES.orquestador.model, Date.now() - t1, orqTokens);
      send({ type: "step_done", role: "orquestador" });
      // Persistir progreso
      fs.mkdirSync(path.dirname(BLACKBOARD), { recursive: true });
      fs.writeFileSync(BLACKBOARD, `# Goal: ${goal}\n\n## 1. Plan del Orquestador\n${orqResult}\n`, "utf-8");
    }

    // 2. ARQUITECTURA
    if (fromStep <= 1) {
      const resolvedArqModel = arqModel || AGENT_RULES.arquitectura.model;
      send({ type: "step_start", label: STEP_LABELS.arquitectura, model: resolvedArqModel, color: STEP_COLORS.arquitectura, role: "arquitectura" });
      const t2 = Date.now(); let arqTokens = 0;
      fs.mkdirSync(projectPath, { recursive: true });
      const tree = getProjectTree(projectPath);
      const arqSys = improveMode
        ? loadRule("arquitectura") + "\n\nMODO OPTIMIZACIÓN: El proyecto YA TIENE código existente. Diseña SOLO los cambios necesarios. Indica qué archivos se modifican, añaden o eliminan. NUNCA escribas bloques de código."
        : loadRule("arquitectura");
      const arqInput = improveMode
        ? `Plan del Orquestador:\n${orqResult}\n\nEstructura actual del directorio '${projectName}/':\n${tree}\n\nContenido de archivos existentes (resumen):\n${getProjectFiles(projectPath, 6000)}`
        : `Plan del Orquestador:\n${orqResult}\n\nEstructura actual del directorio '${projectName}/':\n${tree}`;
      arqResult = await streamOllama(resolvedArqModel, arqSys, arqInput, (t) => { send({ type: "token", token: t }); arqTokens += t.length; }, pipelineAbortController?.signal);
      metrics.recordStep(runId, "arquitectura", resolvedArqModel, Date.now() - t2, arqTokens);
      send({ type: "step_done", role: "arquitectura" });
      // Persistir progreso
      try {
        const prev = fs.readFileSync(BLACKBOARD, "utf-8");
        fs.writeFileSync(BLACKBOARD, prev + `\n## 2. Arquitectura\n${arqResult}\n`, "utf-8");
      } catch {
        fs.writeFileSync(BLACKBOARD, `# Goal: ${goal}\n\n## 2. Arquitectura\n${arqResult}\n`, "utf-8");
      }
    }

    // 3. IMPLEMENTACIÓN
    if (fromStep <= 2) {
      send({ type: "step_start", label: STEP_LABELS.implementacion, model: AGENT_RULES.implementacion.model, color: STEP_COLORS.implementacion, role: "implementacion" });
      const t3 = Date.now(); let impTokens = 0;
      const impSys = improveMode
        ? loadRule("implementacion").replace("<proyecto>", projectName) + "\n\nMODO OPTIMIZACIÓN: MODIFICA o EXTIENDE los archivos existentes. Preserva la lógica no afectada."
        : loadRule("implementacion").replace("<proyecto>", projectName);
      const impInput = improveMode
        ? `Arquitectura:\n${arqResult}\n\nContenido de archivos existentes (resumen):\n${getProjectFiles(projectPath, 4000)}`
        : `Arquitectura:\n${arqResult}`;
      impResult = await streamOllama(AGENT_RULES.implementacion.model, impSys, impInput, (t) => { send({ type: "token", token: t }); impTokens += t.length; }, pipelineAbortController?.signal);
      metrics.recordStep(runId, "implementacion", AGENT_RULES.implementacion.model, Date.now() - t3, impTokens);
      send({ type: "step_done", role: "implementacion" });

      const saved = extractAndSaveFiles(impResult, projectName, baseDir);
      if (saved.length) send({ type: "files_saved", files: saved });
      else send({ type: "files_saved", files: [], note: "No se detectaron archivos con formato ### FILE:" });

      // Persistir progreso
      try {
        const prev = fs.readFileSync(BLACKBOARD, "utf-8");
        fs.writeFileSync(BLACKBOARD, prev + `\n## 3. Implementación\n${impResult}\n`, "utf-8");
      } catch {
        fs.writeFileSync(BLACKBOARD, `# Goal: ${goal}\n\n## 3. Implementación\n${impResult}\n`, "utf-8");
      }
    }

    // 4. REVIEW
    if (fromStep <= 3) {
      send({ type: "step_start", label: STEP_LABELS.review, model: AGENT_RULES.review.model, color: STEP_COLORS.review, role: "review" });
      const t4 = Date.now(); let revTokens = 0;
      const revSys = loadRule("review");
      const revResult = await streamOllama(AGENT_RULES.review.model, revSys, `Arquitectura:\n${arqResult}\n\nCódigo:\n${impResult}`, (t) => { send({ type: "token", token: t }); revTokens += t.length; }, pipelineAbortController?.signal);
      metrics.recordStep(runId, "review", AGENT_RULES.review.model, Date.now() - t4, revTokens);
      send({ type: "step_done", role: "review" });

      const blackboardContent = `# Goal: ${goal}\n\n# Tarea Actual / Resultado del Pipeline\n\n## 1. Plan del Orquestador\n${orqResult}\n\n## 2. Arquitectura\n${arqResult}\n\n## 3. Implementación\n${impResult}\n\n## 4. Review\n${revResult}\n`;
      fs.mkdirSync(path.dirname(BLACKBOARD), { recursive: true });
      fs.writeFileSync(BLACKBOARD, blackboardContent, "utf-8");
    }

    metrics.finish(runId, "done");
    send({ type: "done", projectPath: projectName });
  } catch (err) {
    const isAbort = err.name === "AbortError" || err.message?.includes("abort");
    metrics.finish(runId, isAbort ? "aborted" : "error");
    if (!isAbort) send({ type: "error", message: err.message });
    else send({ type: "aborted" });
  } finally {
    pipelineRunning = false;
    pipelineAbortController = null;
  }

  res.end();
});

// ── EXECUTOR AGENT ───────────────────────────────────────────────────

const EXECUTION_KEYWORDS = [
  "levanta", "levantar", "lanza", "lanzar", "inicia", "iniciar", "arranca", "arrancar",
  "corre", "correr", "ejecuta", "ejecutar", "run", "start", "deploy", "preview",
  "instala", "instalar", "install", "build", "compila", "compilar",
  "detén", "detener", "para", "stop", "reinicia", "reiniciar", "restart",
  "abre", "abrir", "open", "sirve", "servir", "serve",
];

function isExecutionIntent(text) {
  const lower = text.toLowerCase();
  return EXECUTION_KEYWORDS.some((kw) => lower.includes(kw));
}

app.post("/api/intent", (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ error: "text requerido" });
  res.json({ isExecution: isExecutionIntent(text) });
});

app.post("/api/executor/run-stream", async (req, res) => {
  const { goal, projectName = "project" } = req.body;
  if (!goal) return res.status(400).json({ error: "goal requerido" });

  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Transfer-Encoding", "chunked");

  const send = (obj) => res.write(JSON.stringify(obj) + "\n");
  const projectPath = path.join(VAULT_ROOT_PY, "proyectos", projectName);

  // ── Leer contexto real del proyecto ──────────────────────────────
  function buildProjectContext(dir) {
    let ctx = "";

    // 1. Árbol de archivos (sin node_modules/dist/.git)
    const IGNORE = new Set(["node_modules", "dist", ".git", ".obsidian", "__pycache__"]);
    function tree(d, level = 0) {
      let out = "";
      let entries;
      try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return ""; }
      for (const e of entries) {
        if (IGNORE.has(e.name) || e.name.startsWith(".")) continue;
        out += "  ".repeat(level) + (e.isDirectory() ? `${e.name}/` : e.name) + "\n";
        if (e.isDirectory() && level < 3) out += tree(path.join(d, e.name), level + 1);
      }
      return out;
    }
    ctx += `\n## Estructura de archivos\n${tree(dir) || "(vacío)"}`;

    // 2. Todos los package.json encontrados (máx profundidad 3)
    function findPackageJsons(d, level = 0) {
      if (level > 3) return;
      let entries;
      try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (IGNORE.has(e.name) || e.name.startsWith(".")) continue;
        if (!e.isDirectory() && e.name === "package.json") {
          try {
            const pkg = JSON.parse(fs.readFileSync(path.join(d, e.name), "utf-8"));
            const rel = path.relative(dir, path.join(d, e.name));
            const scripts = pkg.scripts
              ? Object.entries(pkg.scripts).map(([k, v]) => `    "${k}": "${v}"`).join("\n")
              : "    (ninguno)";
            const deps = pkg.dependencies ? Object.keys(pkg.dependencies).join(", ") : "(ninguno)";
            ctx += `\n## ${rel}\n- name: ${pkg.name || "?"}\n- main: ${pkg.main || "?"}\n- scripts:\n${scripts}\n- dependencies: ${deps}`;
          } catch {}
        }
        if (e.isDirectory()) findPackageJsons(path.join(d, e.name), level + 1);
      }
    }
    findPackageJsons(dir);

    // 3. README si existe
    for (const name of ["README.md", "readme.md", "README.txt"]) {
      const rp = path.join(dir, name);
      try {
        const content = fs.readFileSync(rp, "utf-8").slice(0, 1500);
        ctx += `\n## ${name}\n${content}`;
        break;
      } catch {}
    }

    return ctx;
  }

  const projectContext = buildProjectContext(projectPath);

  const execSys = `Eres el Agente Ejecutador. Analizas el contexto del proyecto y traduces la intención del usuario a comandos de shell exactos.
REGLAS:
- Primero analiza la estructura del proyecto y sus package.json para entender cómo se levanta.
- Solo devuelves comandos de shell, uno por línea, sin explicaciones ni texto adicional.
- No escribes código fuente.
- Usa ÚNICAMENTE los scripts que existen en los package.json provistos. NUNCA inventes scripts.
- Si el script necesario no existe, usa el comando directo (ej: node server.js).
- No incluyas comandos cd. El directorio de trabajo ya es el del proyecto.
- No encadenes comandos con &&, uno por línea.`;

  const execInput = `Proyecto: ${projectName}\nRuta: ${projectPath}\n${projectContext}\n\nIntención del usuario: ${goal}\n\nDevuelve solo los comandos necesarios, uno por línea.`;

  send({ type: "step_start", label: "Ejecutador", model: MODEL_EJECUTADOR, color: "#f97316" });

  let rawCommands = "";
  try {
    rawCommands = await streamOllama(MODEL_EJECUTADOR, execSys, execInput, (t) => {
      send({ type: "token", token: t });
    });
  } catch (err) {
    send({ type: "error", message: err.message });
    res.end();
    return;
  }

  const commands = rawCommands
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("//") && !l.startsWith("```") && !l.startsWith("cd "));

  send({ type: "commands_ready", commands, projectPath });
  res.end();
});

app.post("/api/executor/exec", async (req, res) => {
  const { commands, projectName = "project" } = req.body;
  if (!commands?.length) return res.status(400).json({ error: "commands requerido" });

  const projectPath = path.join(VAULT_ROOT_PY, "proyectos", projectName);
  const results = [];

  // Filtrar comandos cd — el backend ya usa cwd correcto
  const filtered = commands.filter((cmd) => !cmd.trim().startsWith("cd "));

  for (const cmd of filtered) {
    try {
      const { execSync } = await import("child_process");
      const output = execSync(cmd, { cwd: projectPath, encoding: "utf-8", timeout: 30000 });
      results.push({ cmd, ok: true, output: output.trim() });
    } catch (err) {
      results.push({ cmd, ok: false, error: err.message });
    }
  }

  res.json({ results });
});

const MODEL_EJECUTADOR = "llama3.1";



// ── APP RUNNER (preview) ──────────────────────────────────────────────

const runningApps = new Map(); // projectName → { process, port, logs[] }

function detectAppConfig(projectPath) {
  const IGNORE = new Set(["node_modules", "dist", ".git", "__pycache__"]);
  const configs = [];

  function walk(dir, depth = 0) {
    if (depth > 4) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (!e.isDirectory() || IGNORE.has(e.name) || e.name.startsWith(".")) continue;
      const pkgPath = path.join(dir, e.name, "package.json");
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
        const scripts = pkg.scripts || {};
        for (const [name, cmdStr] of Object.entries(scripts)) {
          configs.push({
            label: `${path.relative(projectPath, path.join(dir, e.name)) || e.name} · npm run ${name}`,
            cmd: `npm run ${name}`,
            cwd: path.join(dir, e.name),
            port: guessPort(path.join(dir, e.name), name),
          });
        }
        // node main solo si el archivo existe
        if (pkg.main && !Object.keys(scripts).length) {
          const mainAbs = path.join(dir, e.name, pkg.main);
          if (fs.existsSync(mainAbs)) {
            configs.push({
              label: `${e.name} · node ${pkg.main}`,
              cmd: `node ${pkg.main}`,
              cwd: path.join(dir, e.name),
              port: 3000,
            });
          }
        }
      } catch {}
      walk(path.join(dir, e.name), depth + 1);
    }
    // también raíz del proyecto
    if (depth === 0) {
      const pkgPath = path.join(dir, "package.json");
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
        const scripts = pkg.scripts || {};
        for (const [name, cmdStr] of Object.entries(scripts)) {
          configs.push({
            label: `. · npm run ${name}`,
            cmd: `npm run ${name}`,
            cwd: dir,
            port: guessPort(dir, name),
          });
        }
        if (pkg.main && !Object.keys(scripts).length) {
          const mainAbs = path.join(dir, pkg.main);
          if (fs.existsSync(mainAbs)) {
            configs.push({ label: `. · node ${pkg.main}`, cmd: `node ${pkg.main}`, cwd: dir, port: 3000 });
          }
        }
      } catch {}
    }
  }

  walk(projectPath);
  return configs;
}

function guessPort(cwd, scriptName) {
  // Intentar leer vite.config
  try {
    const vite = fs.readFileSync(path.join(cwd, "vite.config.js"), "utf-8");
    const m = vite.match(/port\s*:\s*(\d+)/);
    if (m) return parseInt(m[1]);
  } catch {}
  // Convención por nombre de script
  if (scriptName === "dev" || scriptName === "start") {
    if (fs.existsSync(path.join(cwd, "vite.config.js"))) return 5173;
    return 3000;
  }
  return 3000;
}

app.get("/api/runner/status/:project", (req, res) => {
  const info = runningApps.get(req.params.project);
  if (!info) return res.json({ running: false });
  res.json({ running: true, port: info.port, url: `http://localhost:${info.port}`, logs: info.logs.slice(-50), cmd: info.cmd, label: info.label });
});

app.get("/api/runner/configs/:project", (req, res) => {
  const projectPath = path.join(VAULT_ROOT_PY, "proyectos", req.params.project);
  const configs = detectAppConfig(projectPath);
  res.json({ configs });
});

app.post("/api/runner/start", async (req, res) => {
  const { projectName } = req.body;
  if (!projectName) return res.status(400).json({ error: "projectName requerido" });

  try {
    if (runningApps.has(projectName)) {
      const info = runningApps.get(projectName);
      return res.json({ ok: true, already: true, port: info.port, url: `http://localhost:${info.port}` });
    }

    const projectPath = path.join(VAULT_ROOT_PY, "proyectos", projectName);
    const configs = detectAppConfig(projectPath);
    if (!configs.length) return res.status(404).json({ error: `No se encontraron scripts en '${projectName}'. Verifica que tenga package.json.` });

    // Prioridad: dev > start > preview > cualquier otro
    const PRIO = ["dev", "start", "preview"];
    const cfg = configs.find((c) => PRIO.some((p) => c.cmd.includes(`run ${p}`) || c.cmd.includes(`npm ${p}`)))
             || configs[0];

    const proc = spawn(cfg.cmd, [], { cwd: cfg.cwd, shell: true, env: { ...process.env, FORCE_COLOR: "0" } });
    const info = { process: proc, port: cfg.port, url: `http://localhost:${cfg.port}`, logs: [], cmd: cfg.cmd, label: cfg.label };
    runningApps.set(projectName, info);

    const collectedLogs = [];
    const onData = (data) => {
      const line = data.toString().replace(/\x1b\[[0-9;]*m/g, "").trim();
      if (!line) return;
      info.logs.push(line);
      collectedLogs.push(line);
      if (info.logs.length > 200) info.logs.shift();
      broadcast("runner:log", { project: projectName, line });
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);

    // Esperar 1.5s para detectar si el proceso muere inmediatamente
    await new Promise((resolve) => setTimeout(resolve, 1500));

    if (proc.exitCode !== null) {
      // Proceso ya murió — error de inicio
      runningApps.delete(projectName);
      const errMsg = collectedLogs.join("\n") || `El proceso terminó con código ${proc.exitCode}`;
      return res.status(500).json({ error: errMsg });
    }

    proc.on("close", (code) => {
      runningApps.delete(projectName);
      broadcast("runner:stopped", { project: projectName, code });
    });

    res.json({ ok: true, port: cfg.port, url: `http://localhost:${cfg.port}`, cmd: cfg.cmd });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/runner/stop", (req, res) => {
  const { projectName } = req.body;
  const info = runningApps.get(projectName);
  if (!info) return res.json({ ok: true, already: true });
  info.process.kill("SIGTERM");
  runningApps.delete(projectName);
  res.json({ ok: true });
});

app.get("/api/tasks",    (req, res) => res.json(taskManager.getAll()));
app.post("/api/tasks",   (req, res) => {
  const { title, description, priority, assignedRole } = req.body;
  if (!title) return res.status(400).json({ error: "title requerido" });
  res.json(taskManager.enqueue({ title, description, priority, assignedRole }));
});
app.patch("/api/tasks/:id", (req, res) => {
  const task = taskManager.update(req.params.id, req.body);
  if (!task) return res.status(404).json({ error: "Tarea no encontrada" });
  res.json(task);
});
app.delete("/api/tasks", (req, res) => { taskManager.clear(); res.json({ ok: true }); });

// ── MONITOR ───────────────────────────────────────────────────────────

app.get("/api/monitor/alerts",  (req, res) => res.json(monitor.getAlerts()));
app.get("/api/monitor/metrics", (req, res) => res.json(monitor.getMetrics()));

// ── AUTH ──────────────────────────────────────────────────────────────

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: "Credenciales requeridas" });
  const result = loginUser(username, password);
  if (!result) return res.status(401).json({ error: "Usuario o contraseña incorrectos" });
  res.json(result);
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// ── USER MANAGEMENT (admin only) ──────────────────────────────────────

app.get("/api/users", requireAdmin, (req, res) => {
  const users = loadUsers().map(({ password, ...u }) => u); // nunca devolver passwords
  res.json(users);
});

app.post("/api/users", requireAdmin, (req, res) => {
  const { username, password, role } = req.body;
  if (!username || !password || !role) return res.status(400).json({ error: "username, password y role requeridos" });
  if (!["admin", "viewer"].includes(role)) return res.status(400).json({ error: "role debe ser admin o viewer" });
  const users = loadUsers();
  if (users.find((u) => u.username === username)) return res.status(409).json({ error: "Usuario ya existe" });
  const user = { id: `u_${Date.now()}`, username, password, role };
  users.push(user);
  saveUsers(users);
  const { password: _, ...safe } = user;
  res.status(201).json(safe);
});

app.patch("/api/users/:id", requireAdmin, (req, res) => {
  const users = loadUsers();
  const idx = users.findIndex((u) => u.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Usuario no encontrado" });
  const { password, role } = req.body;
  if (password) users[idx].password = password;
  if (role && ["admin", "viewer"].includes(role)) users[idx].role = role;
  saveUsers(users);
  const { password: _, ...safe } = users[idx];
  res.json(safe);
});

app.delete("/api/users/:id", requireAdmin, (req, res) => {
  const users = loadUsers();
  const filtered = users.filter((u) => u.id !== req.params.id);
  if (filtered.length === users.length) return res.status(404).json({ error: "Usuario no encontrado" });
  saveUsers(filtered);
  res.json({ ok: true });
});

// ── METRICS (admin only) ──────────────────────────────────────────────

app.get("/api/metrics", requireAdmin, (req, res) => res.json(metrics.getSummary()));
app.get("/api/metrics/runs", requireAdmin, (req, res) => res.json(metrics.getAll()));
app.delete("/api/metrics/runs", requireAdmin, (req, res) => {
  const runs = metrics.getAll().filter((r) => r.status !== "running");
  // Solo limpiar runs terminados, dejar los activos
  const { save } = metrics;
  try {
    const fs2 = fs;
    fs2.writeFileSync(
      new URL("./metrics.json", import.meta.url).pathname,
      JSON.stringify(runs, null, 2), "utf-8"
    );
  } catch {}
  res.json({ ok: true, removed: metrics.getAll().length - runs.length });
});

// ── BOOT ──────────────────────────────────────────────────────────────

// Al arrancar, marcar como "aborted" cualquier run que quedó en "running"
// (ocurre cuando el servidor se reinicia durante una ejecución)
metrics.recoverStale();

export { app, detectAppConfig, runningApps, hasExistingFiles, getProjectFiles };

if (process.env.NODE_ENV !== "test") {
  metrics.recoverStale(); // marcar runs colgados como aborted al arrancar
  monitor.start();
  app.listen(3001, () => console.log("Backend running on http://localhost:3001"));
}
