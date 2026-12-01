import React, { useState, useRef, useEffect } from "react";
import Markdown from "react-markdown";
import AgentBubble from "./AgentBubble.jsx";
import "./ChatPanel.css";
import { useAuth } from "../auth/AuthContext.jsx";

export default function ChatPanel({ activeRole, roles, onRoleChange }) {
  const { token } = useAuth();
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [streaming, setStreaming] = useState(false);
  const bottomRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleSubmit(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || streaming) return;

    setMessages((m) => [...m, { role: "user", content: text }]);
    setInput("");
    setStreaming(true);

    // Añadir burbuja vacía del asistente que iremos llenando
    setMessages((m) => [...m, { role: "assistant", content: "", agentRole: activeRole.id, agentColor: activeRole.color }]);

    try {
      const abort = new AbortController();
      abortRef.current = abort;

      const res = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ model: activeRole.model, role: activeRole.id, userInput: text }),
        signal: abort.signal,
      });

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        // El servidor envía líneas JSON igual que Ollama
        for (const line of chunk.split("\n")) {
          if (!line.trim()) continue;
          try {
            const json = JSON.parse(line);
            const token = json?.message?.content || "";
            accumulated += token;
            setMessages((m) => {
              const copy = [...m];
              copy[copy.length - 1] = { ...copy[copy.length - 1], content: accumulated };
              return copy;
            });
          } catch {}
        }
      }

      // Persistir en KB al terminar
      fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: accumulated, agent: activeRole.id }),
      }).catch(() => {});

    } catch (err) {
      if (err.name !== "AbortError") {
        setMessages((m) => {
          const copy = [...m];
          copy[copy.length - 1] = { ...copy[copy.length - 1], content: `Error: ${err.message}` };
          return copy;
        });
      }
    } finally {
      setStreaming(false);
    }
  }

  function handleStop() {
    abortRef.current?.abort();
  }

  return (
    <div className="chat">
      <div className="role-bar">
        {roles.map((r) => (
          <button
            key={r.id}
            className={`role-pill ${activeRole.id === r.id ? "active" : ""}`}
            style={{ "--c": r.color }}
            onClick={() => !streaming && onRoleChange(r)}
          >
            {r.label}
            <span className="model-name">{r.model}</span>
          </button>
        ))}
      </div>

      <div className="messages">
        {messages.length === 0 && (
          <p className="hint">
            Habla con <span style={{ color: activeRole.color }}>{activeRole.label}</span> · {activeRole.model}
          </p>
        )}
        {messages.map((msg, i) => (
          msg.role === "assistant" ? (
            <AgentBubble
              key={i}
              label={msg.agentRole || activeRole.id}
              model={msg.model || ""}
              color={msg.agentColor || activeRole.color}
              content={msg.content}
              isStreaming={streaming && i === messages.length - 1}
              role={msg.agentRole || activeRole.id}
            />
          ) : (
            <div key={i} className={`msg ${msg.role}`}>
              <span className="msg-who">{msg.role === "user" ? "tú" : msg.agentRole}</span>
              <div className="msg-body">
                {msg.content
                  ? <Markdown>{msg.content}</Markdown>
                  : <span className="cursor-blink">▋</span>
                }
              </div>
            </div>
          )
        ))}
        <div ref={bottomRef} />
      </div>

      <form className="input-row" onSubmit={handleSubmit}>
        <textarea
          className="input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSubmit(e); } }}
          placeholder={`Mensaje para ${activeRole.label}...`}
          rows={2}
          disabled={streaming}
        />
        {streaming
          ? <button type="button" className="send stop" onClick={handleStop}>■</button>
          : <button className="send" type="submit" disabled={!input.trim()}>↵</button>
        }
      </form>
    </div>
  );
}
