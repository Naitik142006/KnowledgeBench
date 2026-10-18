import React, { useState } from "react";
import CircularScore from "../components/Common/CircularScore";

export const ComparisonPage: React.FC = () => {
  const [selectedPipeline, setSelectedPipeline] = useState<string>("hybrid");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Top Query Summary Card */}
      <div style={queryBannerStyle}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "16px" }}>
          <div>
            <div style={{ fontSize: "1rem", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>
              What are the latest developments in AI agents and what are the major limitations?
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "16px", fontSize: "0.78rem", color: "#94a3b8" }}>
              <span>12 sources</span>
              <span>•</span>
              <span>3 pipelines</span>
              <span>•</span>
              <span>Completed in 28s</span>
              <span>•</span>
              <span style={{ color: "#64748b" }}>May 28, 2024, 10:24 AM</span>
            </div>
          </div>

          <button style={exportBtnStyle}>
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
                <div style={{ fontSize: "0.72rem", color: "#94a3b8" }}>Answer</div>
              </div>
            </div>
            <CircularScore score={78} color="#38bdf8" />
          </div>

          <p style={answerSnippetStyle}>
            Recent developments in AI agents include improved tool use, memory systems, and multi-agent
            collaboration. Major limitations remain in long-term planning, reliability, and real-world safety.
          </p>

          <button style={{ ...linkBtnStyle, color: "#38bdf8" }}>
            <span>View full answer</span>
            <span>→</span>
          </button>

          <div style={keyPointsSectionStyle}>
            <div style={keyPointsHeaderStyle}>Key Points</div>
            <PointItem text="Better tool use with function calling" type="success" />
            <PointItem text="Emerging memory techniques" type="success" />
            <PointItem text="Multi-agent frameworks" type="success" />
            <PointItem text="Limitations in long-term reliability" type="warning" />
          </div>
        </div>

        {/* OKF-Based Pipeline Card */}
        <div
          onClick={() => setSelectedPipeline("okf")}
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
                  <polyline points="2 17 12 22 22 17"></polyline>
                  <polyline points="2 12 12 17 22 12"></polyline>
                </svg>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.98rem", color: "#f8fafc" }}>OKF-Based</div>
                <div style={{ fontSize: "0.72rem", color: "#94a3b8" }}>Answer</div>
              </div>
            </div>
            <CircularScore score={84} color="#a855f7" />
          </div>

          <p style={answerSnippetStyle}>
            AI agents are advancing through structured planning, memory architectures and improved world models.
            Research shows strong progress in agent reasoning and tool integration, but challenges remain in generalization and safety.
          </p>

          <button style={{ ...linkBtnStyle, color: "#a855f7" }}>
            <span>View full answer</span>
            <span>→</span>
          </button>

          <div style={keyPointsSectionStyle}>
            <div style={keyPointsHeaderStyle}>Key Points</div>
            <PointItem text="Structured knowledge improves reasoning" type="success" />
            <PointItem text="Explicit concept relationships" type="success" />
            <PointItem text="Better handling of conflicting info" type="success" />
            <PointItem text="Some gaps in real-time information" type="warning" />
          </div>
        </div>

        {/* Hybrid Pipeline Card (Winner) */}
        <div
          onClick={() => setSelectedPipeline("hybrid")}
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
                <div style={{ fontSize: "0.72rem", color: "#94a3b8" }}>Answer</div>
              </div>
            </div>
            <CircularScore score={92} color="#10b981" />
          </div>

          <p style={answerSnippetStyle}>
            AI agents have seen significant progress in 2024, with advancements in reasoning, tool use, memory,
            and multi-agent collaboration. However, key limitations include reliability, factual accuracy, safety,
            and challenges in complex real-world environments.
          </p>

          <button style={{ ...linkBtnStyle, color: "#10b981" }}>
            <span>View full answer</span>
            <span>→</span>
          </button>

          <div style={keyPointsSectionStyle}>
            <div style={keyPointsHeaderStyle}>Key Points</div>
            <PointItem text="Combines structured knowledge + fresh sources" type="success" />
            <PointItem text="Covers recent research and real-world applications" type="success" />
            <PointItem text="Better handling of contradictions" type="success" />
            <PointItem text="Clearer discussion of limitations" type="success" />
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
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "7px 14px",
  color: "#cbd5e1",
  fontSize: "0.8rem",
  fontWeight: 500,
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
};

const cardHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  justifyContent: "space-between",
  marginBottom: "14px",
};

const iconStyle: React.CSSProperties = {
  width: "34px",
  height: "34px",
  borderRadius: "50%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const selectedBadgeStyle: React.CSSProperties = {
  background: "rgba(16, 185, 129, 0.2)",
  color: "#10b981",
  border: "1px solid rgba(16, 185, 129, 0.4)",
  borderRadius: "9999px",
  padding: "1px 6px",
  fontSize: "0.65rem",
  fontWeight: 700,
};

const answerSnippetStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  color: "#94a3b8",
  lineHeight: 1.55,
  marginBottom: "12px",
  flex: 1,
};

const linkBtnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  fontSize: "0.8rem",
  fontWeight: 600,
  cursor: "pointer",
  marginBottom: "18px",
  padding: 0,
};

const keyPointsSectionStyle: React.CSSProperties = {
  borderTop: "1px solid #1e293b",
  paddingTop: "14px",
};

const keyPointsHeaderStyle: React.CSSProperties = {
  fontSize: "0.78rem",
  fontWeight: 700,
  color: "#f8fafc",
  marginBottom: "8px",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

export default ComparisonPage;
