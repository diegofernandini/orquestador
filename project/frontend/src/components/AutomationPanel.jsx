import React, { useState, useEffect, useRef } from "react";
import "./AutomationPanel.css";
import ProductDesignerPipeline from "./ProductDesignerPipeline.jsx";
import { useAuth } from "../auth/AuthContext.jsx";

const PRIORITY_COLOR = { high: "#ef4444", medium: "#eab308", low: "#22c55e" };
const STEP_LABELS = ["Orquestador", "Arquitecto", "Implementador", "Review"];

const PIPELINE_PATTERNS = [
  {
    id: "codigo-secuencial",
    label: "Codigo secuencial",
    icon: "⚡",
    description: "Pipeline lineal de 4 pasos: Orquestador → Arquitecto → Implementador → Review",
  },
  {
    id: "product-designer-hybrid",
    label: "Product Designer Hybrid",
    icon: "🎨",
    description: "Pipeline híbrido con agentes paralelos de diseño, UX y generación de prototipos",
  },
];

export default function AutomationPanel() {
  const { token, authFetch } = useAuth();
  const [input, setInput] = useState("");
  const [pipelineStatus, setPipelineStatus] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [metrics, setMetrics] = useState({});
  const [newTask, setNewTask] = useState({ title: "", priority: "medium", assignedRole: "orquestador" });
  const [selectedPattern, setSelectedPattern] = useState("codigo-secuencial");
  const [patternDropdownOpen, setPatternDropdownOpen] = useState(false);
  const eventSourceRef = useRef(null);
  const dropdownRef = useRef(null);

  useEffect(() => {
    fetchAll();
    // SSE
    const es = new EventSource(`/api/events?token=${encodeURIComponent(token || "")}`);
    eventSourceRef.current = es;
    es.addEventListener("step:start",      (e) => setPipelineStatus((s) => ({ ...s, ...JSON.parse(e.data), event: "running" })));
    es.addEventListener("step:done",       (e) => setPipelineStatus((s) => ({ ...s, ...JSON.parse(e.data), event: "done" })));
    es.addEventListener("step:error",      (e) => setPipelineStatus((s) => ({ ...s, ...JSON.parse(e.data), event: "error" })));
    es.addEventListener("pipeline:done",   () => { fetchAll(); setPipelineStatus((s) => ({ ...s, event: "finished" })); });
    es.addEventListener("alert",           (e) => setAlerts((a) => [JSON.parse(e.data), ...a].slice(0, 30)));
    es.addEventListener("metrics",         (e) => setMetrics(JSON.parse(e.data)));
    es.addEventListener("blackboard:change", () => fetchTasks());
    return () => es.close();
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setPatternDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function fetchAll() {
    fetchTasks();
    fetchAlerts();
    fetchMetrics();
    fetchPipelineStatus();
  }

  async function fetchTasks()          { const r = await authFetch("/api/tasks");           setTasks(await r.json()); }
  async function fetchAlerts()         { const r = await authFetch("/api/monitor/alerts");  setAlerts(await r.json()); }
  async function fetchMetrics()        { const r = await authFetch("/api/monitor/metrics"); setMetrics(await r.json()); }
  async function fetchPipelineStatus() { const r = await authFetch("/api/pipeline/state"); setPipelineStatus(await r.json()); }

  async function runPipeline() {
    if (!input.trim()) return;
    await authFetch("/api/pipeline/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input }),
    });
    setInput("");
  }

  async function addTask() {
    if (!newTask.title.trim()) return;
    await authFetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newTask),
    });
    setNewTask({ title: "", priority: "medium", assignedRole: "orquestador" });
    fetchTasks();
  }

  async function updateTaskStatus(id, status) {
    await authFetch(`/api/tasks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    fetchTasks();
  }

  const currentStep = pipelineStatus?.currentStep ?? -1;
  const isRunning   = pipelineStatus?.running ?? false;
  const activePattern = PIPELINE_PATTERNS.find((p) => p.id === selectedPattern);

  return (
    <div className="automation">
      {/* ── Métricas ── */}
      <div className="metrics-row">
        <Metric label="Ollama" value={metrics.ollamaOnline ? "online" : "offline"} ok={metrics.ollamaOnline} />
        <Metric label="Pendientes" value={metrics.tasksPending ?? "—"} />
        <Metric label="Completadas" value={metrics.tasksDone ?? "—"} ok />
        <Metric label="Último cambio" value={metrics.lastBlackboardChange ? new Date(metrics.lastBlackboardChange).toLocaleTimeString() : "—"} />
      </div>

      {/* ── Pipeline automático ── */}
      <section className="section">
        {/* Header with dropdown */}
        <div className="pipeline-header">
          <h3 className="section-title">⚡ Pipeline Automático</h3>

          {/* Pattern selector dropdown */}
          <div className="pattern-selector" ref={dropdownRef}>
            <button
              id="pipeline-pattern-dropdown-btn"
              className="pattern-dropdown-btn"
              onClick={() => setPatternDropdownOpen((v) => !v)}
              aria-haspopup="listbox"
              aria-expanded={patternDropdownOpen}
            >
              <span className="pattern-dropdown-icon">{activePattern?.icon}</span>
              <span className="pattern-dropdown-label">{activePattern?.label}</span>
              <span className={`pattern-dropdown-chevron ${patternDropdownOpen ? "open" : ""}`}>▾</span>
            </button>

            {patternDropdownOpen && (
              <div className="pattern-dropdown-menu" role="listbox">
                {PIPELINE_PATTERNS.map((pattern) => (
                  <button
                    key={pattern.id}
                    id={`pipeline-pattern-option-${pattern.id}`}
                    className={`pattern-dropdown-item ${selectedPattern === pattern.id ? "selected" : ""}`}
                    role="option"
                    aria-selected={selectedPattern === pattern.id}
                    onClick={() => {
                      setSelectedPattern(pattern.id);
                      setPatternDropdownOpen(false);
                    }}
                  >
                    <span className="pattern-item-icon">{pattern.icon}</span>
                    <div className="pattern-item-text">
                      <span className="pattern-item-label">{pattern.label}</span>
                      <span className="pattern-item-desc">{pattern.description}</span>
                    </div>
                    {selectedPattern === pattern.id && <span className="pattern-item-check">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── Codigo secuencial view ── */}
        {selectedPattern === "codigo-secuencial" && (
          <>
            <div className="pipeline-steps">
              {STEP_LABELS.map((label, i) => (
                <div key={i} className={`pipeline-step ${i === currentStep && isRunning ? "active" : ""} ${pipelineStatus?.log?.[i]?.status === "ok" ? "done" : ""} ${pipelineStatus?.log?.[i]?.status === "error" ? "err" : ""}`}>
                  <span className="step-num">{i + 1}</span>
                  <span>{label}</span>
                </div>
              ))}
            </div>
            <div className="pipeline-input-row">
              <input
                className="auto-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && runPipeline()}
                placeholder="Objetivo para el pipeline completo..."
                disabled={isRunning}
              />
              <button className="run-btn" onClick={runPipeline} disabled={isRunning || !input.trim()}>
                {isRunning ? "Ejecutando..." : "▶ Ejecutar"}
              </button>
            </div>
          </>
        )}

        {/* ── Product Designer Hybrid view ── */}
        {selectedPattern === "product-designer-hybrid" && (
          <>
            <div className="pdh-description">
              <span className="pdh-badge">🧪 Hybrid Multi-Agent</span>
              <p className="pdh-desc-text">
                Parallel research → UX architecture → Design system → Critique loop → React prototype
              </p>
            </div>
            <ProductDesignerPipeline isRunning={isRunning} activeStageId={null} />
            <div className="pipeline-input-row">
              <input
                className="auto-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && runPipeline()}
                placeholder="Describe el producto a diseñar..."
                disabled={isRunning}
              />
              <button className="run-btn" onClick={runPipeline} disabled={isRunning || !input.trim()}>
                {isRunning ? "Diseñando..." : "▶ Ejecutar"}
              </button>
            </div>
          </>
        )}
      </section>

      {/* ── Gestión de tareas ── */}
      <section className="section">
        <h3 className="section-title">📋 Cola de Tareas</h3>
        <div className="task-form">
          <input
            className="auto-input"
            value={newTask.title}
            onChange={(e) => setNewTask((t) => ({ ...t, title: e.target.value }))}
            onKeyDown={(e) => e.key === "Enter" && addTask()}
            placeholder="Nueva tarea..."
          />
          <select className="auto-select" value={newTask.priority} onChange={(e) => setNewTask((t) => ({ ...t, priority: e.target.value }))}>
            <option value="high">Alta</option>
            <option value="medium">Media</option>
            <option value="low">Baja</option>
          </select>
          <select className="auto-select" value={newTask.assignedRole} onChange={(e) => setNewTask((t) => ({ ...t, assignedRole: e.target.value }))}>
            <option value="orquestador">Orquestador</option>
            <option value="arquitectura">Arquitecto</option>
            <option value="implementacion">Implementador</option>
            <option value="review">Review</option>
          </select>
          <button className="run-btn" onClick={addTask}>+ Añadir</button>
        </div>
        <div className="task-list">
          {tasks.length === 0 && <p className="empty-hint">Sin tareas en cola.</p>}
          {tasks.map((t) => (
            <div key={t.id} className={`task-row status-${t.status}`}>
              <span className="priority-dot" style={{ background: PRIORITY_COLOR[t.priority] }} title={t.priority} />
              <span className="task-title">{t.title}</span>
              <span className="task-role">{t.assignedRole}</span>
              <select
                className="status-select"
                value={t.status}
                onChange={(e) => updateTaskStatus(t.id, e.target.value)}
              >
                <option value="pending">pending</option>
                <option value="in_progress">in_progress</option>
                <option value="done">done</option>
                <option value="failed">failed</option>
              </select>
            </div>
          ))}
        </div>
      </section>

      {/* ── Alertas ── */}
      <section className="section alerts-section">
        <h3 className="section-title">🔔 Alertas</h3>
        <div className="alert-list">
          {alerts.length === 0 && <p className="empty-hint">Sin alertas.</p>}
          {alerts.map((a, i) => (
            <div key={i} className={`alert-row level-${a.level}`}>
              <span className="alert-ts">{new Date(a.ts).toLocaleTimeString()}</span>
              <span>{a.message}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value, ok }) {
  return (
    <div className="metric">
      <span className="metric-label">{label}</span>
      <span className={`metric-value ${ok === true ? "ok" : ok === false ? "err" : ""}`}>{value}</span>
    </div>
  );
}
