import React, { useState, useEffect } from "react";
import axios from "axios";
import CircularScore from "../components/Common/CircularScore";

interface HistoryRun {
  id: string;
  question: string;
  date: string;
  winner: "Hybrid" | "OKF" | "RAG";
  winnerColor: string;
  score: number;
  sourcesCount: number;
}

export const ResearchHistoryPage: React.FC = () => {
  const [runs, setRuns] = useState<HistoryRun[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadHistory = async () => {
      try {
        setLoading(true);
        const res = await axios.get<HistoryRun[]>("/api/research/history");
        setRuns(res.data);
      } catch (err) {
        console.error("Failed to load research history:", err);
      } finally {
        setLoading(false);
      }
    };
    loadHistory();
  }, []);

  const filtered = runs.filter((r) =>
    r.question.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {/* Search Bar */}
      <div className="motion-card" style={searchBarStyle}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "#64748b" }}>
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter past research questions..."
          style={searchInputStyle}
        />
      </div>

      {loading && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "60px", color: "#64748b", gap: "10px" }}>
          <div className="spinner" style={{ width: "16px", height: "16px", borderWidth: "2px" }}></div>
          <span>Loading historical research runs...</span>
        </div>
      )}

      {/* History Cards */}
      {!loading && runs.length === 0 && (
        <div className="motion-card" style={{
          textAlign: "center",
          padding: "56px 24px",
          color: "#94a3b8",
          background: "#0d1527",
          border: "1px solid #1e293b",
          borderRadius: "16px",
        }}>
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
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 16 14"></polyline>
            </svg>
          </div>
          <h3 style={{ fontSize: "1.2rem", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>
            No Research History Yet
          </h3>
          <p style={{ fontSize: "0.85rem", color: "#94a3b8", maxWidth: "460px", margin: "0 auto 20px", lineHeight: 1.5 }}>
            You haven't run any research queries yet. All past questions, winning pipelines, evaluation scores, and source citations will be tracked here in real-time.
          </p>
          <a
            href="/"
            className="motion-pressable"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              background: "linear-gradient(135deg, #38bdf8 0%, #0284c7 100%)",
              color: "#ffffff",
              padding: "10px 20px",
              borderRadius: "8px",
              fontSize: "0.86rem",
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            <span>Start a Research Query</span>
            <span>→</span>
          </a>
        </div>
      )}

      {/* Filtered History Cards */}
      {!loading && runs.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {filtered.map((item) => (
            <div key={item.id} className="motion-card" style={historyCardStyle}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
                  <span style={{
                    background: `${item.winnerColor}20`,
                    color: item.winnerColor,
                    border: `1px solid ${item.winnerColor}50`,
                    borderRadius: "9999px",
                    padding: "2px 10px",
                    fontSize: "0.72rem",
                    fontWeight: 600,
                  }}>
                    Winner: {item.winner}
                  </span>
                  <span style={{ fontSize: "0.74rem", color: "#64748b" }}>{item.date}</span>
                  <span style={{ fontSize: "0.74rem", color: "#64748b" }}>• {item.sourcesCount} sources</span>
                </div>
                <h4 style={{ fontSize: "0.95rem", fontWeight: 600, color: "#f8fafc", lineHeight: 1.4, margin: 0 }}>
                  {item.question}
                </h4>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
                <CircularScore score={item.score} color={item.winnerColor} size={50} />
                <a
                  href={`/?q=${encodeURIComponent(item.question)}`}
                  className="motion-pressable"
                  style={viewRunBtnStyle}
                >
                  <span>Re-run</span>
                  <span>→</span>
                </a>
              </div>
            </div>
          ))}

          {filtered.length === 0 && (
            <div style={{ textAlign: "center", padding: "40px", color: "#64748b", background: "#0d1527", borderRadius: "12px" }}>
              No research queries match your search filter "{search}".
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const searchBarStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "10px 16px",
};

const searchInputStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  outline: "none",
  color: "#f8fafc",
  fontSize: "0.86rem",
  width: "100%",
};

const historyCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "12px",
  padding: "18px 22px",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "18px",
};

const viewRunBtnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "7px 14px",
  color: "#38bdf8",
  fontSize: "0.8rem",
  fontWeight: 600,
  textDecoration: "none",
  cursor: "pointer",
};

export default ResearchHistoryPage;
