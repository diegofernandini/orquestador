import React from "react";
import Markdown from "react-markdown";
import "./Blackboard.css";

export default function Blackboard({ content }) {
  return (
    <section className="blackboard">
      <div className="panel-header">
        <span className="panel-title">📋 Current_Task.md</span>
        <span className="panel-hint">Blackboard — actualización automática</span>
      </div>
      <div className="blackboard-content">
        {content ? (
          <Markdown
            components={{
              li: ({ children, ...props }) => {
                const text = String(children);
                const done = text.startsWith("[x]") || text.startsWith("[X]");
                const pending = text.startsWith("[ ]");
                return (
                  <li className={`task-item ${done ? "done" : pending ? "pending" : ""}`} {...props}>
                    {children}
                  </li>
                );
              },
            }}
          >
            {content}
          </Markdown>
        ) : (
          <p className="empty">Sin tareas en el blackboard.</p>
        )}
      </div>
    </section>
  );
}
