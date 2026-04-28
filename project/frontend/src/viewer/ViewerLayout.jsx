import React, { useState, useRef } from "react";
import { useAuth } from "../auth/AuthContext.jsx";
import FolderPanel from "../components/FolderPanel.jsx";
import Chat, { ChatErrorContext } from "../components/Chat.jsx";
import PreviewPanel from "../components/PreviewPanel.jsx";
import "./ViewerLayout.css";

export default function ViewerLayout() {
  const { user, logout } = useAuth();
  const [activeProject, setActiveProject] = useState(null);
  const chatErrorRef = useRef(null);

  return (
    <div className="viewer-layout">
      <div className="viewer-topbar">
        <span className="viewer-logo">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5"/>
          </svg>
          ORQUESTADOR
        </span>
        <div className="viewer-user">
          <span>{user.username}</span>
          <button onClick={logout} title="Cerrar sesión">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
          </button>
        </div>
      </div>
      <div className="viewer-content">
        <FolderPanel onSelectProject={setActiveProject} activeProject={activeProject} />
        <ChatErrorContext.Provider value={chatErrorRef}>
          <Chat />
        </ChatErrorContext.Provider>
        <PreviewPanel project={activeProject} onError={(err) => chatErrorRef.current?.(err, activeProject)} />
      </div>
    </div>
  );
}
