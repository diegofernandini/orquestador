/**
 * metrics.js — Registro de ejecuciones del pipeline para el dashboard.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const METRICS_PATH = path.join(__dirname, "metrics.json");

function load() {
  try { return JSON.parse(fs.readFileSync(METRICS_PATH, "utf-8")); }
  catch { return []; }
}

function save(data) {
  fs.writeFileSync(METRICS_PATH, JSON.stringify(data, null, 2), "utf-8");
}

export const metrics = {
  /** Inicia una ejecución y devuelve su id */
  start(goal, projectName, user) {
    // Limpiar cualquier run stale antes de iniciar uno nuevo
    this.recoverStale();
    const runs = load();
    const run = {
      id: `run_${Date.now()}`,
      goal,
      projectName,
      user,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      status: "running",   // running | done | error | aborted
      steps: [],           // { role, model, durationMs, tokens }
      totalDurationMs: null,
    };
    runs.push(run);
    save(runs);
    return run.id;
  },

  /** Registra el resultado de un paso */
  recordStep(runId, role, model, durationMs, tokens) {
    const runs = load();
    const run = runs.find((r) => r.id === runId);
    if (!run) return;
    run.steps.push({ role, model, durationMs, tokens });
    save(runs);
  },

  /** Cierra una ejecución */
  finish(runId, status = "done") {
    const runs = load();
    const run = runs.find((r) => r.id === runId);
    if (!run) return;
    run.finishedAt = new Date().toISOString();
    run.status = status;
    run.totalDurationMs = new Date(run.finishedAt) - new Date(run.startedAt);
    save(runs);
  },

  /** Al arrancar el servidor, cierra cualquier run que quedó en "running" */
  recoverStale() {
    const runs = load();
    let changed = false;
    runs.forEach((r) => {
      if (r.status === "running") {
        r.status = "aborted";
        r.finishedAt = r.finishedAt || new Date().toISOString();
        r.totalDurationMs = new Date(r.finishedAt) - new Date(r.startedAt);
        changed = true;
      }
    });
    if (changed) save(runs);
  },

  getAll() {
    // Normalizar en memoria: runs sin finishedAt nunca se muestran como "running"
    return load().map((r) =>
      r.status === "running" && !r.finishedAt ? { ...r, status: "aborted" } : r
    );
  },

  getSummary() {
    const runs = load();
    // Sanity: cualquier run sin finishedAt se trata como aborted en el resumen
    // (no modifica el archivo, solo el cálculo en memoria)
    const normalized = runs.map((r) =>
      r.status === "running" && !r.finishedAt ? { ...r, status: "aborted" } : r
    );
    const done = normalized.filter((r) => r.status === "done");
    const avgDuration = done.length
      ? Math.round(done.reduce((s, r) => s + (r.totalDurationMs || 0), 0) / done.length)
      : 0;
    const byAgent = {};
    normalized.forEach((r) => r.steps.forEach((s) => {
      if (!byAgent[s.role]) byAgent[s.role] = { count: 0, totalMs: 0, totalTokens: 0 };
      byAgent[s.role].count++;
      byAgent[s.role].totalMs += s.durationMs || 0;
      byAgent[s.role].totalTokens += s.tokens || 0;
    }));
    return {
      total: normalized.length,
      done: done.length,
      errors: normalized.filter((r) => r.status === "error").length,
      running: normalized.filter((r) => r.status === "running").length, // siempre 0 con la normalización
      avgDurationMs: avgDuration,
      byAgent,
      recent: normalized.slice(-10).reverse(),
    };
  },
};
