import React, { useState, useEffect } from "react";
import { fetchLatestGraph } from "../api/research";
import type { ConceptGraphResponse } from "../api/research";

interface DisplayNode {
  id: string;
  label: string;
  x: number;
  y: number;
  color: string;
  type: string;
  confidence: number;
  summary: string;
  tags: string[];
  citationsCount: number;
}

const TYPE_COLORS: Record<string, string> = {
  architecture: "#10b981",
  mechanism: "#38bdf8",
  theory: "#a855f7",
  entity: "#3b82f6",
  limitation: "#ef4444",
};

export const KnowledgeExplorerPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>("graph");
  const [graphData, setGraphData] = useState<ConceptGraphResponse | null>(null);
  const [displayNodes, setDisplayNodes] = useState<DisplayNode[]>([]);
  const [selectedNode, setSelectedNode] = useState<DisplayNode | null>(null);

  useEffect(() => {
    async function loadGraph() {
      try {
        const data = await fetchLatestGraph();
        setGraphData(data);

        if (data.nodes && data.nodes.length > 0) {
          const width = 500;
          const height = 400;
          const centerX = width / 2;
          const centerY = height / 2;
          const radiusX = 180;
          const radiusY = 135;

          const nodes: DisplayNode[] = [];
          // First node in center if > 1 node
          const center = data.nodes[0];
          nodes.push({
            id: center.id,
            label: center.label,
            x: centerX,
            y: centerY,
            color: TYPE_COLORS[center.type.toLowerCase()] || "#3b82f6",
            type: center.type,
            confidence: center.confidence,
            summary: center.description,
            tags: center.tags || [],
            citationsCount: center.citations_count || 1,
          });

          // Satellites
          const satellites = data.nodes.slice(1);
          satellites.forEach((node, idx) => {
            const angle = (2 * Math.PI * idx) / satellites.length - Math.PI / 2;
            const x = Math.round(centerX + radiusX * Math.cos(angle));
            const y = Math.round(centerY + radiusY * Math.sin(angle));
            nodes.push({
              id: node.id,
              label: node.label,
              x,
              y,
              color: TYPE_COLORS[node.type.toLowerCase()] || "#8b5cf6",
              type: node.type,
              confidence: node.confidence,
              summary: node.description,
              tags: node.tags || [],
              citationsCount: node.citations_count || 1,
            });
          });

          setDisplayNodes(nodes);
          setSelectedNode(nodes[0]);
        }
      } catch (err) {
        console.error("Failed to fetch concept graph:", err);
      }
    }
    loadGraph();
  }, []);

  const centerNode = displayNodes[0];
  const satelliteNodes = displayNodes.slice(1);

  // Find related edges for selected node
  const connectedEdges = graphData?.edges.filter(
    (e) => e.source === selectedNode?.id || e.target === selectedNode?.id
  ) || [];

  if (displayNodes.length === 0) {
    return (
      <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <div className="motion-card" style={emptyCardStyle}>
          <div style={{
            width: "48px",
            height: "48px",
            borderRadius: "12px",
            background: "rgba(168, 85, 247, 0.15)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#a855f7",
            margin: "0 auto 16px",
          }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="18" r="3"></circle>
              <circle cx="6" cy="6" r="3"></circle>
              <circle cx="18" cy="6" r="3"></circle>
              <path d="M18 9v1a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9"></path>
              <path d="M12 12v3"></path>
            </svg>
          </div>
          <h3 style={{ fontSize: "1.2rem", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>
            No Knowledge Graph Generated Yet
          </h3>
          <p style={{ fontSize: "0.85rem", color: "#94a3b8", maxWidth: "520px", margin: "0 auto 24px", lineHeight: 1.5 }}>
            No Open Knowledge Format (OKF) concept bundle has been extracted yet. Run a research query on the Research Screen to extract concepts, relational ontology edges, and Git-versioned bundles.
          </p>
          <a href="/" className="motion-pressable" style={actionBtnLinkStyle}>
            <span>Run Research Query</span>
            <span>→</span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {/* Top Tab Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div className="pill-tab-group">
          {["Concept Graph", "Concept List", "Source Documents", "Version History"].map((tab) => {
            const tabKey = tab.toLowerCase().split(" ")[0];
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tabKey)}
                className={`pill-tab ${activeTab === tabKey ? "active" : ""} motion-pressable`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {graphData?.git_commit_sha && (
          <div style={gitBadgeStyle}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="18" r="3"></circle>
              <circle cx="6" cy="6" r="3"></circle>
              <circle cx="18" cy="6" r="3"></circle>
              <path d="M18 9v1a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9"></path>
              <path d="M12 12v3"></path>
            </svg>
            <span>Git Snapshot: {graphData.git_commit_sha.slice(0, 8)}</span>
          </div>
        )}
      </div>

      {/* Main 2-Column Explorer */}
      <div style={explorerSplitGrid}>
        {/* Left: Interactive Graph Visualization */}
        <div className="motion-card" style={graphContainerStyle}>
          <div style={graphHeaderOverlay}>
            <span style={{ fontSize: "0.75rem", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              OKF Concept Network • {displayNodes.length} Linked Concepts • {graphData?.edges.length || 0} Relations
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
            {centerNode &&
              satelliteNodes.map((node) => (
                <line
                  key={`line-${node.id}`}
                  x1={centerNode.x}
                  y1={centerNode.y}
                  x2={node.x}
                  y2={node.y}
                  stroke={node.color}
                  strokeWidth={selectedNode?.id === node.id ? "2.5" : "1.2"}
                  strokeOpacity={selectedNode?.id === node.id ? 0.9 : 0.35}
                  strokeDasharray={selectedNode?.id === node.id ? "none" : "3,3"}
                />
              ))}

            {/* Satellite Nodes */}
            {satelliteNodes.map((node) => {
              const isSelected = selectedNode?.id === node.id;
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
                    y={node.y > 200 ? node.y + 34 : node.y - 28}
                    textAnchor="middle"
                    fill={isSelected ? "#ffffff" : "#94a3b8"}
                    fontSize={isSelected ? "11px" : "10px"}
                    fontWeight={isSelected ? 700 : 500}
                  >
                    {node.label.length > 20 ? `${node.label.slice(0, 18)}...` : node.label}
                  </text>
                </g>
              );
            })}

            {/* Central Main Node */}
            {centerNode && (
              <g
                onClick={() => setSelectedNode(centerNode)}
                style={{ cursor: "pointer" }}
              >
                <circle
                  cx={centerNode.x}
                  cy={centerNode.y}
                  r={selectedNode?.id === centerNode.id ? 42 : 36}
                  fill="url(#centerGlow)"
                  opacity={0.3}
                />
                <circle
                  cx={centerNode.x}
                  cy={centerNode.y}
                  r={selectedNode?.id === centerNode.id ? 30 : 26}
                  fill="#1e3a8a"
                  stroke="#3b82f6"
                  strokeWidth={selectedNode?.id === centerNode.id ? 3.5 : 2}
                  style={{ transition: "all 0.2s ease" }}
                />
                <circle
                  cx={centerNode.x}
                  cy={centerNode.y}
                  r={12}
                  fill="#60a5fa"
                />
                <text
                  x={centerNode.x}
                  y={centerNode.y + 48}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="12px"
                  fontWeight={700}
                >
                  {centerNode.label.length > 24 ? `${centerNode.label.slice(0, 22)}...` : centerNode.label}
                </text>
              </g>
            )}
          </svg>
        </div>

        {/* Right: Inspection Detail Drawer */}
        <div className="motion-card" style={detailDrawerStyle}>
          {selectedNode ? (
            <>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "10px" }}>
                <div>
                  <span style={{ ...typeBadgeStyle, color: selectedNode.color, borderColor: `${selectedNode.color}40`, background: `${selectedNode.color}15` }}>
                    {selectedNode.type.toUpperCase()}
                  </span>
                  <h3 style={{ fontSize: "1.2rem", fontWeight: 700, color: "#f8fafc", marginTop: "8px" }}>
                    {selectedNode.label}
                  </h3>
                  <div style={{ fontSize: "0.74rem", color: "#64748b", fontFamily: "monospace" }}>
                    ID: {selectedNode.id}
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#10b981" }}>
                    {(selectedNode.confidence * 100).toFixed(0)}%
                  </div>
                  <div style={{ fontSize: "0.68rem", color: "#64748b" }}>Confidence</div>
                </div>
              </div>

              <div style={{ borderTop: "1px solid #1e293b", paddingTop: "14px" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "#94a3b8", textTransform: "uppercase", marginBottom: "6px" }}>
                  Conceptual Definition
                </div>
                <p style={{ fontSize: "0.85rem", color: "#cbd5e1", lineHeight: 1.6 }}>
                  {selectedNode.summary}
                </p>
              </div>

              {/* Related Concepts / Edges */}
              <div style={{ borderTop: "1px solid #1e293b", paddingTop: "14px" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "#94a3b8", textTransform: "uppercase", marginBottom: "10px" }}>
                  Graph Relationships ({connectedEdges.length})
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {connectedEdges.length > 0 ? (
                    connectedEdges.map((e, idx) => (
                      <div key={idx} style={relationRowStyle}>
                        <span style={relationBadgeStyle}>{e.label}</span>
                        <span style={{ fontSize: "0.8rem", color: "#f8fafc", fontWeight: 500 }}>
                          {e.source === selectedNode.id ? e.target : e.source}
                        </span>
                      </div>
                    ))
                  ) : (
                    <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Root ontology node</span>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div style={{ color: "#64748b", textAlign: "center", marginTop: "60px" }}>
              Select a node to inspect its ontology properties
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* Styles */
const explorerSplitGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1.8fr 1fr",
  gap: "20px",
};

const graphContainerStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "24px",
  position: "relative",
  minHeight: "460px",
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
  alignItems: "center",
};

const graphHeaderOverlay: React.CSSProperties = {
  position: "absolute",
  top: "16px",
  left: "20px",
  background: "#080c14",
  padding: "4px 12px",
  borderRadius: "6px",
  border: "1px solid #1e293b",
};

const detailDrawerStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "24px",
  display: "flex",
  flexDirection: "column",
  gap: "18px",
};

const gitBadgeStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  background: "rgba(168, 85, 247, 0.12)",
  border: "1px solid rgba(168, 85, 247, 0.3)",
  color: "#c084fc",
  padding: "6px 12px",
  borderRadius: "8px",
  fontSize: "0.76rem",
  fontWeight: 600,
};

const typeBadgeStyle: React.CSSProperties = {
  padding: "2px 8px",
  borderRadius: "4px",
  fontSize: "0.68rem",
  fontWeight: 700,
  border: "1px solid transparent",
  display: "inline-block",
};

const relationRowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  padding: "6px 10px",
};

const relationBadgeStyle: React.CSSProperties = {
  background: "rgba(56, 189, 248, 0.12)",
  color: "#38bdf8",
  fontSize: "0.68rem",
  fontWeight: 600,
  padding: "2px 6px",
  borderRadius: "4px",
  textTransform: "uppercase",
};

const emptyCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "16px",
  padding: "48px 24px",
  textAlign: "center",
};

const actionBtnLinkStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "8px",
  background: "linear-gradient(135deg, #a855f7 0%, #9333ea 100%)",
  border: "none",
  borderRadius: "8px",
  padding: "10px 20px",
  color: "#ffffff",
  fontSize: "0.86rem",
  fontWeight: 600,
  textDecoration: "none",
  cursor: "pointer",
};

export default KnowledgeExplorerPage;
