import React, { useState, useEffect, useRef } from "react";
import ChatPanel from "./components/ChatPanel.jsx";
import CanvasLoader from "./components/CanvasLoader.jsx";
import "./App.css";

const ROLES = [
  { id: "orquestador", label: "Orquestador", model: "llama3.1", color: "#7c3aed" },
  { id: "arquitectura", label: "Arquitecto", model: "qwen2.5:32b", color: "#0ea5e9" },
  { id: "implementacion", label: "Implementador", model: "qwen2.5-coder", color: "#22c55e" },
  { id: "review", label: "Review", model: "llama3.1", color: "#eab308" },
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
    <div className="app" style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100vh", backgroundColor: "#0f172a" }}>
      <main className="main" style={{ position: 'relative', width: "100%", maxWidth: "800px", height: "80vh", display: "flex", flexDirection: "column" }}>
        
        <ChatPanel activeRole={activeRole} onSend={sendMessage} loading={loading} />
        
        {loading && <CanvasLoader message={`Generando con ${activeRole.model}...`} />}
      </main>
    </div>
  );
}
