import React, { useState, useRef } from "react";
import { useAuth } from "../auth/AuthContext.jsx";
import FolderPanel from "../components/FolderPanel.jsx";
import Chat, { ChatErrorContext } from "../components/Chat.jsx";
import PreviewPanel from "../components/PreviewPanel.jsx";
import Dashboard from "./Dashboard.jsx";
import UserManager from "./UserManager.jsx";
import "./AdminLayout.css";

const VIEWS = [
  {
    id: "chat",
    label: "Chat",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
      </svg>
    ),
  },
  {
    id: "dash",
    label: "Dashboard",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="3" width="7" height="9" rx="1"/>
        <rect x="13" y="3" width="9" height="5" rx="1"/>
        <rect x="13" y="12" width="9" height="9" rx="1"/>
        <rect x="2" y="16" width="7" height="5" rx="1"/>
      </svg>
    ),
  },
  {
    id: "users",
    label: "Usuarios",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
        <circle cx="9" cy="7" r="4"/>
        <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
        <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
      </svg>
    ),
  },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const [view, setView] = useState("chat");
  const [activeProject, setActiveProject] = useState(null);
  const chatErrorRef = useRef(null);

  return (
    <div className="admin-layout">
      <nav className="sidebar">
        <span className="sidebar-logo">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5"/>
          </svg>
        </span>
        <div className="sidebar-nav">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              className={`sidebar-btn ${view === v.id ? "active" : ""}`}
              onClick={() => setView(v.id)}
              title={v.label}
            >
              <span className="sidebar-icon">{v.icon}</span>
              <span className="sidebar-label">{v.label}</span>
            </button>
          ))}
        </div>
        <div className="sidebar-footer">
          <span className="sidebar-user">{user.username}</span>
          <button className="sidebar-logout" onClick={logout} title="Cerrar sesión">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
          </button>
        </div>
      </nav>

      <div className="admin-content">
        {/* Chat siempre montado, solo se oculta con CSS */}
        <div className={`admin-chat-view ${view === "chat" ? "visible" : "hidden"}`}>
          <FolderPanel onSelectProject={setActiveProject} activeProject={activeProject} />
          <ChatErrorContext.Provider value={chatErrorRef}>
            <Chat />
          </ChatErrorContext.Provider>
          <PreviewPanel project={activeProject} onError={(err) => chatErrorRef.current?.(err, activeProject)} />
        </div>
        {view === "dash"  && <Dashboard />}
        {view === "users" && <UserManager />}
      </div>
    </div>
  );
}
