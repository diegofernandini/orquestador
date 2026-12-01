import React, { useState, useEffect } from "react";
import "./FolderPanel.css";
import { useAuth } from "../auth/AuthContext.jsx";

export default function FolderPanel({ onSelectProject, activeProject }) {
  const { token } = useAuth();
  const [tree, setTree] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchTree();
    const id = setInterval(fetchTree, 4000);
    return () => clearInterval(id);
  }, []);

  async function fetchTree() {
    try {
      const r = await fetch("/api/fs/tree", { headers: { Authorization: `Bearer ${token}` } });
      const d = await r.json();
      setTree(d.tree || []);
    } catch {}
    finally { setLoading(false); }
  }

  return (
    <div className="folder-panel">
      <div className="fp-header">
        <span className="fp-title">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
          </svg>
          Proyectos
        </span>
        <button className="fp-refresh" onClick={fetchTree} title="Refrescar">↺</button>
      </div>
      <div className="fp-tree">
        {loading && <p className="fp-hint">Cargando...</p>}
        {!loading && tree.length === 0 && <p className="fp-hint">Sin proyectos aún.</p>}
        {tree.map((node) => (
          <TreeNode
            key={node.name}
            node={node}
            depth={0}
            activeProject={activeProject}
            onSelectProject={onSelectProject}
          />
        ))}
      </div>
    </div>
  );
}

function TreeNode({ node, depth, activeProject, onSelectProject }) {
  const [open, setOpen] = useState(depth === 0);
  const isDir = node.type === "dir";
  const isRoot = depth === 0;
  const isActive = isRoot && activeProject === node.name;
  const indent = depth * 14;

  function handleClick() {
    if (!isDir) return;
    setOpen((v) => !v);
    if (isRoot && onSelectProject) onSelectProject(node.name);
  }

  return (
    <div>
      <div
        className={`fp-node ${isDir ? "dir" : "file"} ${isActive ? "active" : ""}`}
        style={{ paddingLeft: 10 + indent }}
        onClick={handleClick}
      >
        <span className="fp-icon">{isDir ? (open ? "▾" : "▸") : "·"}</span>
        <span className="fp-name">{node.name}</span>
        {!isDir && node.size != null && (
          <span className="fp-size">{formatSize(node.size)}</span>
        )}
      </div>
      {isDir && open && node.children?.map((child) => (
        <TreeNode key={child.name} node={child} depth={depth + 1} activeProject={activeProject} onSelectProject={onSelectProject} />
      ))}
    </div>
  );
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes}b`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}k`;
  return `${(bytes / 1024 / 1024).toFixed(1)}M`;
}
