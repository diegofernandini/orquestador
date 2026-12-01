import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "../auth/AuthContext.jsx";
import "./PreviewPanel.css";

export default function PreviewPanel({ project, onError }) {
  const { token, authFetch } = useAuth();
  const [running, setRunning]     = useState(false);
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState(null);
  const [logs, setLogs]           = useState([]);
  const [appUrl, setAppUrl]       = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const [inputUrl, setInputUrl]   = useState("");
  const [iframeKey, setIframeKey] = useState(0);
  const logsRef = useRef(null);
  const esRef   = useRef(null);

  // Reset al cambiar de proyecto
  useEffect(() => {
    setRunning(false);
    setLoading(false);
    setError(null);
    setLogs([]);
    setAppUrl("");
    setManualUrl("");
  }, [project]);

  useEffect(() => {
    if (logsRef.current) logsRef.current.scrollTop = logsRef.current.scrollHeight;
  }, [logs]);

  function startSSE(projectName) {
    if (esRef.current) esRef.current.close();
    const es = new EventSource(`/api/events?token=${encodeURIComponent(token || "")}`);
    esRef.current = es;
    es.addEventListener("runner:log", (e) => {
      const { project: p, line } = JSON.parse(e.data);
      if (p !== projectName) return;
      setLogs((l) => [...l, line].slice(-150));
    });
    es.addEventListener("runner:stopped", (e) => {
      const { project: p } = JSON.parse(e.data);
      if (p !== projectName) return;
      setRunning(false);
      setAppUrl("");
      es.close();
    });
  }

  async function handlePlay() {
    if (!project) return;
    setLoading(true);
    setError(null);
    setLogs([]);

    try {
      const r = await authFetch("/api/runner/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectName: project }),
      });

      const data = await r.json().catch(() => null);

      if (!r.ok || !data?.ok) {
        const errMsg = data?.error || `Error ${r.status}`;
        setError(errMsg);
        console.log("[preview] onError llamado con:", errMsg, "onError existe:", !!onError);
        onError?.(errMsg);
        setLoading(false);
        return;
      }

      setRunning(true);
      setAppUrl(data.url);
      setIframeKey((k) => k + 1);
      startSSE(project);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleStop() {
    if (!project) return;
    try {
      await authFetch("/api/runner/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectName: project }),
      });
    } catch {}
    setRunning(false);
    setAppUrl("");
    setLogs([]);
    if (esRef.current) { esRef.current.close(); esRef.current = null; }
  }

  function handleLoadUrl(e) {
    e.preventDefault();
    const target = inputUrl.trim();
    if (!target) return;
    setManualUrl(target);
    setIframeKey((k) => k + 1);
  }

  const displayUrl = manualUrl || appUrl;

  return (
    <div className="preview-panel">
      <div className="preview-header">
        <span className="preview-title">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="3" width="20" height="14" rx="2"/>
            <line x1="8" y1="21" x2="16" y2="21"/>
            <line x1="12" y1="17" x2="12" y2="21"/>
          </svg>
          Preview {project ? <span className="preview-project">· {project}</span> : ""}
        </span>

        {project && (
          <div className="preview-controls">
            {running ? (
              <button className="preview-btn runner-stop" onClick={handleStop}>■ Stop</button>
            ) : (
              <button className="preview-btn runner-start" onClick={handlePlay} disabled={loading}>
                {loading ? "..." : "▶ Run"}
              </button>
            )}
            <span className={`runner-status ${running ? "on" : "off"}`}>
              {running ? `● ${appUrl}` : "○ off"}
            </span>
          </div>
        )}

        <form className="preview-url-form" onSubmit={handleLoadUrl}>
          <input
            className="preview-url-input"
            value={inputUrl}
            onChange={(e) => setInputUrl(e.target.value)}
            placeholder={displayUrl || "http://localhost:3000"}
          />
          <button type="submit" className="preview-btn">↵</button>
          <button type="button" className="preview-btn" onClick={() => setIframeKey((k) => k + 1)}>↺</button>
        </form>
      </div>

      <div className="preview-body">
        {displayUrl ? (
          <iframe
            key={iframeKey}
            src={displayUrl}
            className="preview-iframe"
            title="preview"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          />
        ) : (
          <div className="preview-empty">
            {project ? (
              <>
                <p>App detenida</p>
                <p className="preview-hint">Presiona ▶ Run para levantar el proyecto</p>
                {error && <p className="preview-error">{error}</p>}
              </>
            ) : (
              <>
                <p>Selecciona un proyecto en el panel izquierdo</p>
                <p className="preview-hint">o ingresa una URL arriba</p>
              </>
            )}
          </div>
        )}
      </div>

      {logs.length > 0 && (
        <div className="preview-logs" ref={logsRef}>
          {logs.map((line, i) => (
            <div key={i} className="log-line">{line}</div>
          ))}
        </div>
      )}
    </div>
  );
}
