import React, { useState } from "react";
import "./ProductDesignerPipeline.css";

const PIPELINE_STAGES = [
  {
    id: "brief",
    type: "single",
    label: "Product Brief",
    icon: "📄",
    color: "#a78bfa",
    description: "Input specification for the design process",
  },
  {
    id: "planner",
    type: "single",
    label: "Planner Agent",
    icon: "🧠",
    color: "#7c3aed",
    description: "Decomposes the brief into parallel research tracks",
  },
  {
    id: "parallel",
    type: "parallel",
    label: "Parallel Research",
    nodes: [
      { id: "research",  label: "Research",  icon: "🔍", color: "#0ea5e9" },
      { id: "strategy",  label: "Strategy",  icon: "🎯", color: "#06b6d4" },
      { id: "content",   label: "Content",   icon: "✍️", color: "#10b981" },
      { id: "technical", label: "Technical", icon: "⚙️", color: "#f59e0b" },
    ],
  },
  {
    id: "ux",
    type: "single",
    label: "UX Architect Agent",
    icon: "🏗️",
    color: "#7c3aed",
    description: "Synthesizes research outputs into UX architecture",
  },
  {
    id: "parallel2",
    type: "parallel",
    label: "Design Parallel",
    nodes: [
      { id: "design-system",   label: "Design System Agent",   icon: "🎨", color: "#ec4899" },
      { id: "accessibility",   label: "Accessibility Agent",   icon: "♿", color: "#8b5cf6" },
    ],
  },
  {
    id: "penpot",
    type: "single",
    label: "Penpot Generation",
    icon: "🖌️",
    color: "#f97316",
    description: "Generates design assets and wireframes",
  },
  {
    id: "critique",
    type: "single",
    label: "Critique Agent",
    icon: "🔎",
    color: "#ef4444",
    description: "Reviews design quality and consistency",
  },
  {
    id: "decision",
    type: "decision",
    label: "Review Gate",
    nodes: [
      { id: "iterate",       label: "Iterate",        icon: "🔄", color: "#eab308", loop: true },
      { id: "approve",       label: "Approve Design", icon: "✅", color: "#22c55e" },
    ],
  },
  {
    id: "react-agent",
    type: "single",
    label: "React Code Agent",
    icon: "⚛️",
    color: "#61dafb",
    description: "Generates production-ready React components",
  },
  {
    id: "prototype",
    type: "single",
    label: "Interactive Prototype",
    icon: "🚀",
    color: "#22c55e",
    description: "Final deliverable — live prototype",
  },
];

export default function ProductDesignerPipeline({ isRunning, activeStageId }) {
  const [hoveredNode, setHoveredNode] = useState(null);

  return (
    <div className="pdp-container">
      <div className="pdp-pipeline">
        {PIPELINE_STAGES.map((stage, stageIdx) => (
          <React.Fragment key={stage.id}>
            {/* Stage row */}
            <div className={`pdp-row pdp-row-${stage.type}`}>
              {stage.type === "single" && (
                <PipelineNode
                  node={{ id: stage.id, label: stage.label, icon: stage.icon, color: stage.color, description: stage.description }}
                  isActive={activeStageId === stage.id && isRunning}
                  hoveredNode={hoveredNode}
                  setHoveredNode={setHoveredNode}
                  size={stage.id === "brief" || stage.id === "prototype" ? "lg" : "md"}
                />
              )}

              {stage.type === "parallel" && (
                <div className="pdp-parallel-group">
                  {stage.nodes.map((node) => (
                    <PipelineNode
                      key={node.id}
                      node={node}
                      isActive={activeStageId === node.id && isRunning}
                      hoveredNode={hoveredNode}
                      setHoveredNode={setHoveredNode}
                      size="sm"
                    />
                  ))}
                </div>
              )}

              {stage.type === "decision" && (
                <div className="pdp-decision-group">
                  {stage.nodes.map((node) => (
                    <PipelineNode
                      key={node.id}
                      node={node}
                      isActive={activeStageId === node.id && isRunning}
                      hoveredNode={hoveredNode}
                      setHoveredNode={setHoveredNode}
                      size="sm"
                      isDecision
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Connector arrow (skip after last stage) */}
            {stageIdx < PIPELINE_STAGES.length - 1 && (
              <div className="pdp-connector">
                <div className="pdp-connector-line" />
                <div className="pdp-connector-arrow">▼</div>
              </div>
            )}
          </React.Fragment>
        ))}

        {/* Loop back arrow from Iterate → Penpot Generation (visual) */}
        <div className="pdp-loop-label">
          <span className="pdp-loop-badge">↺ Iterate loops back to Penpot Generation</span>
        </div>
      </div>

      {/* Tooltip */}
      {hoveredNode && (
        <div className="pdp-tooltip">
          <span className="pdp-tooltip-icon">{hoveredNode.icon}</span>
          <div>
            <div className="pdp-tooltip-title">{hoveredNode.label}</div>
            {hoveredNode.description && (
              <div className="pdp-tooltip-desc">{hoveredNode.description}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PipelineNode({ node, isActive, hoveredNode, setHoveredNode, size = "md", isDecision }) {
  const isHovered = hoveredNode?.id === node.id;
  return (
    <div
      className={`pdp-node pdp-node-${size} ${isActive ? "pdp-node-active" : ""} ${isHovered ? "pdp-node-hovered" : ""} ${isDecision ? "pdp-node-decision" : ""}`}
      style={{
        "--node-color": node.color,
        borderColor: isActive || isHovered ? node.color : undefined,
        boxShadow: isActive ? `0 0 14px ${node.color}55` : undefined,
      }}
      onMouseEnter={() => setHoveredNode(node)}
      onMouseLeave={() => setHoveredNode(null)}
    >
      <span className="pdp-node-icon">{node.icon}</span>
      <span className="pdp-node-label">{node.label}</span>
      {isActive && <span className="pdp-node-pulse" />}
      {node.loop && <span className="pdp-node-loop-tag">↺</span>}
    </div>
  );
}
