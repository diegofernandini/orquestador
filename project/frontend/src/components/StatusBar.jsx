import React from "react";
import "./StatusBar.css";

const STATUS_MAP = {
  online: { label: "Ollama online", color: "#22c55e" },
  offline: { label: "Ollama offline", color: "#ef4444" },
  "no-models": { label: "Sin modelos", color: "#eab308" },
  checking: { label: "Verificando...", color: "#737373" },
};

export default function StatusBar({ ollamaStatus, activeRole }) {
  const s = STATUS_MAP[ollamaStatus] || STATUS_MAP.checking;
  return (
    <footer className="status-bar">
      <span className="status-dot" style={{ background: s.color }} />
      <span className="status-label">{s.label}</span>
      <span className="sep">·</span>
      <span>Agente activo: <strong style={{ color: activeRole.color }}>{activeRole.label}</strong></span>
      <span className="sep">·</span>
      <span className="status-hint">Enter para enviar · Shift+Enter nueva línea</span>
    </footer>
  );
}
