import React, { useState, useEffect, useRef } from "react";
import Blackboard from "./components/Blackboard.jsx";
import ChatPanel from "./components/ChatPanel.jsx";
import StatusBar from "./components/StatusBar.jsx";
import AutomationPanel from "./components/AutomationPanel.jsx";
import CanvasLoader from "./components/CanvasLoader.jsx";
import "./App.css";

const ROLES = [
  { id: "orquestador", label: "Orquestador", model: "llama3", color: "#7c3aed" },
  { id: "arquitectura", label: "Arquitecto", model: "qwen", color: "#0ea5e9" },
  { id: "implementacion", label: "Implementador", model: "deepseek", color: "#22c55e" },
  { id: "review", label: "Review", model: "llama3", color: "#eab308" },
];

export default function App() {
  const [activeRole, setActiveRole] = useState(ROLES[0]);
  const [activeView, setActiveView] = useState("chat"); // "chat" | "automation"
  const [blackboard, setBlackboard] = useState("");
  const [loading, setLoading] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState("checking");
  const blackboardRef = useRef("");
  const ollamaStatusRef = useRef("checking");

  // Poll blackboard every 3s
  useEffect(() => {
    fetchBlackboard();
    const id = setInterval(fetchBlackboard, 3000);
    return () => clearInterval(id);
  }, []);

  // Check Ollama status
  useEffect(() => {
    checkOllama();
    const id = setInterval(checkOllama, 10000);
    return () => clearInterval(id);
  }, []);

  async function fetchBlackboard() {
    try {
      const r = await fetch("/api/blackboard");
      const d = await r.json();
      const nextContent = d.content || "";
      if (nextContent !== blackboardRef.current) {
        blackboardRef.current = nextContent;
        setBlackboard(nextContent);
      }
    } catch {}
  }

  async function checkOllama() {
    try {
      const r = await fetch("/api/models");
      const d = await r.json();
      const nextStatus = d.models?.length > 0 ? "online" : "no-models";
      if (nextStatus !== ollamaStatusRef.current) {
        ollamaStatusRef.current = nextStatus;
        setOllamaStatus(nextStatus);
      }
    } catch {
      if (ollamaStatusRef.current !== "offline") {
        ollamaStatusRef.current = "offline";
        setOllamaStatus("offline");
      }
    }
  }

  async function sendMessage(userInput) {
    setLoading(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: activeRole.model,
          role: activeRole.id,
          userInput,
        }),
      });
      const d = await r.json();
      if (d.content && d.content !== blackboardRef.current) {
        blackboardRef.current = d.content;
        setBlackboard(d.content);
      }
      return d.content || d.error || "Sin respuesta";
    } catch (e) {
      return `Error: ${e.message}`;
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <header className="header">
        <span className="logo">⬡ ORQUESTADOR</span>
        <nav className="roles">
          {ROLES.map((r) => (
            <button
              key={r.id}
              className={`role-btn ${activeRole.id === r.id ? "active" : ""}`}
              style={{ "--role-color": r.color }}
              onClick={() => setActiveRole(r)}
            >
              {r.label}
              <span className="model-tag">{r.model}</span>
            </button>
          ))}
        </nav>
        <div className="view-toggle">
          <button className={`view-btn ${activeView === "chat" ? "active" : ""}`} onClick={() => setActiveView("chat")}>Chat</button>
          <button className={`view-btn ${activeView === "automation" ? "active" : ""}`} onClick={() => setActiveView("automation")}>⚡ Auto</button>
        </div>
      </header>

      <main className="main" style={{ position: 'relative' }}>
        <Blackboard content={blackboard} />
        {activeView === "chat" ? (
          <ChatPanel activeRole={activeRole} onSend={sendMessage} loading={loading} />
        ) : (
          <AutomationPanel />
        )}
        
        {loading && <CanvasLoader message={`Generando con ${activeRole.model}...`} />}
      </main>

      <StatusBar ollamaStatus={ollamaStatus} activeRole={activeRole} />
    </div>
  );
}
