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
  const [viewMode, setViewMode] = useState<"focus" | "full">("focus");
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const inspectorRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; px: number; py: number }>({
    active: false,
    sx: 0,
    sy: 0,
    px: 0,
    py: 0,
  });

  const edgeSrcKey = (e: { source_id?: string; source: string }) => e.source_id || e.source;
  const edgeTgtKey = (e: { target_id?: string; target: string }) => e.target_id || e.target;

  const pickBestInitialNode = (gData: KnowledgeGraphData): ConceptNode | null => {
    const nodes = gData.nodes || [];
    if (nodes.length === 0) return null;
    const edges = gData.edges || [];
    const crossIds = new Set<string>();
    const degree: Record<string, number> = {};
    edges.forEach((e) => {
      const s = edgeSrcKey(e);
      const t = edgeTgtKey(e);
      degree[s] = (degree[s] || 0) + 1;
      degree[t] = (degree[t] || 0) + 1;
      if (e.is_cross_document) {
        crossIds.add(s);
        crossIds.add(t);
      }
    });
    return [...nodes].sort((a, b) => {
      const ca = crossIds.has(a.id) ? 1 : 0;
      const cb = crossIds.has(b.id) ? 1 : 0;
      if (cb !== ca) return cb - ca;
      return (degree[b.id] || 0) - (degree[a.id] || 0);
    })[0];
  };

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
      setSelectedNode(pickBestInitialNode(gData));
      setViewMode((gData.nodes || []).length > 14 ? "focus" : "full");
      setZoom(1);
      setPan({ x: 0, y: 0 });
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

  // Reset right inspector scroll position whenever the selected concept changes
  useEffect(() => {
    if (inspectorRef.current) {
      inspectorRef.current.scrollTop = 0;
    }
  }, [selectedNode?.id]);

  // Attach non-passive wheel listener so preventDefault() never triggers Chrome console warnings
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.14 : -0.14;
      setZoom((z) => Math.max(0.5, Math.min(2.6, Number((z + delta).toFixed(2)))));
    };
    svgEl.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      svgEl.removeEventListener("wheel", handleWheel);
    };
  }, [activeTab, viewMode, graphData]);

  const titleByNodeId: Record<string, string> = {};
  (graphData?.nodes || []).forEach((n) => {
    titleByNodeId[n.id] = n.label;
    titleByNodeId[n.identifier] = titleByNodeId[n.identifier] || n.label;
  });

  const availableTypes = Array.from(
    new Set(
      (graphData?.nodes || [])
        .map((n) => (n.type || "").trim().toLowerCase())
        .filter(Boolean)
    )
  ).sort();

  const allNodes = graphData?.nodes || [];
  const allEdges = graphData?.edges || [];
  const nodeById: Record<string, ConceptNode> = {};
  allNodes.forEach((n) => {
    nodeById[n.id] = n;
  });

  const filteredNodes = allNodes.filter((n) => {
    const matchesSearch =
      n.label.toLowerCase().includes(searchFilter.toLowerCase()) ||
      n.description.toLowerCase().includes(searchFilter.toLowerCase());
    const matchesType =
      selectedTypeFilter === "all" || n.type.toLowerCase() === selectedTypeFilter.toLowerCase();
    return matchesSearch && matchesType;
  });

  // In Focus mode (default when graph has >14 nodes), show selected node + its 1-hop neighborhood
  // so every concept circle and edge label is spacious and 100% readable with zero overlap!
  const effectiveFocus = viewMode === "focus" && !searchFilter.trim() && selectedTypeFilter === "all" && Boolean(selectedNode);
  const displayedNodes = (() => {
    if (!effectiveFocus || !selectedNode) return filteredNodes;
    const neighborIds = new Set<string>([selectedNode.id]);
    allEdges.forEach((e) => {
      const s = edgeSrcKey(e);
      const t = edgeTgtKey(e);
      if (s === selectedNode.id) neighborIds.add(t);
      if (t === selectedNode.id) neighborIds.add(s);
    });
    const list = allNodes.filter((n) => neighborIds.has(n.id));
    return list.length > 0 ? list : filteredNodes.slice(0, 12);
  })();

  // Spacious virtual canvas with generous top/bottom margin so outer rings never clip at 100%
  const isDense = displayedNodes.length > 14;
  const width = isDense ? 1360 : 880;
  const height = isDense ? 960 : 560;
  const centerX = width / 2;
  const centerY = height / 2 - (isDense ? 12 : 0);

  const nodePositions: Record<string, { x: number; y: number }> = {};
  if (displayedNodes.length === 1) {
    nodePositions[displayedNodes[0].id] = { x: centerX, y: centerY };
  } else if (effectiveFocus && selectedNode) {
    nodePositions[selectedNode.id] = { x: centerX, y: centerY };
    const ringNodes = displayedNodes.filter((n) => n.id !== selectedNode.id);
    if (ringNodes.length <= 10) {
      const rx = Math.min(285, width / 2 - 140);
      const ry = Math.min(185, height / 2 - 95);
      ringNodes.forEach((node, idx) => {
        const angle = (2 * Math.PI * idx) / ringNodes.length - Math.PI / 2;
        nodePositions[node.id] = {
          x: Math.round(centerX + rx * Math.cos(angle)),
          y: Math.round(centerY + ry * Math.sin(angle)),
        };
      });
    } else {
      const inner = ringNodes.slice(0, 8);
      const outer = ringNodes.slice(8);
      inner.forEach((node, idx) => {
        const angle = (2 * Math.PI * idx) / inner.length - Math.PI / 2;
        nodePositions[node.id] = {
          x: Math.round(centerX + 205 * Math.cos(angle)),
          y: Math.round(centerY + 135 * Math.sin(angle)),
        };
      });
      outer.forEach((node, idx) => {
        const angle = (2 * Math.PI * idx) / outer.length - Math.PI / 2 + 0.2;
        nodePositions[node.id] = {
          x: Math.round(centerX + 350 * Math.cos(angle)),
          y: Math.round(centerY + 230 * Math.sin(angle)),
        };
      });
    }
  } else if (displayedNodes.length > 1) {
    // Full Map: concentric rings clustered by concept_type with generous outer margin
    const sorted = [...displayedNodes].sort((a, b) => (a.type || "").localeCompare(b.type || "") || a.label.localeCompare(b.label));
    if (sorted.length <= 12) {
      const rx = Math.min(300, width / 2 - 130);
      const ry = Math.min(190, height / 2 - 95);
      sorted.forEach((node, idx) => {
        const angle = (2 * Math.PI * idx) / sorted.length - Math.PI / 2;
        nodePositions[node.id] = {
          x: Math.round(centerX + rx * Math.cos(angle)),
          y: Math.round(centerY + ry * Math.sin(angle)),
        };
      });
    } else {
      const ringCaps = [10, 18, Math.max(1, sorted.length - 28)];
      const radii = [
        { rx: 195, ry: 130 },
        { rx: 365, ry: 245 },
        { rx: 535, ry: 350 },
      ];
      let offset = 0;
      ringCaps.forEach((cap, rIdx) => {
        const slice = sorted.slice(offset, offset + cap);
        offset += cap;
        if (slice.length === 0) return;
        const { rx, ry } = radii[rIdx];
        slice.forEach((node, i) => {
          const angle = (2 * Math.PI * i) / slice.length - Math.PI / 2 + rIdx * 0.18;
          nodePositions[node.id] = {
            x: Math.round(centerX + rx * Math.cos(angle)),
            y: Math.round(centerY + ry * Math.sin(angle)),
          };
        });
      });
    }
  }

  const visibleEdges = allEdges.filter(
    (e) => nodePositions[edgeSrcKey(e)] && nodePositions[edgeTgtKey(e)]
  );
  const crossDocEdgeCount = allEdges.filter((e) => e.is_cross_document).length;

  // Group parallel/bidirectional edges so they bow cleanly to opposite sides
  const pairGroups: Record<string, typeof visibleEdges> = {};
  visibleEdges.forEach((edge) => {
    const key = [edgeSrcKey(edge), edgeTgtKey(edge)].sort().join("::");
    if (!pairGroups[key]) pairGroups[key] = [];
    pairGroups[key].push(edge);
  });
  const edgeCurveMeta: Record<string, { index: number; total: number; pairFirst: string }> = {};
  Object.values(pairGroups).forEach((group) => {
    const [pairFirst] = [edgeSrcKey(group[0]), edgeTgtKey(group[0])].sort();
    group.forEach((edge, idx) => {
      edgeCurveMeta[edge.id] = { index: idx, total: group.length, pairFirst };
    });
  });

  const selectedNodeEdges = selectedNode
    ? allEdges.filter(
        (e) => edgeSrcKey(e) === selectedNode.id || edgeTgtKey(e) === selectedNode.id
      )
    : [];

  // Keep inspector in sync if active search/type filters hide the selected node
  useEffect(() => {
    if (filteredNodes.length === 0) {
      if (selectedNode) setSelectedNode(null);
      return;
    }
    if (!selectedNode || !filteredNodes.some((n) => n.id === selectedNode.id)) {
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
                  <div style={{ display: "inline-flex", background: "rgba(15, 23, 42, 0.9)", border: "1px solid rgba(51, 65, 85, 0.8)", borderRadius: "8px", padding: "2px", gap: "2px", marginLeft: "auto" }}>
                    <button
                      type="button"
                      onClick={() => { setViewMode("focus"); setZoom(1); setPan({ x: 0, y: 0 }); }}
                      style={{
                        padding: "5px 10px", fontSize: "0.75rem", fontWeight: 600, borderRadius: "6px", border: "none", cursor: "pointer",
                        background: viewMode === "focus" ? "rgba(56, 189, 248, 0.2)" : "transparent",
                        color: viewMode === "focus" ? "#7dd3fc" : "#94a3b8",
                      }}
                    >
                      Focus
                    </button>
                    <button
                      type="button"
                      onClick={() => { setViewMode("full"); setZoom(1); setPan({ x: 0, y: 0 }); }}
                      style={{
                        padding: "5px 10px", fontSize: "0.75rem", fontWeight: 600, borderRadius: "6px", border: "none", cursor: "pointer",
                        background: viewMode === "full" ? "rgba(56, 189, 248, 0.2)" : "transparent",
                        color: viewMode === "full" ? "#7dd3fc" : "#94a3b8",
                      }}
                    >
                      Full Map
                    </button>
                  </div>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                    <button type="button" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))))} title="Zoom Out" style={{ padding: "5px 9px", fontSize: "0.8rem", fontWeight: 700, borderRadius: "6px", border: "1px solid #334155", background: "#0f172a", color: "#cbd5e1", cursor: "pointer" }}>−</button>
                    <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} title="Reset View" style={{ padding: "5px 8px", fontSize: "0.72rem", borderRadius: "6px", border: "1px solid #334155", background: "#0f172a", color: "#94a3b8", cursor: "pointer" }}>{Math.round(zoom * 100)}%</button>
                    <button type="button" onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.2).toFixed(2))))} title="Zoom In" style={{ padding: "5px 9px", fontSize: "0.8rem", fontWeight: 700, borderRadius: "6px", border: "1px solid #334155", background: "#0f172a", color: "#cbd5e1", cursor: "pointer" }}>+</button>
                  </div>
                </div>

                {crossDocEdgeCount > 0 && (
                  <div style={{ position: "absolute", bottom: "12px", left: "14px", zIndex: 5, display: "flex", alignItems: "center", gap: "10px", padding: "6px 12px", borderRadius: "999px", background: "rgba(10, 15, 30, 0.88)", border: "1px solid rgba(51, 65, 85, 0.8)", fontSize: "0.72rem", color: "#cbd5e1" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
                      <span style={{ width: "14px", height: "2px", background: "#38bdf8", display: "inline-block" }} /> Same-paper
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: "#6ee7b7" }}>
                      <span style={{ width: "14px", borderTop: "2px dashed #10b981", display: "inline-block" }} /> Cross-doc ({crossDocEdgeCount})
                    </span>
                    <span style={{ color: "#64748b" }}>
                      Showing {displayedNodes.length}/{filteredNodes.length}
                    </span>
                  </div>
                )}

                {displayedNodes.length === 0 ? (
                  <div style={emptyGraphStyle}>
                    No concepts yet. Upload or import papers in My Library to map connections.
                  </div>
                ) : (
                  <svg
                    ref={svgRef}
                    width="100%"
                    height="100%"
                    viewBox={`0 0 ${width} ${height}`}
                    style={{ display: "block", cursor: dragRef.current.active ? "grabbing" : "grab" }}
                    onMouseDown={(e) => {
                      if ((e.target as Element).closest("g[role='button']")) return;
                      dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y };
                    }}
                    onMouseMove={(e) => {
                      if (!dragRef.current.active) return;
                      setPan({ x: dragRef.current.px + (e.clientX - dragRef.current.sx), y: dragRef.current.py + (e.clientY - dragRef.current.sy) });
                    }}
                    onMouseUp={() => { dragRef.current.active = false; }}
                    onMouseLeave={() => { dragRef.current.active = false; }}
                  >
                    <defs>
                      <marker id="arrow-default" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
                      </marker>
                      <marker id="arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
                      </marker>
                      <marker id="arrow-cross" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
                      </marker>
                    </defs>
                    <g transform={`translate(${centerX + pan.x}, ${centerY + pan.y}) scale(${zoom}) translate(${-centerX}, ${-centerY})`}>

                    {/* Pass 1: Curved edge paths */}
                    {visibleEdges.map((edge) => {
                      const sKey = edgeSrcKey(edge);
                      const tKey = edgeTgtKey(edge);
                      const sourcePos = nodePositions[sKey];
                      const targetPos = nodePositions[tKey];
                      const meta = edgeCurveMeta[edge.id] || { index: 0, total: 1, pairFirst: sKey };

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

                      const srcPad = selectedNode?.id === sKey ? 29 : 24;
                      const tgtPad = selectedNode?.id === tKey ? 31 : 26;

                      const x1 = sourcePos.x + (sdx / sdist) * srcPad;
                      const y1 = sourcePos.y + (sdy / sdist) * srcPad;
                      const x2 = targetPos.x - (edx / edist) * tgtPad;
                      const y2 = targetPos.y - (edy / edist) * tgtPad;

                      const pathD = meta.total > 1 ? `M ${x1} ${y1} Q ${ctrlX} ${ctrlY} ${x2} ${y2}` : `M ${x1} ${y1} L ${x2} ${y2}`;
                      const isSelected = Boolean(
                        selectedNode && (selectedNode.id === sKey || selectedNode.id === tKey)
                      );
                      const isCross = Boolean(edge.is_cross_document);

                      return (
                        <path
                          key={`path-${edge.id}`}
                          d={pathD}
                          fill="none"
                          stroke={isCross ? "#10b981" : isSelected ? "#38bdf8" : "#475569"}
                          strokeWidth={isCross ? 2.6 : isSelected ? 2 : 1.2}
                          strokeDasharray={isCross ? "7,4" : edge.relation_type === "contradicts" ? "5,4" : undefined}
                          markerEnd={isCross ? "url(#arrow-cross)" : isSelected ? "url(#arrow-active)" : "url(#arrow-default)"}
                          opacity={isCross ? 0.98 : selectedNode ? (isSelected ? 0.95 : 0.16) : 0.5}
                        />
                      );
                    })}

                    {/* Pass 2: Collision-free edge label pills (avoiding other pills, node circles, and node labels) */}
                    {(() => {
                      const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
                      // Reserve space for every visible node circle and its label below the circle
                      displayedNodes.forEach((node) => {
                        const pos = nodePositions[node.id];
                        if (!pos) return;
                        const shortLabel = node.label.length > 22 ? node.label.slice(0, 20) + "…" : node.label;
                        const lblW = Math.max(58, shortLabel.length * 6.4 + 10);
                        placed.push({ x: pos.x, y: pos.y, w: 58, h: 58 });
                        placed.push({ x: pos.x, y: pos.y + 38, w: lblW, h: 19 });
                      });
                      const selectedEdges = visibleEdges.filter(
                        (edge) =>
                          edge.is_cross_document ||
                          (selectedNode &&
                            (selectedNode.id === edgeSrcKey(edge) || selectedNode.id === edgeTgtKey(edge)))
                      );
                      return selectedEdges.map((edge) => {
                        const sKey = edgeSrcKey(edge);
                        const tKey = edgeTgtKey(edge);
                        const sourcePos = nodePositions[sKey];
                        const targetPos = nodePositions[tKey];
                        const meta = edgeCurveMeta[edge.id] || { index: 0, total: 1, pairFirst: sKey };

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

                        const srcPad = selectedNode?.id === sKey ? 29 : 24;
                        const tgtPad = selectedNode?.id === tKey ? 31 : 26;

                        const x1 = sourcePos.x + (sdx / sdist) * srcPad;
                        const y1 = sourcePos.y + (sdy / sdist) * srcPad;
                        const x2 = targetPos.x - (edx / edist) * tgtPad;
                        const y2 = targetPos.y - (edy / edist) * tgtPad;

                        // Evaluate t in canonical pair direction so reversed edges land on opposite halves!
                        const edgeLabel = (edge.label || edge.relation_type).trim();
                        const pillW = Math.max(48, edgeLabel.length * 5.8 + 12);
                        const pillH = 16;

                        const isForward = sKey === meta.pairFirst;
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
                              fill={edge.is_cross_document ? "#052e22" : "#0a0f1d"}
                              stroke={edge.is_cross_document ? "rgba(16, 185, 129, 0.85)" : "rgba(56, 189, 248, 0.55)"}
                              strokeWidth={edge.is_cross_document ? 1.4 : 1}
                              opacity={0.98}
                            />
                            <text
                              x={labelX}
                              y={labelY + 3.2}
                              fill={edge.is_cross_document ? "#6ee7b7" : "#7dd3fc"}
                              fontSize="9.5"
                              textAnchor="middle"
                              fontWeight="600"
                            >
                              {edgeLabel}
                            </text>
                          </g>
                        );
                      });
                    })()}

                    {displayedNodes.map((node) => {
                      const pos = nodePositions[node.id];
                      if (!pos) return null;
                      const isSelected = selectedNode?.id === node.id;
                      const nodeColor = getTypeColor(node.type);
                      const shortLabel = node.label.length > 22 ? node.label.slice(0, 20) + "…" : node.label;

                      return (
                        <g
                          key={node.id}
                          role="button"
                          tabIndex={0}
                          aria-label={node.document_title ? `${node.label} (${node.document_title})` : node.label}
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
                          <title>{node.document_title ? `${node.label} — ${node.document_title}` : node.label}</title>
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
                            dy={isSelected ? 42 : 36}
                            fill={isSelected ? "#f8fafc" : "#e2e8f0"}
                            fontSize={isDense ? "10" : "11.5"}
                            fontWeight={isSelected ? "700" : "600"}
                            pointerEvents="none"
                            style={{ paintOrder: "stroke", stroke: "#0a0f1d", strokeWidth: 3.5, userSelect: "none" }}
                          >
                            {shortLabel}
                          </text>
                        </g>
                      );
                    })}
                    </g>
                  </svg>
                )}
              </div>

              <div ref={inspectorRef} style={inspectorStyle}>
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
                    {selectedNode.document_title && (
                      <div style={{ fontSize: "0.72rem", color: "#64748b", marginTop: "4px", lineHeight: 1.35 }}>
                        Source: {selectedNode.document_title}
                      </div>
                    )}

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
                            const sKey = edgeSrcKey(edge);
                            const tKey = edgeTgtKey(edge);
                            const isOutgoing = sKey === selectedNode.id;
                            const otherKey = isOutgoing ? tKey : sKey;
                            const otherTitle = titleByNodeId[otherKey] || otherKey.replace(/-/g, " ");
                            const targetNode = nodeById[otherKey] || allNodes.find((n) => n.identifier === otherKey);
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
                                  borderColor: edge.is_cross_document ? "rgba(16, 185, 129, 0.45)" : undefined,
                                  background: edge.is_cross_document ? "rgba(16, 185, 129, 0.08)" : undefined,
                                }}
                              >
                                <span style={{ color: edge.is_cross_document ? "#34d399" : "#38bdf8", fontWeight: 600 }}>
                                  {isOutgoing ? `→ ${edge.label} →` : `← ${edge.label} ←`}
                                </span>{" "}
                                <span>{otherTitle}</span>
                                {edge.is_cross_document && (
                                  <span style={{ marginLeft: "6px", fontSize: "0.62rem", fontWeight: 700, padding: "1px 5px", borderRadius: "4px", background: "rgba(16, 185, 129, 0.2)", color: "#6ee7b7", textTransform: "uppercase" }}>
                                    cross-doc
                                  </span>
                                )}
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
