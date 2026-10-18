import React, { useState } from "react";

interface NodeData {
  id: string;
  label: string;
  x: number;
  y: number;
  color: string;
  summary: string;
  related: { name: string; color: string }[];
  sources: { title: string; url: string; date: string }[];
}

const graphNodes: NodeData[] = [
  {
    id: "ai-agents",
    label: "AI Agents",
    x: 250,
    y: 200,
    color: "#3b82f6",
    summary: "Autonomous systems that can perceive, reason, use tools, and take actions to achieve goals.",
    related: [
      { name: "Large Language Models", color: "#8b5cf6" },
      { name: "Memory Systems", color: "#06b6d4" },
      { name: "Tool Use", color: "#38bdf8" },
      { name: "Planning & Reasoning", color: "#a855f7" },
      { name: "Multi-Agent Systems", color: "#0ea5e9" },
      { name: "Applications", color: "#f59e0b" },
      { name: "Limitations", color: "#ef4444" },
    ],
    sources: [
      { title: "A Survey of LLM-based Agents", url: "arxiv.org", date: "2024-04-09" },
      { title: "OpenAI Agent Capabilities", url: "openai.com", date: "2024-05-13" },
      { title: "AI Agent (Wikipedia)", url: "en.wikipedia.org", date: "2024-04-15" },
    ],
  },
  {
    id: "llm",
    label: "Large Language Models",
    x: 250,
    y: 55,
    color: "#8b5cf6",
    summary: "Foundation models pre-trained on vast textual data acting as the core reasoning engine for agents.",
    related: [
      { name: "AI Agents", color: "#3b82f6" },
      { name: "Planning & Reasoning", color: "#a855f7" },
    ],
    sources: [
      { title: "Attention Is All You Need", url: "arxiv.org", date: "2017-06-12" },
      { title: "GPT-4 Technical Report", url: "arxiv.org", date: "2023-03-27" },
    ],
  },
  {
    id: "memory",
    label: "Memory Systems",
    x: 90,
    y: 120,
    color: "#06b6d4",
    summary: "Short-term context windows and long-term vector/episodic memory architectures for state retention.",
    related: [
      { name: "AI Agents", color: "#3b82f6" },
      { name: "Tool Use", color: "#38bdf8" },
    ],
    sources: [
      { title: "Generative Agents: Interactive Simulacra", url: "arxiv.org", date: "2023-04-07" },
    ],
  },
  {
    id: "multi-agent",
    label: "Multi-Agent Systems",
    x: 80,
    y: 280,
    color: "#0ea5e9",
    summary: "Coordination frameworks where multiple specialized agents collaborate, debate, or divide tasks.",
    related: [
      { name: "AI Agents", color: "#3b82f6" },
      { name: "Applications", color: "#f59e0b" },
    ],
    sources: [
      { title: "AutoGen: Enabling Next-Gen LLM Applications", url: "arxiv.org", date: "2023-08-16" },
    ],
  },
  {
    id: "tools",
    label: "Tool Use",
    x: 410,
    y: 120,
    color: "#38bdf8",
    summary: "Mechanisms enabling agents to invoke external APIs, execute code, and query databases dynamically.",
    related: [
      { name: "AI Agents", color: "#3b82f6" },
      { name: "Planning & Reasoning", color: "#a855f7" },
    ],
    sources: [
      { title: "Toolformer: Language Models Can Teach Themselves", url: "arxiv.org", date: "2023-02-09" },
    ],
  },
  {
    id: "planning",
    label: "Planning & Reasoning",
    x: 420,
    y: 275,
    color: "#a855f7",
    summary: "Decomposition of complex objectives into subtasks using Chain-of-Thought, Tree-of-Thought, and ReAct.",
    related: [
      { name: "AI Agents", color: "#3b82f6" },
      { name: "Limitations", color: "#ef4444" },
    ],
    sources: [
      { title: "ReAct: Synergizing Reasoning and Acting", url: "arxiv.org", date: "2022-10-06" },
    ],
  },
  {
    id: "applications",
    label: "Applications",
    x: 160,
    y: 350,
    color: "#f59e0b",
    summary: "Real-world deployments across autonomous software engineering, scientific synthesis, and customer operations.",
    related: [
      { name: "AI Agents", color: "#3b82f6" },
      { name: "Multi-Agent Systems", color: "#0ea5e9" },
    ],
    sources: [
      { title: "SWE-bench: Resolving Real-World GitHub Issues", url: "arxiv.org", date: "2023-10-10" },
    ],
  },
  {
    id: "limitations",
    label: "Limitations",
    x: 340,
    y: 350,
    color: "#ef4444",
    summary: "Vulnerabilities to hallucination cascades, infinite loops, high token consumption, and safety misalignment.",
    related: [
      { name: "AI Agents", color: "#3b82f6" },
      { name: "Planning & Reasoning", color: "#a855f7" },
    ],
    sources: [
      { title: "Safety Challenges in Autonomous Agents", url: "arxiv.org", date: "2024-01-18" },
    ],
  },
];

