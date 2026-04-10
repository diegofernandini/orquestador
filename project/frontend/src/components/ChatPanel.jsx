import React, { useState, useRef, useEffect } from "react";
import Markdown from "react-markdown";
import "./ChatPanel.css";

export default function ChatPanel({ activeRole, onSend, loading }) {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function handleSubmit(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;

    const userMsg = { role: "user", content: text };
    setMessages((m) => [...m, userMsg]);
    setInput("");

    const response = await onSend(text);
    setMessages((m) => [...m, { role: "assistant", content: response, agentRole: activeRole.id }]);
  }

  return (
    <section className="chat-panel">
      <div className="panel-header">
        <span className="panel-title">💬 Chat</span>
        <div className="chat-controls">
          {messages.length > 0 && (
            <button
              type="button"
              className="clear-chat-btn"
              onClick={() => setMessages([])}
              disabled={loading}
            >
              Limpiar
            </button>
          )}
          <span className="agent-badge" style={{ "--role-color": activeRole.color }}>
            {activeRole.label} · {activeRole.model}
          </span>
        </div>
      </div>

      <div className="messages">
        {messages.length === 0 && (
          <p className="empty">Envía un objetivo al agente {activeRole.label}.</p>
        )}
        {messages.map((msg, i) => (
          <div key={i} className={`message ${msg.role}`}>
            <span className="msg-label">
              {msg.role === "user" ? "CEO" : msg.agentRole || "agente"}
            </span>
            <div className="msg-content">
              <Markdown>{msg.content}</Markdown>
            </div>
          </div>
        ))}
        {loading && (
          <div className="message assistant">
            <span className="msg-label">{activeRole.label}</span>
            <div className="msg-content thinking">
              <span className="dot" /><span className="dot" /><span className="dot" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form className="input-area" onSubmit={handleSubmit}>
        <textarea
          className="chat-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSubmit(e); }
          }}
          placeholder={`Escribe un objetivo para ${activeRole.label}...`}
          rows={3}
          disabled={loading}
        />
        <button className="send-btn" type="submit" disabled={loading || !input.trim()}>
          {loading ? "..." : "↵ Enviar"}
        </button>
      </form>
    </section>
  );
}
