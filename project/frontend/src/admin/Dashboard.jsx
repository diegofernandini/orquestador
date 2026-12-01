import React, { useState, useEffect } from "react";
import { useAuth } from "../auth/AuthContext.jsx";
import "./Dashboard.css";

const AGENT_COLORS = {
  orquestador:    "#7c3aed",
  arquitectura:   "#0ea5e9",
  implementacion: "#22c55e",
  review:         "#eab308",
};

function ms(val) {
  if (!val) return "—";
  if (val < 1000) return `${val}ms`;
  if (val < 60000) return `${(val / 1000).toFixed(1)}s`;
  return `${(val / 60000).toFixed(1)}m`;
}

export default function Dashboard() {
  const { authFetch } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    load();
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, []);

  async function load() {
    try {
      const r = await authFetch("/api/metrics");
      setSummary(await r.json());
    } catch {}
    finally { setLoading(false); }
  }

  async function handleForceStop() {
    setResetting(true);
    try {
      await authFetch("/api/pipeline/reset-lock", { method: "POST" });
      // Pequeña pausa para que el backend procese el abort antes de recargar
      await new Promise((r) => setTimeout(r, 300));
      await load();
    } catch {}
    finally { setResetting(false); }
  }

  if (loading) return <div className="dash"><p className="dash-hint">Cargando métricas...</p></div>;
  if (!summary) return <div className="dash"><p className="dash-hint">Sin datos.</p></div>;

  return (
    <div className="dash">
      <h2 className="dash-title">Dashboard de Performance</h2>

      {/* KPIs */}
      <div className="kpi-row">
        <KPI label="Total ejecuciones" value={summary.total} />
        <KPI label="Completadas"       value={summary.done}    color="#22c55e" />
        <KPI label="Errores"           value={summary.errors}  color="#ef4444" />
        <KPI label="En curso"          value={summary.running} color="#eab308" />
        <KPI label="Duración media"    value={ms(summary.avgDurationMs)} />
      </div>

      {/* Botón de emergencia para liberar el pipeline si quedó bloqueado */}
      {summary.running > 0 && (
        <div className="force-stop-row">
          <span className="force-stop-hint">⚠ Hay un pipeline en ejecución</span>
          <button
            className="force-stop-btn"
            onClick={handleForceStop}
            disabled={resetting}
          >
            {resetting ? "Deteniendo..." : "■ Forzar detención"}
          </button>
        </div>
      )}

      {/* Por agente */}
      <h3 className="dash-section">Por agente</h3>
      <div className="agent-grid">
        {Object.entries(summary.byAgent || {}).map(([role, data]) => (
          <div key={role} className="agent-card" style={{ borderLeftColor: AGENT_COLORS[role] || "#484f58" }}>
            <span className="agent-name" style={{ color: AGENT_COLORS[role] }}>{role}</span>
            <div className="agent-stats">
              <span>Ejecuciones: {data.count}</span>
              <span>Tiempo medio: {ms(data.count ? Math.round(data.totalMs / data.count) : 0)}</span>
              <span>Tokens totales: {data.totalTokens.toLocaleString()}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Historial reciente */}
      <h3 className="dash-section">Últimas ejecuciones</h3>
      <div className="runs-list">
        {summary.recent?.length === 0 && <p className="dash-hint">Sin ejecuciones aún.</p>}
        {summary.recent?.map((run) => (
          <div key={run.id} className={`run-row status-${run.status}`}>
            <span className={`run-status`}>{run.status}</span>
            <span className="run-goal">{run.goal?.slice(0, 60)}{run.goal?.length > 60 ? "…" : ""}</span>
            <span className="run-project">{run.projectName}</span>
            <span className="run-user">{run.user}</span>
            <span className="run-dur">{ms(run.totalDurationMs)}</span>
            <span className="run-date">{new Date(run.startedAt).toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function KPI({ label, value, color }) {
  return (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value" style={color ? { color } : {}}>{value ?? "—"}</span>
    </div>
  );
}