export const KnowledgeExplorerPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>("graph");
  const [selectedNode, setSelectedNode] = useState<NodeData>(graphNodes[0]);

  const centerNode = graphNodes[0];
  const satelliteNodes = graphNodes.slice(1);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {/* Top Tab Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div className="pill-tab-group">
          {["Concept Graph", "Concept List", "Source Documents", "Version History"].map((tab) => {
            const tabKey = tab.toLowerCase().split(" ")[0];
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tabKey)}
                className={`pill-tab ${activeTab === tabKey ? "active" : ""}`}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Explorer */}
      <div style={explorerSplitGrid}>
        {/* Left: Interactive Graph Visualization */}
        <div style={graphContainerStyle}>
          <div style={graphHeaderOverlay}>
            <span style={{ fontSize: "0.75rem", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              OKF Concept Network • 8 Linked Concepts
            </span>
          </div>

          <svg width="100%" height="420" viewBox="0 0 500 400" style={{ overflow: "visible" }}>
            <defs>
              <radialGradient id="centerGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0.2" />
              </radialGradient>
            </defs>

            {/* Connecting lines from center to satellites */}
            {satelliteNodes.map((node) => (
              <line
                key={`line-${node.id}`}
                x1={centerNode.x}
                y1={centerNode.y}
                x2={node.x}
                y2={node.y}
                stroke={node.color}
                strokeWidth={selectedNode.id === node.id ? "2.5" : "1.2"}
                strokeOpacity={selectedNode.id === node.id ? 0.9 : 0.35}
                strokeDasharray={selectedNode.id === node.id ? "none" : "3,3"}
              />
            ))}

            {/* Satellite Nodes */}
            {satelliteNodes.map((node) => {
              const isSelected = selectedNode.id === node.id;
              return (
                <g
                  key={node.id}
                  onClick={() => setSelectedNode(node)}
                  style={{ cursor: "pointer" }}
                >
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={isSelected ? 26 : 20}
                    fill="#0f172a"
                    stroke={node.color}
                    strokeWidth={isSelected ? 3 : 1.5}
                    style={{ transition: "all 0.2s ease" }}
                  />
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={isSelected ? 10 : 7}
                    fill={node.color}
                    fillOpacity={0.8}
                  />
                  <text
                    x={node.x}
                    y={node.y > centerNode.y ? node.y + 34 : node.y - 28}
                    textAnchor="middle"
                    fill={isSelected ? "#ffffff" : "#94a3b8"}
                    fontSize={isSelected ? "11px" : "10px"}
                    fontWeight={isSelected ? 700 : 500}
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}

            {/* Central Main Node (AI Agents) */}
            <g
              onClick={() => setSelectedNode(centerNode)}
              style={{ cursor: "pointer" }}
            >
              {/* Outer pulsing ring */}
              <circle
                cx={centerNode.x}
                cy={centerNode.y}
                r="46"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.5"
                strokeOpacity="0.4"
              />
              <circle
                cx={centerNode.x}
                cy={centerNode.y}
                r="38"
                fill="url(#centerGlow)"
                stroke="#3b82f6"
                strokeWidth="2.5"
              />
              <text
                x={centerNode.x}
                y={centerNode.y + 4}
                textAnchor="middle"
                fill="#ffffff"
                fontSize="12px"
                fontWeight={700}
              >
                {centerNode.label}
              </text>
            </g>
          </svg>
        </div>

        {/* Right: Concept Detail Panel */}
        <div style={detailPanelStyle}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
            <h3 style={{ fontSize: "1.2rem", fontWeight: 700, color: "#ffffff" }}>
              {selectedNode.label}
            </h3>
            <span style={conceptBadgeStyle}>Concept</span>
          </div>

          <p style={conceptSummaryStyle}>
            {selectedNode.summary}
          </p>

          {/* Related Concepts */}
          <div style={{ marginTop: "18px", borderTop: "1px solid #1e293b", paddingTop: "14px" }}>
            <div style={sectionTitleStyle}>
              Related Concepts ({selectedNode.related.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {selectedNode.related.map((rel, idx) => (
                <div key={idx} style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: rel.color }}></span>
                  <span style={{ fontSize: "0.82rem", color: "#cbd5e1" }}>{rel.name}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Evidence Sources */}
          <div style={{ marginTop: "18px", borderTop: "1px solid #1e293b", paddingTop: "14px" }}>
            <div style={sectionTitleStyle}>
              Evidence Sources ({selectedNode.sources.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {selectedNode.sources.map((src, idx) => (
                <div key={idx} style={evidenceItemStyle}>
                  <div style={evidenceIconBox}>📄</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={evidenceTitleStyle}>{src.title}</div>
                    <div style={evidenceMetaStyle}>{src.url} • {src.date}</div>
                  </div>
                </div>
              ))}
            </div>

            <button style={viewAllSourcesStyle}>
              <span>View all sources</span>
              <span>→</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* Styles */
const explorerSplitGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1.5fr 1fr",
  gap: "20px",
};

const graphContainerStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "24px",
  position: "relative",
  minHeight: "440px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const graphHeaderOverlay: React.CSSProperties = {
  position: "absolute",
  top: "16px",
  left: "20px",
};

const detailPanelStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "22px",
  display: "flex",
  flexDirection: "column",
};

const conceptBadgeStyle: React.CSSProperties = {
  background: "rgba(56, 189, 248, 0.15)",
  color: "#38bdf8",
  border: "1px solid rgba(56, 189, 248, 0.35)",
  borderRadius: "6px",
  padding: "2px 8px",
  fontSize: "0.72rem",
  fontWeight: 600,
};

const conceptSummaryStyle: React.CSSProperties = {
  fontSize: "0.84rem",
  color: "#94a3b8",
  lineHeight: 1.55,
};

const sectionTitleStyle: React.CSSProperties = {
  fontSize: "0.78rem",
  fontWeight: 700,
  color: "#f8fafc",
  marginBottom: "10px",
};

const evidenceItemStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "8px 10px",
};

const evidenceIconBox: React.CSSProperties = {
  width: "24px",
  height: "24px",
  borderRadius: "4px",
  background: "#1e293b",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "0.8rem",
};

const evidenceTitleStyle: React.CSSProperties = {
  fontSize: "0.78rem",
  fontWeight: 500,
  color: "#f8fafc",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const evidenceMetaStyle: React.CSSProperties = {
  fontSize: "0.68rem",
  color: "#64748b",
};

const viewAllSourcesStyle: React.CSSProperties = {
  marginTop: "16px",
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  color: "#38bdf8",
  fontSize: "0.8rem",
  fontWeight: 600,
  cursor: "pointer",
};

export default KnowledgeExplorerPage;
