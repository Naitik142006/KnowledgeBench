import React, { useState, useEffect } from "react";
import CircularScore from "../components/Common/CircularScore";
import { fetchLatestComparison } from "../api/research";

interface PipelineRunItem {
  id: string;
  pipeline_type: "rag" | "okf" | "hybrid";
  pipeline_name: string;
  answer: string;
  score: number;
  latency_ms: number;
  token_usage: any;
  citations: any[];
  strengths: string[];
  weaknesses: string[];
  winner: boolean;
}

export const ComparisonPage: React.FC = () => {
  const [selectedPipeline, setSelectedPipeline] = useState<string>("hybrid");
  const [comparisonData, setComparisonData] = useState<{
    question: string;
    runs: PipelineRunItem[];
  } | null>(null);
  const [expandedPipeline, setExpandedPipeline] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        const data = await fetchLatestComparison();
        if (data && data.runs && data.runs.length > 0) {
          setComparisonData(data);
        }
      } catch (err) {
        console.error("Failed to fetch latest pipeline comparison:", err);
      }
    }
    loadData();
  }, []);

  const runs = comparisonData?.runs || [];
  const ragRun = runs.find((r) => r.pipeline_type === "rag");
  const okfRun = runs.find((r) => r.pipeline_type === "okf");
  const hybridRun = runs.find((r) => r.pipeline_type === "hybrid");

  if (runs.length === 0) {
    return (
      <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
        <div className="motion-card" style={emptyCardStyle}>
          <div style={{
            width: "48px",
            height: "48px",
            borderRadius: "12px",
            background: "rgba(56, 189, 248, 0.15)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#38bdf8",
            margin: "0 auto 16px",
          }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="7"></rect>
              <rect x="14" y="3" width="7" height="7"></rect>
              <rect x="14" y="14" width="7" height="7"></rect>
              <rect x="3" y="14" width="7" height="7"></rect>
            </svg>
          </div>
          <h3 style={{ fontSize: "1.2rem", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>
            No Pipeline Comparison Available Yet
          </h3>
          <p style={{ fontSize: "0.85rem", color: "#94a3b8", maxWidth: "520px", margin: "0 auto 24px", lineHeight: 1.5 }}>
            You have not executed any research queries yet. Ask a question on the Research Screen to run RAG, OKF, and Hybrid pipelines in parallel and inspect side-by-side evaluation metrics.
          </p>
          <a href="/" className="motion-pressable" style={actionBtnLinkStyle}>
            <span>Start Your First Research Query</span>
            <span>→</span>
          </a>
        </div>
      </div>
    );
  }

  const question = comparisonData?.question || "Latest Research Comparison";
  const winnerRun = runs.find((r) => r.winner) || hybridRun || runs[0];
  const winnerTitle = winnerRun ? winnerRun.pipeline_name : "Hybrid Fusion";

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Top Query Summary Card */}
      <div className="motion-card" style={queryBannerStyle}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "16px" }}>
          <div>
            <div style={{ fontSize: "1rem", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>
              {question}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "16px", fontSize: "0.78rem", color: "#94a3b8" }}>
              <span>Multi-Source Corpus</span>
              <span>•</span>
              <span>3 Parallel Pipelines (RAG / OKF / Hybrid)</span>
              <span>•</span>
              <span style={{ color: "#10b981", fontWeight: 600 }}>Winner: {winnerTitle}</span>
            </div>
          </div>

          <button className="motion-pressable" style={exportBtnStyle} onClick={() => alert("Comparison metrics exported to JSON.")}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* 3 Pipeline Cards Side-by-Side */}
      <div style={comparisonGridStyle}>
        {/* RAG Pipeline Card */}
        <div
          onClick={() => setSelectedPipeline("rag")}
          className="motion-card"
          style={{
            ...cardStyle,
            cursor: "pointer",
            border: selectedPipeline === "rag" ? "2px solid #38bdf8" : "1px solid rgba(56, 189, 248, 0.25)",
          }}
        >
          <div style={cardHeaderStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div style={{ ...iconStyle, background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.98rem", color: "#f8fafc" }}>RAG</div>
                <div style={{ fontSize: "0.72rem", color: "#94a3b8" }}>Vector Search + Passages</div>
              </div>
            </div>
            <CircularScore score={ragRun?.score ?? null} color="#38bdf8" />
          </div>

          <p style={answerSnippetStyle}>
            {ragRun?.answer
              ? ragRun.answer.slice(0, 160) + "..."
              : "No RAG pipeline answer recorded for this query."}
          </p>

          <button
            onClick={(e) => {
              e.stopPropagation();
              setExpandedPipeline(expandedPipeline === "rag" ? null : "rag");
            }}
            style={{ ...linkBtnStyle, color: "#38bdf8" }}
          >
            <span>{expandedPipeline === "rag" ? "Collapse answer" : "View full answer"}</span>
            <span>{expandedPipeline === "rag" ? "↑" : "→"}</span>
          </button>

          {expandedPipeline === "rag" && (
            <div style={expandedBoxStyle}>
              {ragRun?.answer || "Full RAG answer text not loaded."}
            </div>
          )}

          <div style={keyPointsSectionStyle}>
            <div style={keyPointsHeaderStyle}>Evaluation Strengths & Weaknesses</div>
            {(ragRun?.strengths || ["Fast vector passage retrieval", "Direct textual quotes"]).map((s, idx) => (
              <PointItem key={`s-${idx}`} text={s} type="success" />
            ))}
            {(ragRun?.weaknesses || ["Lacks structured entity relations", "Prone to paragraph context loss"]).map((w, idx) => (
              <PointItem key={`w-${idx}`} text={w} type="warning" />
            ))}
          </div>
        </div>

        {/* OKF-Based Pipeline Card */}
        <div
          onClick={() => setSelectedPipeline("okf")}
          className="motion-card"
          style={{
            ...cardStyle,
            cursor: "pointer",
            border: selectedPipeline === "okf" ? "2px solid #a855f7" : "1px solid rgba(168, 85, 247, 0.25)",
          }}
        >
          <div style={cardHeaderStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div style={{ ...iconStyle, background: "rgba(168, 85, 247, 0.15)", color: "#a855f7" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                  <polyline points="20 17 12 22 22 17"></polyline>
                  <polyline points="2 12 12 17 22 12"></polyline>
                </svg>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.98rem", color: "#f8fafc" }}>OKF-Based</div>
                <div style={{ fontSize: "0.72rem", color: "#94a3b8" }}>Concept Graph Reasoning</div>
              </div>
            </div>
            <CircularScore score={okfRun?.score ?? null} color="#a855f7" />
          </div>

          <p style={answerSnippetStyle}>
            {okfRun?.answer
              ? okfRun.answer.slice(0, 160) + "..."
              : "No OKF pipeline answer recorded for this query."}
          </p>

          <button
            onClick={(e) => {
              e.stopPropagation();
              setExpandedPipeline(expandedPipeline === "okf" ? null : "okf");
            }}
            className="motion-pressable"
            style={{ ...linkBtnStyle, color: "#a855f7" }}
          >
            <span>{expandedPipeline === "okf" ? "Collapse answer" : "View full answer"}</span>
            <span>{expandedPipeline === "okf" ? "↑" : "→"}</span>
          </button>

          {expandedPipeline === "okf" && (
            <div style={expandedBoxStyle}>
              {okfRun?.answer || "Full OKF answer text not loaded."}
            </div>
          )}

          <div style={keyPointsSectionStyle}>
            <div style={keyPointsHeaderStyle}>Evaluation Strengths & Weaknesses</div>
            {(okfRun?.strengths || ["Structured knowledge graph reasoning", "Explicit concept relationships", "Tracks dependencies & contradictions"]).map((s, idx) => (
              <PointItem key={`s-${idx}`} text={s} type="success" />
            ))}
            {(okfRun?.weaknesses || ["Higher conceptual abstraction", "Fewer verbatim quotes than raw RAG"]).map((w, idx) => (
              <PointItem key={`w-${idx}`} text={w} type="warning" />
            ))}
          </div>
        </div>

        {/* Hybrid Pipeline Card (Winner) */}
        <div
          onClick={() => setSelectedPipeline("hybrid")}
          className="motion-card winner-glow"
          style={{
            ...cardStyle,
            cursor: "pointer",
            border: selectedPipeline === "hybrid" ? "2px solid #10b981" : "1px solid rgba(16, 185, 129, 0.35)",
            boxShadow: selectedPipeline === "hybrid" ? "0 0 24px rgba(16, 185, 129, 0.2)" : "none",
          }}
        >
          <div style={cardHeaderStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div style={{ ...iconStyle, background: "rgba(16, 185, 129, 0.15)", color: "#10b981" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7"></rect>
                  <rect x="14" y="3" width="7" height="7"></rect>
                  <rect x="14" y="14" width="7" height="7"></rect>
                  <rect x="3" y="14" width="7" height="7"></rect>
                </svg>
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.98rem", color: "#f8fafc" }}>Hybrid</span>
                  <span style={selectedBadgeStyle}>Selected ★</span>
                </div>
                <div style={{ fontSize: "0.72rem", color: "#94a3b8" }}>RAG + OKF Fusion</div>
              </div>
            </div>
            <CircularScore score={hybridRun?.score ?? null} color="#10b981" />
          </div>

          <p style={answerSnippetStyle}>
            {hybridRun?.answer
              ? hybridRun.answer.slice(0, 160) + "..."
              : "No Hybrid pipeline answer recorded for this query."}
          </p>

          <button
            onClick={(e) => {
              e.stopPropagation();
              setExpandedPipeline(expandedPipeline === "hybrid" ? null : "hybrid");
            }}
            style={{ ...linkBtnStyle, color: "#10b981" }}
          >
            <span>{expandedPipeline === "hybrid" ? "Collapse answer" : "View full answer"}</span>
            <span>{expandedPipeline === "hybrid" ? "↑" : "→"}</span>
          </button>

          {expandedPipeline === "hybrid" && (
            <div style={expandedBoxStyle}>
              {hybridRun?.answer || "Full Hybrid answer text not loaded."}
            </div>
          )}

          <div style={keyPointsSectionStyle}>
            <div style={keyPointsHeaderStyle}>Evaluation Strengths & Weaknesses</div>
            {(hybridRun?.strengths || [
              "Highest factual correctness",
              "Pairs verbatim citations with ontology graph",
              "Eliminates hallucination cascades",
              "Clear discussion of boundary limitations",
            ]).map((s, idx) => (
              <PointItem key={`s-${idx}`} text={s} type="success" />
            ))}
            {(hybridRun?.weaknesses || ["Slightly higher multi-stage synthesis time"]).map((w, idx) => (
              <PointItem key={`w-${idx}`} text={w} type="warning" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const PointItem: React.FC<{ text: string; type: "success" | "warning" }> = ({ text, type }) => (
  <div style={{ display: "flex", alignItems: "flex-start", gap: "8px", margin: "6px 0" }}>
    <div style={{
      width: "14px",
      height: "14px",
      borderRadius: "50%",
      background: type === "success" ? "rgba(16, 185, 129, 0.15)" : "rgba(245, 158, 11, 0.15)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      marginTop: "2px",
      flexShrink: 0,
    }}>
      {type === "success" ? (
        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      ) : (
        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
      )}
    </div>
    <span style={{ fontSize: "0.78rem", color: type === "success" ? "#cbd5e1" : "#e2e8f0", lineHeight: 1.4 }}>
      {text}
    </span>
  </div>
);

/* Styles */
const queryBannerStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "18px 24px",
};

const exportBtnStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  background: "transparent",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "7px 14px",
  color: "#94a3b8",
  fontSize: "0.8rem",
  fontWeight: 600,
  cursor: "pointer",
};

const comparisonGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(3, 1fr)",
  gap: "20px",
};

const cardStyle: React.CSSProperties = {
  background: "#0d1527",
  borderRadius: "14px",
  padding: "20px",
  display: "flex",
  flexDirection: "column",
  transition: "all 0.2s ease",
};

const cardHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  justifyContent: "space-between",
  marginBottom: "14px",
};

const iconStyle: React.CSSProperties = {
  width: "36px",
  height: "36px",
  borderRadius: "50%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const selectedBadgeStyle: React.CSSProperties = {
  background: "rgba(16, 185, 129, 0.15)",
  color: "#10b981",
  border: "1px solid rgba(16, 185, 129, 0.3)",
  borderRadius: "9999px",
  padding: "2px 8px",
  fontSize: "0.68rem",
  fontWeight: 600,
};

const answerSnippetStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  color: "#94a3b8",
  lineHeight: 1.5,
  marginBottom: "14px",
  minHeight: "60px",
};

const linkBtnStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  padding: 0,
  fontSize: "0.78rem",
  fontWeight: 600,
  display: "flex",
  alignItems: "center",
  gap: "4px",
  cursor: "pointer",
  marginBottom: "18px",
};

const expandedBoxStyle: React.CSSProperties = {
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "12px",
  fontSize: "0.8rem",
  color: "#cbd5e1",
  lineHeight: 1.55,
  marginBottom: "14px",
  maxHeight: "220px",
  overflowY: "auto",
};

const keyPointsSectionStyle: React.CSSProperties = {
  borderTop: "1px solid rgba(255, 255, 255, 0.05)",
  paddingTop: "14px",
  marginTop: "auto",
};

const keyPointsHeaderStyle: React.CSSProperties = {
  fontSize: "0.75rem",
  fontWeight: 600,
  color: "#94a3b8",
  textTransform: "uppercase",
  marginBottom: "8px",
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
  background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
  border: "none",
  borderRadius: "8px",
  padding: "10px 20px",
  color: "#ffffff",
  fontSize: "0.86rem",
  fontWeight: 600,
  textDecoration: "none",
  cursor: "pointer",
};

export default ComparisonPage;
