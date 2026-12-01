import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";
import { scheduler } from "./scheduler.js";
import { monitor } from "./monitor.js";
import { taskManager } from "./taskManager.js";
import { requireAuth, requireAdmin, loginUser, loadUsers, saveUsers, createInitialAdmin, hashPassword } from "./auth.js";
import { metrics } from "./metrics.js";
import { addMemoryEntry, loadMemoryDBEntries, loadMemoryEntries, saveMemoryEntries, searchMemory, retrieveRelevantMemory, saveMcpOutput, getMcpOutputs, buildMcpGraph } from "./memory.js";
import { extractFilesFromResponse, extractAndSaveFiles } from "./fileExtract.js";
import mcpRouter from "./mcpRouter.js";
import { createOrchestratorMcpServer } from "./mcpServer.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { FRONTEND_ORIGINS, HOST, OLLAMA_BASE_URL, PORT } from "./config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const allowedOrigins = new Set(FRONTEND_ORIGINS);
app.use((req, res, next) => {
  const origin = req.get("Origin");
  if (origin && !allowedOrigins.has(origin)) {
    return res.status(403).json({ error: "Origin not allowed" });
  }
  next();
});
app.use(cors({ origin: FRONTEND_ORIGINS }));
app.use(express.json());

app.use("/api", (req, res, next) => {
  const publicRoutes = new Set([
    "GET /auth/status",
    "POST /auth/setup",
    "POST /auth/login",
  ]);
  if (publicRoutes.has(`${req.method} ${req.path}`)) return next();
  requireAuth(req, res, next);
});

const OLLAMA_URL = `${OLLAMA_BASE_URL}/api/chat`;
const VAULT_ROOT = path.resolve(__dirname, "../../");
const PROJECTS_ROOT = path.resolve(VAULT_ROOT, "proyectos");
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
    const pipelineType = content.includes("# Product Designer Hybrid Pipeline")
      ? "product-designer-hybrid"
      : "codigo-secuencial";
    res.json({ completed, projectName, nextStep, hasPending, goal, pipelineRunning, pipelineType });
  } catch {
    res.json({ completed: [], projectName: null, nextStep: null, hasPending: false, pipelineRunning });
  }
});

