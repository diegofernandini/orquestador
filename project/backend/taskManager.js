/**
 * taskManager.js
 * Gestión de tareas con prioridades. Permite a los agentes encolar,
 * priorizar y asignar trabajo sin intervención humana.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TASKS_FILE = path.join(__dirname, "tasks.json");

function loadTasks() {
  try { return JSON.parse(fs.readFileSync(TASKS_FILE, "utf-8")); }
  catch { return []; }
}

function saveTasks(tasks) {
  fs.writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2), "utf-8");
}

export const taskManager = {
  /** Añade una tarea a la cola */
  enqueue({ title, description = "", priority = "medium", assignedRole = "orquestador" }) {
    const tasks = loadTasks();
    const task = {
      id: `task_${Date.now()}`,
      title,
      description,
      priority,          // high | medium | low
      assignedRole,
      status: "pending", // pending | in_progress | done | failed
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    tasks.push(task);
    saveTasks(tasks);
    return task;
  },

  /** Devuelve la siguiente tarea pendiente por prioridad */
  next() {
    const tasks = loadTasks();
    const ORDER = { high: 0, medium: 1, low: 2 };
    const pending = tasks
      .filter((t) => t.status === "pending")
      .sort((a, b) => ORDER[a.priority] - ORDER[b.priority]);
    return pending[0] || null;
  },

  /** Actualiza el estado de una tarea */
  update(id, patch) {
    const tasks = loadTasks();
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    tasks[idx] = { ...tasks[idx], ...patch, updatedAt: new Date().toISOString() };
    saveTasks(tasks);
    return tasks[idx];
  },

  getAll() { return loadTasks(); },

  getById(id) { return loadTasks().find((t) => t.id === id) || null; },

  clear() { saveTasks([]); },
};
