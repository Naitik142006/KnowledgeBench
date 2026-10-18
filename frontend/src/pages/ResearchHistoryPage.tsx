import React, { useState } from "react";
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

const mockRuns: HistoryRun[] = [
  {
    id: "run-1",
    question: "What are the latest developments in AI agents and what are the major limitations?",
    date: "May 28, 2024, 10:24 AM",
    winner: "Hybrid",
    winnerColor: "#10b981",
    score: 92,
    sourcesCount: 12,
  },
  {
    id: "run-2",
    question: "Quantum computing fault tolerance breakthroughs in 2024",
    date: "May 25, 2024, 04:15 PM",
    winner: "Hybrid",
    winnerColor: "#10b981",
    score: 89,
    sourcesCount: 9,
  },
  {
    id: "run-3",
    question: "History and mechanisms of CRISPR-Cas9 genome editing",
    date: "May 21, 2024, 11:02 AM",
    winner: "OKF",
    winnerColor: "#a855f7",
    score: 94,
    sourcesCount: 15,
  },
  {
    id: "run-4",
    question: "Current market cap and revenue trajectory of Nvidia",
    date: "May 18, 2024, 02:40 PM",
    winner: "RAG",
    winnerColor: "#38bdf8",
    score: 86,
    sourcesCount: 8,
  },
];

export const ResearchHistoryPage: React.FC = () => {
  const [search, setSearch] = useState("");

  const filtered = mockRuns.filter((r) =>
    r.question.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {/* Search Bar */}
      <div style={searchBarStyle}>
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

      {/* History Cards */}
      <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
        {filtered.map((item) => (
          <div key={item.id} style={historyCardStyle}>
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
              <h4 style={{ fontSize: "0.95rem", fontWeight: 600, color: "#f8fafc", lineHeight: 1.4 }}>
                {item.question}
              </h4>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
              <CircularScore score={item.score} color={item.winnerColor} size={50} />
              <button style={viewRunBtnStyle}>
                <span>View</span>
                <span>→</span>
              </button>
            </div>
          </div>
        ))}
      </div>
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
  cursor: "pointer",
};

export default ResearchHistoryPage;