// Permite al frontend resetear el lock si quedó colgado (ej: tras un refresh)
app.post("/api/pipeline/reset-lock", requireAdmin, (req, res) => {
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

// MCP endpoints
app.get("/api/mcp/state", (req, res) => {
  try {
    res.json({ ok: true, state: mcpRouter.getState() });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get("/api/mcp/health", async (req, res) => {
  const serverKey = req.query.server || "penpot";
  try {
    const health = await mcpRouter.health(serverKey);
    res.json({ ok: true, serverKey, health });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get("/api/mcp/graph", (req, res) => {
  const server = req.query.server || null;
  try {
    const graph = buildMcpGraph({ server });
    res.json({ ok: true, graph });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.post("/api/mcp/call", requireAdmin, async (req, res) => {
  const { serverKey, payload } = req.body || {};
  if (!serverKey) return res.status(400).json({ ok: false, error: "serverKey required" });
  try {
    const result = await mcpRouter.call(serverKey, payload || {}, { attempts: 3 });
    // persist result to memory for downstream agents
    try {
      const content = result.result?.body || result.result || result;
      saveMcpOutput({ server: serverKey, key: payload?.key || null, content });
    } catch (ee) {
      console.error("Failed to save MCP output", ee.message);
    }
    res.json({ ok: true, result });
  } catch (e) {
    addMemoryEntry({ type: "session", title: `mcp_error:${serverKey}`, content: e.message || String(e), tags: ["mcp-error", serverKey], source: "mcp" });
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get("/api/memory/mcp-outputs", (req, res) => {
  const server = req.query.server || null;
  try {
    const outputs = getMcpOutputs({ server });
    res.json({ ok: true, outputs });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// ── CHAT → OLLAMA (streaming) ─────────────────────────────────────────

app.post("/api/chat/stream", requireAdmin, async (req, res) => {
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

app.post("/api/chat", requireAdmin, async (req, res) => {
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
    const r = await fetch(`${OLLAMA_BASE_URL}/api/tags`);
    res.json(await r.json());
  } catch { res.json({ models: [] }); }
});

// ── KNOWLEDGE BASE (mensajes de agentes) ─────────────────────────────

function loadSessionMessages() {
  return loadMemoryDBEntries().filter((entry) => entry.type === "session");
}

function saveSessionMessages(entries) {
  const persistentEntries = loadMemoryDBEntries().filter((entry) => entry.type !== "session");
  saveMemoryEntries([...persistentEntries, ...entries]);
}

app.get("/api/messages", (req, res) => {
  res.json(loadSessionMessages());
});

app.post("/api/messages", requireAdmin, (req, res) => {
  const { message, agent = "user", projectName = null } = req.body;
  if (!message) return res.status(400).json({ error: "message requerido" });
  const record = addMemoryEntry({
    type: "session",
    title: message.slice(0, 120),
    content: message,
    projectName,
    source: agent,
  });
  broadcast("kb:update", record);
  res.status(201).json(record);
});

app.delete("/api/messages", requireAdmin, (req, res) => {
  saveSessionMessages([]);
  res.json({ ok: true });
});

app.get("/api/memory", (req, res) => {
  const { q = "", type, projectName, limit = 10 } = req.query;
  const results = searchMemory({ query: String(q), type, projectName: projectName || null, limit: Number(limit) || 10 });
  res.json({ items: results });
});

app.post("/api/memory", requireAdmin, (req, res) => {
  const { type = "session", title = "", content, tags = [], projectName = null, source = "system" } = req.body;
  if (!content) return res.status(400).json({ error: "content requerido" });
  if (!["organizational", "project", "session", "personal"].includes(type)) {
    return res.status(400).json({ error: "type inválido" });
  }
  const record = addMemoryEntry({ type, title, content, tags, projectName, source });
  broadcast("memory:added", record);
  res.status(201).json(record);
});

// ── NOTIFICATIONS ─────────────────────────────────────────────────────

function loadNotifQueue() {
  try { return JSON.parse(fs.readFileSync(NOTIF_PATH, "utf-8")); }
  catch { return []; }
}

// Poll notification_queue.json y emitir via SSE
const notificationPoll = setInterval(() => {
  const queue = loadNotifQueue();
  if (queue.length > 0) {
    queue.forEach((n) => broadcast("alert", n));
    fs.writeFileSync(NOTIF_PATH, "[]", "utf-8");
  }
}, 2000);
notificationPoll.unref();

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
  planner:        { file: "Designer_PlannerRules.md",      model: "qwen3:14b" },
  research:       { file: "Designer_ResearchRules.md",     model: "gemma3:12b" },
  strategy:       { file: "Designer_StrategyRules.md",     model: "qwen3:14b" },
  content:        { file: "Designer_ContentRules.md",      model: "gemma3:12b" },
  technical:      { file: "Designer_TechnicalRules.md",     model: "qwen3:14b" },
  ux_architecture:{ file: "Designer_UXArchRules.md",      model: "qwen3:32b" },
  design_system:  { file: "Designer_DesignSystemRules.md", model: "gemma3:12b" },
  accessibility:  { file: "Designer_AccessibilityRules.md", model: "gemma3:12b" },
  penpot_generator:{ file: "Designer_PenpotRules.md",      model: "qwen3:14b" },
  critique:       { file: "Designer_CritiqueRules.md",     model: "deepseek" },
  react_agent:    { file: "Designer_ReactRules.md",       model: "qwen3:30b" },
};

const DESIGNER_PIPELINE = {
  order: [
    "planner",
    "research",
    "strategy",
    "content",
    "technical",
    "ux_architecture",
    "design_system",
    "accessibility",
    "penpot_generator",
    "critique",
    "react_agent",
  ],
  labels: {
    planner: "1/11 Planner Agent",
    research: "2/11 Research Agent",
    strategy: "3/11 Product Strategy Agent",
    content: "4/11 Content Agent",
    technical: "5/11 Technical Agent",
    ux_architecture: "6/11 UX Architecture Agent",
    design_system: "7/11 Design System Agent",
    accessibility: "8/11 Accessibility Agent",
    penpot_generator: "9/11 Penpot Generator",
    critique: "10/11 Critique Agent",
    react_agent: "11/11 React Agent",
  },
  sectionTitles: {
    planner: "Planner Agent",
    research: "Research Agent",
    strategy: "Product Strategy Agent",
    content: "Content Agent",
    technical: "Technical Agent",
    ux_architecture: "UX Architecture Agent",
    design_system: "Design System Agent",
    accessibility: "Accessibility Agent",
    penpot_generator: "Penpot Generator",
    critique: "Critique Agent",
    react_agent: "React Agent",
  },
  stepColors: {
    planner: "#7c3aed",
    research: "#0ea5e9",
    strategy: "#22c55e",
    content: "#f97316",
    technical: "#f59e0b",
    ux_architecture: "#8b5cf6",
    design_system: "#ec4899",
    accessibility: "#22c55e",
    penpot_generator: "#fb7185",
    critique: "#ef4444",
    react_agent: "#22d3ee",
  },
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

function buildMemoryPrompt({ goal, role, projectName, previousText = "" }) {
  const memory = retrieveRelevantMemory({ goal, role, projectName, previousText });
  if (!memory) return "";
  return `Shared memory / knowledge layer:\n${memory}\n\n`;
}

function getMemoryTypeForRole(role) {
  const map = {
    orquestador: "project",
    arquitectura: "project",
    implementacion: "project",
    review: "session",
    planner: "project",
    research: "project",
    strategy: "project",
    content: "session",
    technical: "project",
    ux_architecture: "project",
    design_system: "organizational",
    accessibility: "organizational",
    penpot_generator: "session",
    critique: "session",
    react_agent: "project",
  };
  return map[role] || "session";
}

function storeAgentMemory({ role, content, goal, projectName }) {
  try {
    addMemoryEntry({
      type: getMemoryTypeForRole(role),
      title: `${role} result for ${projectName || "project"}`,
      content,
      projectName,
      source: role,
    });
  } catch (err) {
    console.warn("Failed to store memory entry:", err.message);
  }
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function captureSection(content, title) {
  const regex = new RegExp(`##\\s+${escapeRegex(title)}\\n([\\s\\S]*?)(?=\\n##\\s+[^\\n]+|$)`, "i");
  const match = content.match(regex);
  return match ? match[1].trim() : "";
}

function getRoleIndex(role) {
  return DESIGNER_PIPELINE.order.indexOf(role);
}

function getRolePrompt(role, results, goal) {
  const brief = `Product brief:\n${goal}\n\n`;
  const plannerOutput = results.planner ? `Planner output:\n${results.planner}\n\n` : "";
  const trackSummaries = ["research", "strategy", "content", "technical"]
    .filter((r) => results[r])
    .map((r) => `### ${DESIGNER_PIPELINE.sectionTitles[r]}\n${results[r]}`)
    .join("\n\n");
  const uxSummary = results.ux_architecture ? `UX Architecture:\n${results.ux_architecture}\n\n` : "";
  const designSystemSummary = results.design_system ? `Design System:\n${results.design_system}\n\n` : "";
  const accessibilitySummary = results.accessibility ? `Accessibility:\n${results.accessibility}\n\n` : "";
  const dialogueSummary = results.design_system_accessibility_dialogue ? `Design system/accessibility alignment:\n${results.design_system_accessibility_dialogue}\n\n` : "";

  switch (role) {
    case "planner":
      return `${brief}Create a machine-parseable plan that decomposes the product challenge into independent research, strategy, content, and technical work packages. Each package must have a concrete, testable deliverable.`;
    case "research":
      return `${brief}${plannerOutput}Using the Planner output, produce research findings, user needs, market signals, and risk considerations that will guide the rest of the pipeline.`;
    case "strategy":
      return `${brief}${plannerOutput}Using the Planner output, produce a product strategy that connects users, features, business goals, and success metrics. Specify clear product positioning and decision criteria.`;
    case "content":
      return `${brief}${plannerOutput}Using the Planner output, produce a content strategy and messaging structure that supports the proposed UX and product goals.`;
    case "technical":
      return `${brief}${plannerOutput}Using the Planner output, produce a technical constraints and implementation summary, including architecture risks, dependencies, integrations, and performance considerations.`;
    case "ux_architecture":
      return `${brief}${plannerOutput}${trackSummaries}Using these parallel track outputs, design the UX architecture, page structure, user flows, component hierarchy, and developer-facing interaction guidance.`;
    case "design_system":
      return `${brief}${plannerOutput}${uxSummary}${trackSummaries}Using the UX architecture and current design context, define a practical design system with tokens, component rules, spacing, typography, color, state behavior, and accessibility-conscious patterns.`;
    case "accessibility":
      return `${brief}${plannerOutput}${uxSummary}${designSystemSummary}${trackSummaries}Using the UX architecture and design system context, produce an accessibility review and concrete recommendations for inclusive UI, keyboard navigation, semantic structure, focus management, and contrast.`;
    case "penpot_generator":
      return `${brief}${plannerOutput}${uxSummary}${designSystemSummary}${accessibilitySummary}${trackSummaries}Review the current design outputs and determine whether the concept is viable enough to generate a Penpot plan. If it is, describe the Penpot page structure, component canvas, and handoff artifacts. If not, explain why the project should wait.`;
    case "critique":
      return `${brief}${plannerOutput}${uxSummary}${designSystemSummary}${accessibilitySummary}${dialogueSummary}${trackSummaries}Evaluate the combined design output. Provide observations, issues, recommendations, and a final numeric score between 0 and 100 for usability, accessibility, consistency, feasibility, and implementation readiness. End with "Score: <number>/100".`;
    case "react_agent":
      return `${brief}${plannerOutput}${uxSummary}${designSystemSummary}${accessibilitySummary}${dialogueSummary}${trackSummaries}Using the final design outputs and critique, generate a React frontend prototype. Output files in the format ### FILE: <relative-path> followed by code blocks. Focus on components, routes, interactions, and developer-ready structure.`;
    default:
      return `${brief}Use the available design context to produce a response for ${role}.`;
  }
}

function parseCritiqueScore(text) {
  const match = text.match(/Score:\s*(\d{1,3})\s*\/\s*100/i);
  if (!match) return null;
  const score = Number(match[1]);
  return Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : null;
}

async function executeDesignerRole({ role, goal, projectName, results, send, runId, abortSignal, improveMode, baseDir, overridePrompt = null, persist = true }) {
  const promptContent = overridePrompt || getRolePrompt(role, results, goal, projectName);
  const previousText = Object.entries(results)
    .filter(([, value]) => value)
    .map(([name, value]) => `${DESIGNER_PIPELINE.sectionTitles[name] || name}:\n${value}`)
    .join("\n\n");

  const memoryContext = buildMemoryPrompt({ goal, role, projectName, previousText });
  const prompt = `${memoryContext}${promptContent}`;
  const sysPrompt = loadRule(role) + (improveMode ? "\n\nMODO OPTIMIZACIÓN: El proyecto ya tiene archivos existentes. Preserva la consistencia y modifica solo lo necesario." : "");

  send({
    type: "step_start",
    label: DESIGNER_PIPELINE.labels[role] || role,
    model: AGENT_RULES[role]?.model,
    color: DESIGNER_PIPELINE.stepColors[role] || "#999999",
    role,
  });

  const t0 = Date.now();
  let tokens = 0;
  let response = "";
  if (role === "penpot_generator") {
    response = await streamOllamaWithMcp(
      AGENT_RULES[role].model,
      sysPrompt,
      prompt,
      (t) => { send({ type: "token", token: t }); tokens += t.length; },
      abortSignal,
      role,
      { persist },
    );
  } else {
    response = await streamOllama(
      AGENT_RULES[role].model,
      sysPrompt,
      prompt,
      (t) => { send({ type: "token", token: t }); tokens += t.length; },
      abortSignal,
    );
  }

  send({ type: "step_done", role });
  metrics.recordStep(runId, role, AGENT_RULES[role].model, Date.now() - t0, tokens);
  if (persist) {
    storeAgentMemory({ role, content: response, goal, projectName });
  }

  if (role === "react_agent") {
    const files = extractFilesFromResponse(response, projectName);
    if (persist) {
      const saved = extractAndSaveFiles(response, projectName, baseDir);
      if (saved.length) send({ type: "files_saved", files: saved });
      else send({ type: "files_saved", files: [], note: "No se detectaron archivos con formato ### FILE:" });
    } else {
      send({ type: "files_extracted", files: files.map((f) => f.path) });
    }
    return { response, files };
  }

  return { response, files: [] };
}

async function runProductDesignerPipeline({ goal, projectName, fromStep = 0, send, baseDir, runId, abortSignal, persist = true }) {
  const projectPath = path.join(baseDir, projectName);
  const improveMode = persist ? hasExistingFiles(projectPath) : false;
  send({ type: "mode", value: improveMode ? "improve" : "create" });

  let previousContent = "";
  let previousSteps = {};
  if (fromStep > 0 && persist) {
    try { previousContent = fs.readFileSync(BLACKBOARD, "utf-8"); } catch {}
    for (const role of DESIGNER_PIPELINE.order) {
      previousSteps[role] = captureSection(previousContent, DESIGNER_PIPELINE.sectionTitles[role]);
    }
    const firstMissing = DESIGNER_PIPELINE.order.findIndex((role, idx) => idx < fromStep && !previousSteps[role]);
    if (firstMissing !== -1) {
      send({ type: "info", message: `⚠ Contexto previo no encontrado en ${DESIGNER_PIPELINE.sectionTitles[DESIGNER_PIPELINE.order[firstMissing]]} — reiniciando desde ese paso` });
      fromStep = firstMissing;
    }
  }

  const results = { ...previousSteps };
  let collectedFiles = [];
  const runRole = async (role, overridePrompt = null) => {
    const idx = getRoleIndex(role);
    if (fromStep > idx) return results[role] || "";
    if (results[role] && !overridePrompt) return results[role];
    const { response, files } = await executeDesignerRole({
      role,
      goal,
      projectName,
      results,
      send,
      runId,
      abortSignal,
      improveMode,
      baseDir,
      overridePrompt,
      persist,
    });
    results[role] = response;
    if (files?.length) collectedFiles = collectedFiles.concat(files);
    return response;
  };

  await runRole("planner");

  const independentTracks = ["research", "strategy", "content", "technical"];
  await Promise.all(independentTracks.map(async (role) => {
    if (fromStep <= getRoleIndex(role)) {
      await runRole(role);
    }
  }));

  await runRole("ux_architecture");

  const designOps = ["design_system", "accessibility"];
  await Promise.all(designOps.map(async (role) => {
    if (fromStep <= getRoleIndex(role)) {
      await runRole(role);
    }
  }));

  if (fromStep <= getRoleIndex("accessibility")) {
    const dialoguePrompt = `${getRolePrompt("design_system", results, goal)}\n\nReview the UX architecture, design system, and accessibility outputs together. Identify any inconsistencies and produce a shared alignment summary with practical recommendations.`;
    const dialogue = await executeDesignerRole({
      role: "design_system",
      goal,
      projectName,
      results,
      send,
      runId,
      abortSignal,
      improveMode,
      baseDir,
      overridePrompt: dialoguePrompt,
      persist,
    });
    results.design_system_accessibility_dialogue = dialogue.response;
  }

  await runRole("penpot_generator");

  if (fromStep <= getRoleIndex("critique")) {
    let critiqueOutput = await runRole("critique");
    let score = parseCritiqueScore(critiqueOutput) ?? 0;
    let attempts = 0;

    while (score < 90 && attempts < 2) {
      attempts += 1;
      send({ type: "info", message: `Revisando el diseño para mejorar la puntuación de crítica (intento ${attempts + 1})...` });
      const refinementPrompt = `${getRolePrompt("critique", results, goal)}\n\nThe previous critique scored ${score}/100. Revise the critique, address the issues, and provide a stronger set of recommendations. End with "Score: <number>/100".`;
      critiqueOutput = await runRole("critique", refinementPrompt);
      score = parseCritiqueScore(critiqueOutput) ?? score;
      results.critique = critiqueOutput;
    }

    if (score < 90) {
      send({ type: "warning", message: `La crítica final se quedó en ${score}/100. El código React se generará con las advertencias actuales.` });
    }
  }

  await runRole("react_agent");

  if (persist) {
    try {
      const previousGoal = `# Goal: ${goal}\n\n# Product Designer Hybrid Pipeline\n\n`;
      const fullContent = DESIGNER_PIPELINE.order.map((r, stepIdx) => `## ${stepIdx + 1}. ${DESIGNER_PIPELINE.sectionTitles[r]}\n${results[r] || ""}\n`).join("\n");
      fs.mkdirSync(path.dirname(BLACKBOARD), { recursive: true });
      fs.writeFileSync(BLACKBOARD, `${previousGoal}${fullContent}`, "utf-8");
    } catch {}
  }

  return { steps: results, files: collectedFiles };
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

// Stream with MCP interception: detect JSON tool calls like {"tool":"penpot.create_project",...}
async function streamOllamaWithMcp(model, systemPrompt, userInput, onToken, signal, role, { persist = true } = {}) {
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
    for (const chunkLine of decoder.decode(value, { stream: true }).split("\n")) {
      if (!chunkLine.trim()) continue;
      try {
        const json = JSON.parse(chunkLine);
        const token = json?.message?.content || "";
        if (token) {
          full += token;
          onToken(token);

          // detect possible MCP call by searching for "\"tool\"" with proper JSON extraction
          if (full.includes('"tool"') && full.includes('"penpot.')) {
            // Collect all opening brace positions
            const allBraces = [];
            for (let i = 0; i < full.length; i++) {
              if (full[i] === '{') allBraces.push(i);
            }
            
            // Try each opening brace from the end, looking for one with "tool" and "args"
            let candidate = null;
            for (let startIdx = allBraces.length - 1; startIdx >= 0; startIdx--) {
              const openIdx = allBraces[startIdx];
              let braceDepth = 1;
              let closeIdx = -1;
              
              for (let i = openIdx + 1; i < full.length; i++) {
                if (full[i] === '{') braceDepth++;
                if (full[i] === '}') {
                  braceDepth--;
                  if (braceDepth === 0) {
                    closeIdx = i;
                    break;
                  }
                }
              }
              
              if (closeIdx !== -1) {
                candidate = full.slice(openIdx, closeIdx + 1);
                break;
              }
            }

            if (candidate) {
              try {
                const obj = JSON.parse(candidate);
                if (obj && obj.tool && obj.tool.includes('.')) {
                  // Found MCP call — perform call and inject result into memory and resume
                  reader.cancel();
                  // call MCP
                  try {
                    const [serverKey, method] = obj.tool.split('.');
                    const payloadObj = obj.args || obj.payload || {};
                    console.log(`[MCP] Calling ${serverKey}.${method}`, { action: payloadObj.action, hasData: !!payloadObj.data });
                    const mcpResult = await mcpRouter.call(serverKey, { method, ...payloadObj }, { attempts: 3, persist });
                    // persist MCP output in memory only when writing to vault is allowed
                    if (persist) {
                      try { saveMcpOutput({ server: serverKey, key: obj.key || null, content: mcpResult.result?.body || mcpResult }); } catch (e) {}
                    }
                    // append a short continuation prompt including the MCP outcome
                    const resultStr = typeof mcpResult.result?.body === 'string' ? mcpResult.result.body : JSON.stringify(mcpResult.result);
                    const continuation = `\n\n[MCP_RESULT]\nServer: ${serverKey}\nMethod: ${method}\nStatus: Success\nResult: ${resultStr}\n\nThe design specification has been successfully exported. Continue with any final notes or summary.`;
                    // Resume generation by making a new streaming call with previous assistant content included
                    const resumedInput = userInput + "\n\nPartial assistant output:\n" + full + continuation;
                    const resumed = await streamOllama(model, systemPrompt, resumedInput, onToken, signal);
                    return full + resumed;
                  } catch (merr) {
                    console.error('[MCP] Call failed during streaming', merr?.message || merr);
                    reader.cancel();
                    return full;
                  }
                }
              } catch (e) {
                // not a valid JSON candidate — continue
              }
            }
          }
        }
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

/**
 * Shared pipeline runner used by HTTP UI and MCP.
 * When persist=false (MCP), returns step texts + files[] and writes nothing under the vault.
 */
async function runPipeline({
  goal,
  projectName = "project",
  fromStep = 0,
  arqModel,
  pipelineType = "codigo-secuencial",
  persist = true,
  send = () => {},
  username = "anonymous",
}) {
  if (pipelineRunning) {
    const err = new Error("Ya hay un pipeline en ejecución. Espera a que termine o detén el actual.");
    err.code = "PIPELINE_BUSY";
    throw err;
  }

  pipelineRunning = true;
  pipelineAbortController = new AbortController();
  const baseDir = VAULT_ROOT_PY;
  const projectPath = path.join(baseDir, persist ? path.join("proyectos", projectName) : projectName);
  // For improve-mode detection, always look under proyectos/
  const diskProjectPath = path.join(baseDir, "proyectos", projectName);
  const runId = metrics.start(goal, projectName, username);
  const resolvedPipeline = pipelineType || "codigo-secuencial";
  let stepFrom = fromStep;

  try {
    if (resolvedPipeline === "product-designer-hybrid") {
      const designerResult = await runProductDesignerPipeline({
        goal,
        projectName,
        fromStep: stepFrom,
        send,
        baseDir,
        runId,
        abortSignal: pipelineAbortController?.signal,
        persist,
      });
      metrics.finish(runId, "done");
      send({ type: "done", projectPath: projectName, persist });
      return {
        ok: true,
        pipelineType: resolvedPipeline,
        persist,
        steps: designerResult.steps,
        files: designerResult.files || [],
      };
    }

    let orqResult = "", arqResult = "", impResult = "", revResult = "";
    let files = [];

    if (stepFrom > 0 && persist) {
      try {
        const prev = fs.readFileSync(BLACKBOARD, "utf-8");
        const orqMatch = prev.match(/## 1\. Plan del Orquestador\n([\s\S]*?)(?=\n## 2\.|$)/);
        const arqMatch = prev.match(/## 2\. Arquitectura\n([\s\S]*?)(?=\n## 3\.|$)/);
        const impMatch = prev.match(/## 3\. Implementación\n([\s\S]*?)(?=\n## 4\.|$)/);
        if (orqMatch) orqResult = orqMatch[1].trim();
        if (arqMatch) arqResult = arqMatch[1].trim();
        if (impMatch) impResult = impMatch[1].trim();
      } catch {}
      if (stepFrom >= 1 && !orqResult) stepFrom = 0;
      if (stepFrom >= 2 && !arqResult) stepFrom = 1;
      if (stepFrom >= 3 && !impResult) stepFrom = 2;
    }

    const improveMode = persist ? hasExistingFiles(diskProjectPath) : false;
    send({ type: "mode", value: improveMode ? "improve" : "create" });

    if (stepFrom > 0 && !orqResult) { stepFrom = 0; send({ type: "info", message: "⚠ Contexto previo no encontrado — reiniciando desde el orquestador" }); }
    else if (stepFrom > 1 && !arqResult) { stepFrom = 1; send({ type: "info", message: "⚠ Contexto del arquitecto no encontrado — reiniciando desde arquitectura" }); }
    else if (stepFrom > 2 && !impResult) { stepFrom = 2; send({ type: "info", message: "⚠ Contexto del implementador no encontrado — reiniciando desde implementación" }); }

    if (stepFrom <= 0) {
      send({ type: "step_start", label: STEP_LABELS.orquestador, model: AGENT_RULES.orquestador.model, color: STEP_COLORS.orquestador, role: "orquestador" });
      const t1 = Date.now(); let orqTokens = 0;
      const memoryContext = buildMemoryPrompt({ goal, role: "orquestador", projectName, previousText: "" });
      const orqPrompt = `${memoryContext}${loadRule("orquestador")}\n\nINSTRUCCIÓN: Descompón la siguiente tarea en requerimientos claros. Sé directo.`;
      orqResult = await streamOllama(AGENT_RULES.orquestador.model, orqPrompt, goal, (t) => { send({ type: "token", token: t }); orqTokens += t.length; }, pipelineAbortController?.signal);
      metrics.recordStep(runId, "orquestador", AGENT_RULES.orquestador.model, Date.now() - t1, orqTokens);
      send({ type: "step_done", role: "orquestador" });
      if (persist) {
        storeAgentMemory({ role: "orquestador", content: orqResult, goal, projectName });
        fs.mkdirSync(path.dirname(BLACKBOARD), { recursive: true });
        fs.writeFileSync(BLACKBOARD, `# Goal: ${goal}\n\n## 1. Plan del Orquestador\n${orqResult}\n`, "utf-8");
      }
    }

    if (stepFrom <= 1) {
      const resolvedArqModel = arqModel || AGENT_RULES.arquitectura.model;
      send({ type: "step_start", label: STEP_LABELS.arquitectura, model: resolvedArqModel, color: STEP_COLORS.arquitectura, role: "arquitectura" });
      const t2 = Date.now(); let arqTokens = 0;
      if (persist) fs.mkdirSync(diskProjectPath, { recursive: true });
      const tree = persist ? getProjectTree(diskProjectPath) : "    (MCP ephemeral run — no vault project tree)\n";
      const arqSys = improveMode
        ? loadRule("arquitectura") + "\n\nMODO OPTIMIZACIÓN: El proyecto YA TIENE código existente. Diseña SOLO los cambios necesarios. Indica qué archivos se modifican, añaden o eliminan. NUNCA escribas bloques de código."
        : loadRule("arquitectura");
      const memoryContext = buildMemoryPrompt({ goal, role: "arquitectura", projectName, previousText: orqResult });
      const arqInput = improveMode
        ? `${memoryContext}Plan del Orquestador:\n${orqResult}\n\nEstructura actual del directorio '${projectName}/':\n${tree}\n\nContenido de archivos existentes (resumen):\n${getProjectFiles(diskProjectPath, 6000)}`
        : `${memoryContext}Plan del Orquestador:\n${orqResult}\n\nEstructura actual del directorio '${projectName}/':\n${tree}`;
      arqResult = await streamOllama(resolvedArqModel, arqSys, arqInput, (t) => { send({ type: "token", token: t }); arqTokens += t.length; }, pipelineAbortController?.signal);
      metrics.recordStep(runId, "arquitectura", resolvedArqModel, Date.now() - t2, arqTokens);
      send({ type: "step_done", role: "arquitectura" });
      if (persist) {
        storeAgentMemory({ role: "arquitectura", content: arqResult, goal, projectName });
        try {
          const prev = fs.readFileSync(BLACKBOARD, "utf-8");
          fs.writeFileSync(BLACKBOARD, prev + `\n## 2. Arquitectura\n${arqResult}\n`, "utf-8");
        } catch {
          fs.writeFileSync(BLACKBOARD, `# Goal: ${goal}\n\n## 2. Arquitectura\n${arqResult}\n`, "utf-8");
        }
      }
    }

    if (stepFrom <= 2) {
      send({ type: "step_start", label: STEP_LABELS.implementacion, model: AGENT_RULES.implementacion.model, color: STEP_COLORS.implementacion, role: "implementacion" });
      const t3 = Date.now(); let impTokens = 0;
      const impSys = improveMode
        ? loadRule("implementacion").replace("<proyecto>", projectName) + "\n\nMODO OPTIMIZACIÓN: MODIFICA o EXTIENDE los archivos existentes. Preserva la lógica no afectada."
        : loadRule("implementacion").replace("<proyecto>", projectName);
      const memoryContext = buildMemoryPrompt({ goal, role: "implementacion", projectName, previousText: arqResult });
      const impInput = improveMode
        ? `${memoryContext}Arquitectura:\n${arqResult}\n\nContenido de archivos existentes (resumen):\n${getProjectFiles(diskProjectPath, 4000)}`
        : `${memoryContext}Arquitectura:\n${arqResult}`;
      impResult = await streamOllama(AGENT_RULES.implementacion.model, impSys, impInput, (t) => { send({ type: "token", token: t }); impTokens += t.length; }, pipelineAbortController?.signal);
      metrics.recordStep(runId, "implementacion", AGENT_RULES.implementacion.model, Date.now() - t3, impTokens);
      send({ type: "step_done", role: "implementacion" });

      files = extractFilesFromResponse(impResult, projectName);
      if (persist) {
        storeAgentMemory({ role: "implementacion", content: impResult, goal, projectName });
        const saved = extractAndSaveFiles(impResult, projectName, baseDir);
        if (saved.length) send({ type: "files_saved", files: saved });
        else send({ type: "files_saved", files: [], note: "No se detectaron archivos con formato ### FILE:" });
        try {
          const prev = fs.readFileSync(BLACKBOARD, "utf-8");
          fs.writeFileSync(BLACKBOARD, prev + `\n## 3. Implementación\n${impResult}\n`, "utf-8");
        } catch {
          fs.writeFileSync(BLACKBOARD, `# Goal: ${goal}\n\n## 3. Implementación\n${impResult}\n`, "utf-8");
        }
      } else {
        send({ type: "files_extracted", files: files.map((f) => f.path) });
      }
    }

    if (stepFrom <= 3) {
      send({ type: "step_start", label: STEP_LABELS.review, model: AGENT_RULES.review.model, color: STEP_COLORS.review, role: "review" });
      const t4 = Date.now(); let revTokens = 0;
      const revSys = loadRule("review");
      const memoryContext = buildMemoryPrompt({ goal, role: "review", projectName, previousText: `${arqResult}\n\n${impResult}` });
      revResult = await streamOllama(AGENT_RULES.review.model, revSys, `${memoryContext}Arquitectura:\n${arqResult}\n\nCódigo:\n${impResult}`, (t) => { send({ type: "token", token: t }); revTokens += t.length; }, pipelineAbortController?.signal);
      metrics.recordStep(runId, "review", AGENT_RULES.review.model, Date.now() - t4, revTokens);
      send({ type: "step_done", role: "review" });
      if (persist) {
        storeAgentMemory({ role: "review", content: revResult, goal, projectName });
        const blackboardContent = `# Goal: ${goal}\n\n# Tarea Actual / Resultado del Pipeline\n\n## 1. Plan del Orquestador\n${orqResult}\n\n## 2. Arquitectura\n${arqResult}\n\n## 3. Implementación\n${impResult}\n\n## 4. Review\n${revResult}\n`;
        fs.mkdirSync(path.dirname(BLACKBOARD), { recursive: true });
        fs.writeFileSync(BLACKBOARD, blackboardContent, "utf-8");
      }
    }

    metrics.finish(runId, "done");
    send({ type: "done", projectPath: projectName, persist });
    return {
      ok: true,
      pipelineType: resolvedPipeline,
      persist,
      steps: {
        orquestador: orqResult,
        arquitectura: arqResult,
        implementacion: impResult,
        review: revResult,
      },
      files,
    };
  } catch (err) {
    const isAbort = err.name === "AbortError" || err.message?.includes("abort");
    metrics.finish(runId, isAbort ? "aborted" : "error");
    if (!isAbort) send({ type: "error", message: err.message });
    else send({ type: "aborted" });
    throw err;
  } finally {
    pipelineRunning = false;
    pipelineAbortController = null;
  }
}

function getPipelineStateData() {
  try {
    const content = fs.readFileSync(BLACKBOARD, "utf-8");
    const completed = [];
    if (/## 1\. Plan del Orquestador/.test(content)) completed.push("orquestador");
    if (/## 2\. (Arquitectura|Diseño)/.test(content)) completed.push("arquitectura");
    if (/## 3\. Implementaci/.test(content)) completed.push("implementacion");
    if (/## 4\. Review/.test(content)) completed.push("review");

    const projMatch = content.match(/###\s*FILE:\s*([^/\n]+)\//);
    const projectName = projMatch ? projMatch[1].trim() : null;
    const goalMatch = content.match(/^# Goal:\s*(.+)$/m);
    const goal = goalMatch ? goalMatch[1].trim() : null;
    const nextStep = completed.length < 4 ? completed.length : null;
    const hasPending = completed.length > 0 && completed.length < 4;
    const pipelineType = content.includes("# Product Designer Hybrid Pipeline")
      ? "product-designer-hybrid"
      : "codigo-secuencial";
    return { completed, projectName, nextStep, hasPending, goal, pipelineRunning, locked: pipelineRunning, pipelineType };
  } catch {
    return { completed: [], projectName: null, nextStep: null, hasPending: false, pipelineRunning };
  }
}

function resetPipelineLockData() {
  const wasRunning = pipelineRunning;
  if (pipelineAbortController) {
    pipelineAbortController.abort();
    pipelineAbortController = null;
  }
  pipelineRunning = false;
  metrics.recoverStale();
  return { ok: true, wasRunning };
}

function getBlackboardContent() {
  try {
    return fs.readFileSync(BLACKBOARD, "utf-8");
  } catch {
    return "";
  }
}

async function chatAgent({ model = "llama3.1", role = "orquestador", userInput, persist = false }) {
  if (!userInput) throw new Error("userInput requerido");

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

  const response = await fetch(OLLAMA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  const content = (data?.message?.content || "").trim();

  if (persist && content) {
    fs.mkdirSync(path.dirname(BLACKBOARD), { recursive: true });
    fs.writeFileSync(BLACKBOARD, content, "utf-8");
  }

  return { content, persist: !!persist };
}

export function getMcpHandlers() {
  return {
    async run_pipeline(args) {
      return runPipeline({
        goal: args.goal,
        projectName: args.projectName || "project",
        fromStep: args.fromStep || 0,
        arqModel: args.arqModel,
        pipelineType: args.pipelineType || "codigo-secuencial",
        persist: false,
        send: () => {},
        username: "mcp",
      });
    },
    get_pipeline_state() {
      return getPipelineStateData();
    },
    reset_pipeline_lock() {
      return resetPipelineLockData();
    },
    get_blackboard() {
      return { content: getBlackboardContent() };
    },
    async chat_agent(args) {
      return chatAgent({
        model: args.model || AGENT_RULES[args.role]?.model || "llama3.1",
        role: args.role || "orquestador",
        userInput: args.userInput,
        persist: false,
      });
    },
    search_memory(args) {
      return { results: searchMemory({ query: args.query || "", limit: args.limit || 10, type: args.type, projectName: args.projectName }) };
    },
    add_memory(args) {
      const entry = addMemoryEntry({
        type: args.type || "session",
        title: args.title,
        content: args.content,
        projectName: args.projectName || null,
        source: args.source || "mcp",
        tags: args.tags || [],
      });
      return { ok: true, entry };
    },
  };
}

app.post("/api/pipeline/run-stream", requireAdmin, async (req, res) => {
  const { goal, projectName = "project", fromStep = 0, arqModel, pipelineType = "codigo-secuencial" } = req.body;
  if (!goal) return res.status(400).json({ error: "goal requerido" });
  if (!isSafeProjectName(projectName)) return res.status(400).json({ error: "projectName inválido" });

  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Transfer-Encoding", "chunked");
  const send = (obj) => res.write(JSON.stringify(obj) + "\n");

  try {
    await runPipeline({
      goal,
      projectName,
      fromStep,
      arqModel,
      pipelineType,
      persist: true,
      send,
      username: req.user?.username || "anonymous",
    });
  } catch (err) {
    if (err.code === "PIPELINE_BUSY") {
      res.status(409);
      send({ type: "error", message: err.message });
    }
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

app.post("/api/intent", requireAuth, (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ error: "text requerido" });
  res.json({ isExecution: isExecutionIntent(text) });
});

app.post("/api/executor/run-stream", requireAdmin, async (req, res) => {
  const { goal, projectName = "project" } = req.body;
  if (!goal) return res.status(400).json({ error: "goal requerido" });
  const projectPath = resolveProjectPath(projectName);
  if (!projectPath) return res.status(400).json({ error: "projectName inválido o fuera de proyectos" });

  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Transfer-Encoding", "chunked");

  const send = (obj) => res.write(JSON.stringify(obj) + "\n");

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
- Usa únicamente estos comandos exactos: npm install, npm run dev, npm start, npm run build, npm test, npm run test:run, npm run preview.
- No generes argumentos ni comandos directos.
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
    .filter((l) => ALLOWED_EXEC_COMMANDS.has(l));

  send({ type: "commands_ready", commands, projectPath });
  res.end();
});

const ALLOWED_EXEC_COMMANDS = new Set([
  "npm install",
  "npm run dev",
  "npm start",
  "npm run build",
  "npm test",
  "npm run test:run",
  "npm run preview",
]);

function resolveProjectPath(projectName) {
  if (!isSafeProjectName(projectName)) return null;
  const candidate = path.resolve(PROJECTS_ROOT, projectName);
  if (path.dirname(candidate) !== PROJECTS_ROOT) return null;
  try {
    const root = fs.realpathSync(PROJECTS_ROOT);
    const resolved = fs.realpathSync(candidate);
    const relative = path.relative(root, resolved);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return null;
    return resolved;
  } catch {
    return null;
  }
}

function isSafeProjectName(projectName) {
  return typeof projectName === "string"
    && /^[\p{L}\p{N}][\p{L}\p{N}_ -]{0,79}$/u.test(projectName)
    && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(projectName);
}

app.post("/api/executor/exec", requireAdmin, async (req, res) => {
  const { commands, projectName = "project" } = req.body;
  if (!commands?.length) return res.status(400).json({ error: "commands requerido" });
  if (!Array.isArray(commands) || commands.length > 10 || commands.some((cmd) => typeof cmd !== "string" || !ALLOWED_EXEC_COMMANDS.has(cmd))) {
    return res.status(400).json({ error: "Solo se permiten los comandos npm aprobados." });
  }
  const projectPath = resolveProjectPath(projectName);
  if (!projectPath) return res.status(400).json({ error: "projectName inválido o fuera de proyectos" });
  const results = [];

  for (const cmd of commands) {
    try {
      const { execFile } = await import("child_process");
      const args = cmd === "npm install" ? ["install"] : cmd === "npm test" ? ["test"] : cmd === "npm start" ? ["start"] : ["run", cmd.slice("npm run ".length)];
      const executable = process.platform === "win32" ? "npm.cmd" : "npm";
      const { stdout, stderr } = await new Promise((resolve, reject) => {
        execFile(executable, args, {
          cwd: projectPath,
          encoding: "utf-8",
          timeout: 30000,
          maxBuffer: 1024 * 1024,
          shell: process.platform === "win32",
        }, (error, output, errorOutput) => {
          if (error) {
            error.output = `${output || ""}${errorOutput || ""}`;
            reject(error);
          } else resolve({ stdout: output, stderr: errorOutput });
        });
      });
      results.push({ cmd, ok: true, output: `${stdout}${stderr}`.trim() });
    } catch (err) {
      results.push({ cmd, ok: false, error: err.output || err.message });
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
  const projectPath = resolveProjectPath(req.params.project);
  if (!projectPath) return res.status(400).json({ error: "projectName inválido o fuera de proyectos" });
  const configs = detectAppConfig(projectPath);
  res.json({ configs });
});

app.post("/api/runner/start", requireAdmin, async (req, res) => {
  const { projectName } = req.body;
  if (!projectName) return res.status(400).json({ error: "projectName requerido" });

  try {
    if (runningApps.has(projectName)) {
      const info = runningApps.get(projectName);
      return res.json({ ok: true, already: true, port: info.port, url: `http://localhost:${info.port}` });
    }

    const projectPath = resolveProjectPath(projectName);
    if (!projectPath) return res.status(400).json({ error: "projectName inválido o fuera de proyectos" });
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

app.post("/api/runner/stop", requireAdmin, (req, res) => {
  const { projectName } = req.body;
  const info = runningApps.get(projectName);
  if (!info) return res.json({ ok: true, already: true });
  info.process.kill("SIGTERM");
  runningApps.delete(projectName);
  res.json({ ok: true });
});

app.get("/api/tasks",    (req, res) => res.json(taskManager.getAll()));
app.post("/api/tasks",   requireAdmin, (req, res) => {
  const { title, description, priority, assignedRole } = req.body;
  if (!title) return res.status(400).json({ error: "title requerido" });
  res.json(taskManager.enqueue({ title, description, priority, assignedRole }));
});
app.patch("/api/tasks/:id", requireAdmin, (req, res) => {
  const task = taskManager.update(req.params.id, req.body);
  if (!task) return res.status(404).json({ error: "Tarea no encontrada" });
  res.json(task);
});
app.delete("/api/tasks", requireAdmin, (req, res) => { taskManager.clear(); res.json({ ok: true }); });

// ── MONITOR ───────────────────────────────────────────────────────────

app.get("/api/monitor/alerts",  (req, res) => res.json(monitor.getAlerts()));
app.get("/api/monitor/metrics", (req, res) => res.json(monitor.getMetrics()));

// ── AUTH ──────────────────────────────────────────────────────────────

app.get("/api/auth/status", (req, res) => {
  res.json({ setupRequired: loadUsers().length === 0 });
});

app.post("/api/auth/setup", (req, res) => {
  const { username, password } = req.body || {};
  const setup = createInitialAdmin(username, password);
  if (!setup.ok) {
    const status = setup.error.includes("ya se completó") || setup.error.includes("en curso") ? 409 : 400;
    return res.status(status).json({ error: setup.error });
  }
  const result = loginUser(username, password);
  if (!result) return res.status(500).json({ error: "No se pudo iniciar sesión después de configurar el administrador." });
  res.status(201).json(result);
});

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
  if (!/^[A-Za-z0-9._-]{3,32}$/.test(username) || typeof password !== "string" || password.length < 12 || password.length > 256) {
    return res.status(400).json({ error: "Usuario inválido o contraseña fuera del rango de 12-256 caracteres." });
  }
  const user = { id: `u_${Date.now()}`, username, password: hashPassword(password), role };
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
  if (password) {
    if (typeof password !== "string" || password.length < 12 || password.length > 256) {
      return res.status(400).json({ error: "La contraseña debe tener entre 12 y 256 caracteres." });
    }
    users[idx].password = hashPassword(password);
  }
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

if (process.env.NODE_ENV !== "test" && process.env.NODE_ENV !== "mcp-stdio") {
  metrics.recoverStale(); // marcar runs colgados como aborted al arrancar
  monitor.start();
  app.listen(PORT, HOST, () => console.log(`Backend running on http://${HOST}:${PORT}`));
}

// ── Inbound MCP (Streamable HTTP) ─────────────────────────────────────
async function handleMcpHttp(req, res) {
  try {
    const server = createOrchestratorMcpServer(getMcpHandlers());
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("[MCP HTTP]", err?.message || err);
    if (!res.headersSent) {
      res.status(500).json({ error: err?.message || "MCP handler failed" });
    }
  }
}

app.post("/mcp", requireAuth, handleMcpHttp);
app.get("/mcp", requireAuth, handleMcpHttp);
app.delete("/mcp", requireAuth, handleMcpHttp);
