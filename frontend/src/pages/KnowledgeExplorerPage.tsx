import React, { useState, useEffect, useCallback, useRef } from "react";
import { fetchKnowledgeGraph, fetchConcepts } from "../api/knowledge";
import type { KnowledgeGraphData, ConceptNode, ConceptItem } from "../api/knowledge";
import { useAuthStore } from "../store/useAuthStore";

const TYPE_COLORS: Record<string, string> = {
  architecture: "#38bdf8",
  mechanism: "#10b981",
  method: "#22d3ee",
  theory: "#60a5fa",
  limitation: "#f43f5e",
  entity: "#a855f7",
  dataset: "#f59e0b",
  metric: "#ec4899",
  finding: "#34d399",
  benchmark: "#fb923c",
};

const FALLBACK_PALETTE = ["#38bdf8", "#10b981", "#a855f7", "#22d3ee", "#f59e0b", "#60a5fa", "#34d399"];

function getTypeColor(type: string | undefined): string {
  const key = (type || "").toLowerCase();
  if (TYPE_COLORS[key]) return TYPE_COLORS[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];
}

function formatTypeLabel(type: string): string {
  return type
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export const KnowledgeExplorerPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuthLoading = useAuthStore((s) => s.isLoading);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const currentUserId = user?.id ?? null;
  const loadGenRef = useRef(0);

  const [activeTab, setActiveTab] = useState<"graph" | "concepts">("graph");
  const [graphData, setGraphData] = useState<KnowledgeGraphData | null>(null);
  const [selectedNode, setSelectedNode] = useState<ConceptNode | null>(null);
  const [searchFilter, setSearchFilter] = useState("");
  const [selectedTypeFilter, setSelectedTypeFilter] = useState("all");
  const [concepts, setConcepts] = useState<ConceptItem[]>([]);
  const [conceptSearch, setConceptSearch] = useState("");
  const [loading, setLoading] = useState<boolean>(true);

  const loadAll = useCallback(async () => {
    const reqGen = ++loadGenRef.current;
    if (!isAuthenticated || !currentUserId) {
      setGraphData(null);
      setSelectedNode(null);
      setConcepts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [gData, cData] = await Promise.all([fetchKnowledgeGraph(), fetchConcepts()]);
      if (reqGen !== loadGenRef.current) return;
      setGraphData(gData);
      setSelectedNode(gData.nodes && gData.nodes.length > 0 ? gData.nodes[0] : null);
      setConcepts(cData);
    } catch (err) {
      if (reqGen !== loadGenRef.current) return;
      console.error("Failed to load knowledge explorer data:", err);
      setGraphData(null);
      setSelectedNode(null);
      setConcepts([]);
    } finally {
      if (reqGen === loadGenRef.current) {
        setLoading(false);
      }
    }
  }, [isAuthenticated, currentUserId]);

  useEffect(() => {
    if (!isAuthLoading) {
      loadAll();
    }
    return () => {
      loadGenRef.current += 1;
    };
  }, [isAuthLoading, loadAll]);

  const titleByIdentifier: Record<string, string> = {};
  (graphData?.nodes || []).forEach((n) => {
    titleByIdentifier[n.identifier] = n.label;
  });

  const availableTypes = Array.from(
    new Set(
      (graphData?.nodes || [])
        .map((n) => (n.type || "").trim().toLowerCase())
        .filter(Boolean)
    )
  ).sort();

  const filteredNodes = (graphData?.nodes || []).filter((n) => {
    const matchesSearch =
      n.label.toLowerCase().includes(searchFilter.toLowerCase()) ||
      n.description.toLowerCase().includes(searchFilter.toLowerCase());
    const matchesType =
      selectedTypeFilter === "all" || n.type.toLowerCase() === selectedTypeFilter.toLowerCase();
    return matchesSearch && matchesType;
  });

  const width = 760;
  const height = 500;
  const centerX = width / 2;
  const centerY = height / 2;

  const nodePositions: Record<string, { x: number; y: number }> = {};
  if (filteredNodes.length === 1) {
    nodePositions[filteredNodes[0].identifier] = { x: centerX, y: centerY };
  } else if (filteredNodes.length > 1) {
    const radiusX = Math.min(265, width / 2 - 95);
    const radiusY = Math.min(175, height / 2 - 75);
    filteredNodes.forEach((node, idx) => {
      if (idx === 0) {
        nodePositions[node.identifier] = { x: centerX, y: centerY };
      } else {
        const angle = (2 * Math.PI * (idx - 1)) / (filteredNodes.length - 1) - Math.PI / 2;
        nodePositions[node.identifier] = {
          x: Math.round(centerX + radiusX * Math.cos(angle)),
          y: Math.round(centerY + radiusY * Math.sin(angle)),
        };
      }
    });
  }

  const visibleEdges = (graphData?.edges || []).filter(
    (e) => nodePositions[e.source] && nodePositions[e.target]
  );

  // Group parallel/bidirectional edges so they bow cleanly to opposite sides
  const pairGroups: Record<string, typeof visibleEdges> = {};
  visibleEdges.forEach((edge) => {
    const key = [edge.source, edge.target].sort().join("::");
    if (!pairGroups[key]) pairGroups[key] = [];
    pairGroups[key].push(edge);
  });
  const edgeCurveMeta: Record<string, { index: number; total: number; pairFirst: string }> = {};
  Object.values(pairGroups).forEach((group) => {
    const [pairFirst] = [group[0].source, group[0].target].sort();
    group.forEach((edge, idx) => {
      edgeCurveMeta[edge.id] = { index: idx, total: group.length, pairFirst };
    });
  });

  const selectedNodeEdges = selectedNode
    ? (graphData?.edges || []).filter(
        (e) => e.source === selectedNode.identifier || e.target === selectedNode.identifier
      )
    : [];

  // Keep inspector in sync if active search/type filters hide the selected node
  useEffect(() => {
    if (filteredNodes.length === 0) {
      if (selectedNode) setSelectedNode(null);
      return;
    }
    if (!selectedNode || !filteredNodes.some((n) => n.identifier === selectedNode.identifier)) {
      setSelectedNode(filteredNodes[0]);
    }
  }, [searchFilter, selectedTypeFilter, filteredNodes.length]);

  const filteredConcepts = concepts.filter(
    (c) =>
      c.title.toLowerCase().includes(conceptSearch.toLowerCase()) ||
      c.description.toLowerCase().includes(conceptSearch.toLowerCase())
  );

  return (
    <div style={containerStyle}>
      {/* Compact View Switcher Bar */}
      <div style={headerStyle}>
        <div style={tabGroupStyle}>
          <button
            onClick={() => setActiveTab("graph")}
            style={{
              ...tabBtnStyle,
              background: activeTab === "graph" ? "rgba(56, 189, 248, 0.15)" : "transparent",
              color: activeTab === "graph" ? "#38bdf8" : "#94a3b8",
              borderColor: activeTab === "graph" ? "rgba(56, 189, 248, 0.4)" : "transparent",
            }}
          >
            Knowledge Graph ({graphData?.total_concepts || 0})
          </button>
          <button
            onClick={() => setActiveTab("concepts")}
            style={{
              ...tabBtnStyle,
              background: activeTab === "concepts" ? "rgba(168, 85, 247, 0.15)" : "transparent",
              color: activeTab === "concepts" ? "#a855f7" : "#94a3b8",
              borderColor: activeTab === "concepts" ? "rgba(168, 85, 247, 0.4)" : "transparent",
            }}
          >
            Concepts ({concepts.length})
          </button>
        </div>
      </div>

      {!isAuthLoading && !isAuthenticated ? (
        <div style={{ margin: "60px auto", maxWidth: "460px", ...emptyCardStyle }}>
          <h3 style={{ color: "#f8fafc", margin: "0 0 8px" }}>Sign In to Explore Your Concepts</h3>
          <p style={{ fontSize: "0.84rem", color: "#94a3b8", lineHeight: 1.5, margin: "0 0 20px" }}>
            Concepts and relationships discovered from your papers are private to your account.
          </p>
          <button
            onClick={() => openAuthModal("login")}
            style={signInBtnStyle}
          >
            Sign In
          </button>
        </div>
      ) : loading || isAuthLoading ? (
        <div style={{ textAlign: "center", padding: "60px", color: "#64748b" }}>
          Loading concepts...
        </div>
      ) : (
        <div style={{ flex: 1, overflowY: "auto", padding: "20px 32px" }}>
          {activeTab === "graph" && (
            <div style={{ display: "flex", gap: "20px", height: "calc(100vh - 180px)" }}>
              <div style={canvasBoxStyle}>
                <div style={graphControlsStyle}>
                  <input
                    id="graph-concept-search"
                    name="graphConceptSearch"
                    type="text"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="Search concepts..."
                    style={searchInputStyle}
                  />
                  <select
                    id="graph-concept-type"
                    name="graphConceptType"
                    value={selectedTypeFilter}
                    onChange={(e) => setSelectedTypeFilter(e.target.value)}
                    style={filterSelectStyle}
                  >
                    <option value="all">All Types</option>
                    {availableTypes.map((t) => (
                      <option key={t} value={t}>
                        {formatTypeLabel(t)}
                      </option>
                    ))}
                  </select>
                </div>

                {filteredNodes.length === 0 ? (
                  <div style={emptyGraphStyle}>
                    No concepts yet. Upload or import papers in My Library to map connections.
                  </div>
                ) : (
                  <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} style={{ display: "block" }}>
                    <defs>
                      <marker id="arrow-default" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
                      </marker>
                      <marker id="arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
                      </marker>
                    </defs>

                    {/* Pass 1: Curved edge paths */}
                    {visibleEdges.map((edge) => {
                      const sourcePos = nodePositions[edge.source];
                      const targetPos = nodePositions[edge.target];
                      const meta = edgeCurveMeta[edge.id] || { index: 0, total: 1, pairFirst: edge.source };

                      const p1 = nodePositions[meta.pairFirst] || sourcePos;
                      const p2 = p1 === sourcePos ? targetPos : sourcePos;
                      const cdx = p2.x - p1.x;
                      const cdy = p2.y - p1.y;
                      const cdist = Math.hypot(cdx, cdy) || 1;
                      const nx = -cdy / cdist;
                      const ny = cdx / cdist;
                      const offset = meta.total > 1 ? (meta.index - (meta.total - 1) / 2) * 84 : 0;

                      const ctrlX = (sourcePos.x + targetPos.x) / 2 + nx * offset;
                      const ctrlY = (sourcePos.y + targetPos.y) / 2 + ny * offset;

                      const sdx = ctrlX - sourcePos.x;
                      const sdy = ctrlY - sourcePos.y;
                      const sdist = Math.hypot(sdx, sdy) || 1;
                      const edx = targetPos.x - ctrlX;
                      const edy = targetPos.y - ctrlY;
                      const edist = Math.hypot(edx, edy) || 1;

                      const srcPad = selectedNode?.identifier === edge.source ? 29 : 24;
                      const tgtPad = selectedNode?.identifier === edge.target ? 31 : 26;

                      const x1 = sourcePos.x + (sdx / sdist) * srcPad;
                      const y1 = sourcePos.y + (sdy / sdist) * srcPad;
                      const x2 = targetPos.x - (edx / edist) * tgtPad;
                      const y2 = targetPos.y - (edy / edist) * tgtPad;

                      const pathD = meta.total > 1 ? `M ${x1} ${y1} Q ${ctrlX} ${ctrlY} ${x2} ${y2}` : `M ${x1} ${y1} L ${x2} ${y2}`;
                      const isSelected = Boolean(
                        selectedNode && (selectedNode.identifier === edge.source || selectedNode.identifier === edge.target)
                      );

                      return (
                        <path
                          key={`path-${edge.id}`}
                          d={pathD}
                          fill="none"
                          stroke={isSelected ? "#38bdf8" : "#475569"}
                          strokeWidth={isSelected ? 2 : 1.3}
                          strokeDasharray={edge.relation_type === "contradicts" ? "5,4" : undefined}
                          markerEnd={isSelected ? "url(#arrow-active)" : "url(#arrow-default)"}
                          opacity={selectedNode ? (isSelected ? 0.95 : 0.25) : 0.72}
                        />
                      );
                    })}

                    {/* Pass 2: Collision-free edge label pills (avoiding other pills, node circles, and node labels) */}
                    {(() => {
                      const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
                      // Reserve space for every visible node circle and its label below the circle
                      filteredNodes.forEach((node) => {
                        const pos = nodePositions[node.identifier];
                        if (!pos) return;
                        const shortLabel = node.label.length > 20 ? node.label.slice(0, 18) + "…" : node.label;
                        const lblW = Math.max(56, shortLabel.length * 6.2 + 8);
                        placed.push({ x: pos.x, y: pos.y, w: 54, h: 54 });
                        placed.push({ x: pos.x, y: pos.y + 36, w: lblW, h: 18 });
                      });
                      const selectedEdges = visibleEdges.filter(
                        (edge) =>
                          selectedNode &&
                          (selectedNode.identifier === edge.source || selectedNode.identifier === edge.target)
                      );
                      return selectedEdges.map((edge) => {
                        const sourcePos = nodePositions[edge.source];
                        const targetPos = nodePositions[edge.target];
                        const meta = edgeCurveMeta[edge.id] || { index: 0, total: 1, pairFirst: edge.source };

                        const p1 = nodePositions[meta.pairFirst] || sourcePos;
                        const p2 = p1 === sourcePos ? targetPos : sourcePos;
                        const cdx = p2.x - p1.x;
                        const cdy = p2.y - p1.y;
                        const cdist = Math.hypot(cdx, cdy) || 1;
                        const nx = -cdy / cdist;
                        const ny = cdx / cdist;
                        const offset = meta.total > 1 ? (meta.index - (meta.total - 1) / 2) * 84 : 0;

                        const ctrlX = (sourcePos.x + targetPos.x) / 2 + nx * offset;
                        const ctrlY = (sourcePos.y + targetPos.y) / 2 + ny * offset;

                        const sdx = ctrlX - sourcePos.x;
                        const sdy = ctrlY - sourcePos.y;
                        const sdist = Math.hypot(sdx, sdy) || 1;
                        const edx = targetPos.x - ctrlX;
                        const edy = targetPos.y - ctrlY;
                        const edist = Math.hypot(edx, edy) || 1;

                        const srcPad = selectedNode?.identifier === edge.source ? 29 : 24;
                        const tgtPad = selectedNode?.identifier === edge.target ? 31 : 26;

                        const x1 = sourcePos.x + (sdx / sdist) * srcPad;
                        const y1 = sourcePos.y + (sdy / sdist) * srcPad;
                        const x2 = targetPos.x - (edx / edist) * tgtPad;
                        const y2 = targetPos.y - (edy / edist) * tgtPad;

                        // Evaluate t in canonical pair direction so reversed edges land on opposite halves!
                        const edgeLabel = (edge.label || edge.relation_type).trim();
                        const pillW = Math.max(48, edgeLabel.length * 5.8 + 12);
                        const pillH = 16;

                        const isForward = edge.source === meta.pairFirst;
                        const rawT = meta.total > 1 ? (meta.index % 2 === 0 ? 0.34 : 0.66) : 0.5;
                        const baseT = isForward ? rawT : 1 - rawT;

                        const evalPoint = (tt: number) => {
                          const clamped = Math.max(0.18, Math.min(0.82, tt));
                          const omt = 1 - clamped;
                          return {
                            x: meta.total > 1 ? omt * omt * x1 + 2 * omt * clamped * ctrlX + clamped * clamped * x2 : x1 + (x2 - x1) * clamped,
                            y: meta.total > 1 ? omt * omt * y1 + 2 * omt * clamped * ctrlY + clamped * clamped * y2 : y1 + (y2 - y1) * clamped,
                          };
                        };

                        const collides = (cx: number, cy: number) =>
                          placed.some(
                            (b) =>
                              Math.abs(cx - b.x) < (pillW + b.w) / 2 + 5 &&
                              Math.abs(cy - b.y) < (pillH + b.h) / 2 + 4
                          );

                        // Candidate slots anchored along the edge itself first, then subtle perpendicular nudges
                        const tOffsets = [0, 0.14, -0.14, 0.24, -0.24];
                        const perpOffsets = [0, 20, -20, 38, -38];
                        const basePt = evalPoint(baseT);
                        let labelX = basePt.x;
                        let labelY = basePt.y;
                        let foundSlot = false;

                        for (const pOff of perpOffsets) {
                          for (const tOff of tOffsets) {
                            const pt = evalPoint(baseT + tOff);
                            const cx = Math.max(pillW / 2 + 6, Math.min(width - pillW / 2 - 6, pt.x + nx * pOff));
                            const cy = Math.max(pillH / 2 + 6, Math.min(height - pillH / 2 - 6, pt.y + ny * pOff));
                            if (!collides(cx, cy)) {
                              labelX = cx;
                              labelY = cy;
                              foundSlot = true;
                              break;
                            }
                          }
                          if (foundSlot) break;
                        }

                        if (!foundSlot) {
                          labelX = Math.max(pillW / 2 + 6, Math.min(width - pillW / 2 - 6, basePt.x));
                          labelY = Math.max(pillH / 2 + 6, Math.min(height - pillH / 2 - 6, basePt.y));
                        }
                        placed.push({ x: labelX, y: labelY, w: pillW, h: pillH });

                        return (
                          <g key={`lbl-${edge.id}`} style={{ pointerEvents: "none", userSelect: "none" }}>
                            <rect
                              x={labelX - pillW / 2}
                              y={labelY - pillH / 2}
                              width={pillW}
                              height={pillH}
                              rx={8}
                              ry={8}
                              fill="#0a0f1d"
                              stroke="rgba(56, 189, 248, 0.55)"
                              strokeWidth={1}
                              opacity={0.98}
                            />
                            <text x={labelX} y={labelY + 3.2} fill="#7dd3fc" fontSize="9" textAnchor="middle" fontWeight="600">
                              {edgeLabel}
                            </text>
                          </g>
                        );
                      });
                    })()}

                    {filteredNodes.map((node) => {
                      const pos = nodePositions[node.identifier];
                      if (!pos) return null;
                      const isSelected = selectedNode?.identifier === node.identifier;
                      const nodeColor = getTypeColor(node.type);
                      const shortLabel = node.label.length > 20 ? node.label.slice(0, 18) + "…" : node.label;

                      return (
                        <g
                          key={node.id}
                          role="button"
                          tabIndex={0}
                          aria-label={node.label}
                          transform={`translate(${pos.x}, ${pos.y})`}
                          onClick={() => setSelectedNode(node)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedNode(node);
                            }
                          }}
                          style={{ cursor: "pointer", outline: "none" }}
                        >
                          <circle
                            r={isSelected ? 26 : 21}
                            fill="#0d1527"
                            stroke={isSelected ? "#ffffff" : nodeColor}
                            strokeWidth={isSelected ? 3 : 2}
                            filter="drop-shadow(0px 2px 8px rgba(0, 0, 0, 0.6))"
                          />
                          <circle r={isSelected ? 18 : 14} fill={nodeColor} opacity={isSelected ? 0.35 : 0.22} />
                          <text
                            textAnchor="middle"
                            dy={isSelected ? 40 : 35}
                            fill={isSelected ? "#f8fafc" : "#cbd5e1"}
                            fontSize="10.5"
                            fontWeight={isSelected ? "700" : "600"}
                            pointerEvents="none"
                            style={{ paintOrder: "stroke", stroke: "#0a0f1d", strokeWidth: 3, userSelect: "none" }}
                          >
                            {shortLabel}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}
              </div>

              <div style={inspectorStyle}>
                {selectedNode ? (
                  <div>
                    <span
                      style={{
                        ...typeBadgeStyle,
                        background: `${getTypeColor(selectedNode.type)}20`,
                        color: getTypeColor(selectedNode.type),
                        borderColor: `${getTypeColor(selectedNode.type)}50`,
                      }}
                    >
                      {selectedNode.type || "Concept"}
                    </span>
                    <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#f8fafc", margin: "10px 0 0" }}>
                      {selectedNode.label}
                    </h3>

                    <div style={sectionBoxStyle}>
                      <div style={sectionHeaderStyle}>Summary</div>
                      <p style={{ fontSize: "0.82rem", color: "#cbd5e1", lineHeight: "1.55", margin: 0 }}>
                        {selectedNode.description}
                      </p>
                    </div>

                    {selectedNode.key_facts && selectedNode.key_facts.length > 0 && (
                      <div style={sectionBoxStyle}>
                        <div style={sectionHeaderStyle}>Key Facts</div>
                        <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "0.78rem", color: "#94a3b8", lineHeight: "1.5" }}>
                          {selectedNode.key_facts.map((f, i) => (
                            <li key={i} style={{ marginBottom: "4px" }}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {selectedNodeEdges.length > 0 && (
                      <div style={sectionBoxStyle}>
                        <div style={{ ...sectionHeaderStyle, color: "#38bdf8" }}>
                          Connected Concepts ({selectedNodeEdges.length})
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                          {selectedNodeEdges.map((edge) => {
                            const isOutgoing = edge.source === selectedNode.identifier;
                            const otherId = isOutgoing ? edge.target : edge.source;
                            const otherTitle = titleByIdentifier[otherId] || otherId.replace(/-/g, " ");
                            const targetNode = (graphData?.nodes || []).find((n) => n.identifier === otherId);
                            return (
                              <button
                                key={edge.id}
                                type="button"
                                onClick={() => targetNode && setSelectedNode(targetNode)}
                                style={{
                                  ...relationItemStyle,
                                  width: "100%",
                                  textAlign: "left",
                                  cursor: targetNode ? "pointer" : "default",
                                }}
                              >
                                <span style={{ color: "#38bdf8", fontWeight: 600 }}>
                                  {isOutgoing ? `→ ${edge.label} →` : `← ${edge.label} ←`}
                                </span>{" "}
                                <span>{otherTitle}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {selectedNode.limitations && selectedNode.limitations.length > 0 && (
                      <div style={sectionBoxStyle}>
                        <div style={{ ...sectionHeaderStyle, color: "#f43f5e" }}>Limitations</div>
                        <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "0.78rem", color: "#fda4af", lineHeight: "1.5" }}>
                          {selectedNode.limitations.map((l, i) => (
                            <li key={i} style={{ marginBottom: "4px" }}>{l}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={emptyDrawerStyle}>
                    Click any concept on the graph to read its summary and connections.
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "concepts" && (
            <div>
              <div style={{ marginBottom: "16px", maxWidth: "400px" }}>
                <input
                  id="concepts-catalog-search"
                  name="conceptsCatalogSearch"
                  type="text"
                  value={conceptSearch}
                  onChange={(e) => setConceptSearch(e.target.value)}
                  placeholder="Search concepts..."
                  style={searchInputStyle}
                />
              </div>

              {filteredConcepts.length === 0 ? (
                <div style={emptyCardStyle}>
                  {concepts.length === 0
                    ? "No concepts yet. Upload or import papers in My Library to map connections."
                    : "No concepts match your search."}
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "16px" }}>
                  {filteredConcepts.map((c) => {
                    const color = getTypeColor(c.type);
                    return (
                      <div key={c.id} style={catalogCardStyle}>
                        <span
                          style={{
                            ...typeBadgeStyle,
                            background: `${color}20`,
                            color,
                            borderColor: `${color}50`,
                            marginBottom: "8px",
                          }}
                        >
                          {c.type}
                        </span>
                        <h4 style={{ fontSize: "0.95rem", fontWeight: 700, color: "#f8fafc", margin: "4px 0 8px" }}>
                          {c.title}
                        </h4>
                        <p style={{ fontSize: "0.8rem", color: "#94a3b8", lineHeight: "1.5", margin: "0 0 12px" }}>
                          {c.description}
                        </p>
                        {c.key_facts && c.key_facts.length > 0 && (
                          <div style={{ fontSize: "0.74rem", color: "#cbd5e1", background: "#080c14", padding: "8px 10px", borderRadius: "6px" }}>
                            <strong>Key Fact:</strong> {c.key_facts[0]}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const containerStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  height: "100%",
  background: "#080c14",
  overflow: "hidden",
};

const headerStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "flex-start",
  alignItems: "center",
  padding: "12px 32px",
  borderBottom: "1px solid #1e293b",
};

const tabGroupStyle: React.CSSProperties = { display: "flex", gap: "8px" };

const tabBtnStyle: React.CSSProperties = {
  border: "1px solid",
  borderRadius: "8px",
  padding: "8px 14px",
  fontSize: "0.8rem",
  fontWeight: 600,
  cursor: "pointer",
  transition: "all 0.15s ease",
};

const canvasBoxStyle: React.CSSProperties = {
  flex: 1,
  background: "#0a0f1d",
  border: "1px solid #1e293b",
  borderRadius: "12px",
  display: "flex",
  flexDirection: "column",
  position: "relative",
  overflow: "hidden",
};

const graphControlsStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  padding: "12px 16px",
  borderBottom: "1px solid #1e293b",
  background: "#0d1527",
};

const searchInputStyle: React.CSSProperties = {
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  color: "#f8fafc",
  fontSize: "0.8rem",
  padding: "6px 12px",
  outline: "none",
  width: "240px",
};

const filterSelectStyle: React.CSSProperties = {
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  color: "#f8fafc",
  fontSize: "0.8rem",
  padding: "6px 10px",
  outline: "none",
  cursor: "pointer",
};

const inspectorStyle: React.CSSProperties = {
  width: "360px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "12px",
  padding: "20px",
  overflowY: "auto",
};

const typeBadgeStyle: React.CSSProperties = {
  display: "inline-block",
  fontSize: "0.68rem",
  fontWeight: 700,
  border: "1px solid",
  borderRadius: "4px",
  padding: "2px 6px",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const sectionBoxStyle: React.CSSProperties = {
  marginTop: "16px",
  paddingTop: "12px",
  borderTop: "1px solid #1e293b",
};

const sectionHeaderStyle: React.CSSProperties = {
  fontSize: "0.75rem",
  fontWeight: 700,
  color: "#94a3b8",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  marginBottom: "6px",
};

const relationItemStyle: React.CSSProperties = {
  fontSize: "0.75rem",
  color: "#cbd5e1",
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  padding: "6px 8px",
};

const emptyGraphStyle: React.CSSProperties = {
  margin: "auto",
  fontSize: "0.85rem",
  color: "#64748b",
  textAlign: "center",
  padding: "40px",
};

const emptyDrawerStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  color: "#64748b",
  textAlign: "center",
  padding: "40px 16px",
  lineHeight: "1.5",
};

const catalogCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "16px",
  boxShadow: "0 2px 10px rgba(0, 0, 0, 0.2)",
};

const emptyCardStyle: React.CSSProperties = {
  textAlign: "center",
  padding: "40px",
  color: "#64748b",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
};

const signInBtnStyle: React.CSSProperties = {
  background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
  border: "1px solid rgba(56, 189, 248, 0.4)",
  borderRadius: "8px",
  color: "#ffffff",
  fontSize: "0.85rem",
  fontWeight: 600,
  padding: "9px 18px",
  cursor: "pointer",
};

export default KnowledgeExplorerPage;
