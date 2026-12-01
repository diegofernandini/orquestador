import React, { useEffect, useState } from "react";
import "./McpPanel.css";
import { useAuth } from "../auth/AuthContext.jsx";

export default function McpPanel() {
  const { token } = useAuth();
  const [state, setState] = useState(null);
  const [health, setHealth] = useState(null);
  const [outputs, setOutputs] = useState([]);
  const [graph, setGraph] = useState(null);

  useEffect(() => {
    const headers = { Authorization: `Bearer ${token}` };
    fetch("/api/mcp/state", { headers }).then((r) => r.json()).then(setState).catch(() => setState(null));
    fetch("/api/mcp/health?server=penpot", { headers }).then((r) => r.json()).then((d) => setHealth(d.health || null)).catch(() => setHealth(null));
    fetch("/api/memory/mcp-outputs", { headers }).then((r) => r.json()).then((d) => setOutputs(d.outputs || [])).catch(() => setOutputs([]));
    fetch("/api/mcp/graph?server=penpot", { headers }).then((r) => r.json()).then((d) => setGraph(d.graph || null)).catch(() => setGraph(null));
  }, []);

  return (
    <div className="mcp-panel">
      <div className="mcp-header">MCP</div>
      <div className="mcp-body">
        <div className="mcp-section">
          <strong>Servers</strong>
          <pre className="mcp-json">{JSON.stringify(state?.state || {}, null, 2)}</pre>
        </div>
        <div className="mcp-section">
          <strong>Health</strong>
          <div className="mcp-health">
            {health ? (
              <div>
                <div><strong>Reachable:</strong> {health.reachable ? "yes" : "no"}</div>
                <div><strong>Initialized:</strong> {health.initialized ? "yes" : "no"}</div>
                {health.message && <div><strong>Message:</strong> {health.message}</div>}
              </div>
            ) : (
              <div>Checking...</div>
            )}
          </div>
        </div>
        <div className="mcp-section">
          <strong>Recent outputs</strong>
          <ul className="mcp-outputs">
            {outputs.map((o, i) => (
              <li key={i}>
                <small>{o.title}</small>
                <div className="mcp-output-content">{o.content?.slice?.(0, 300)}</div>
              </li>
            ))}
          </ul>
        </div>
        <div className="mcp-section">
          <strong>Token graph</strong>
          {graph ? (
            <div className="mcp-graph">
              <div className="mcp-graph-meta">Nodes: {graph.nodes.length}, Edges: {graph.edges.length}</div>
              <div className="mcp-graph-list">
                {graph.nodes.slice(0, 20).map((node) => (
                  <div key={node.id} className="mcp-graph-node">
                    <span className="mcp-graph-node-label">{node.label}</span>
                    <span className="mcp-graph-node-type">{node.type}</span>
                  </div>
                ))}
              </div>
              <div className="mcp-graph-edges">
                {graph.edges.slice(0, 30).map((edge, idx) => (
                  <div key={idx} className="mcp-graph-edge">{edge.source} → {edge.target} <em>{edge.relation}</em></div>
                ))}
              </div>
            </div>
          ) : (
            <div>Loading graph…</div>
          )}
        </div>
      </div>
    </div>
  );
}
