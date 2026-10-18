import React from "react";

export const MyTopicsPage: React.FC = () => {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={cardStyle}>
        <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
          Subscribed Research Topics
        </h3>
        <p style={{ fontSize: "0.84rem", color: "#94a3b8", marginBottom: "16px" }}>
          Curate key domains for automated synthesis, source tracking, and regression alerts.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "16px" }}>
          {["AI Agents & Tool Use", "Quantum Fault Tolerance", "Multimodal Alignment"].map((topic) => (
            <div key={topic} style={topicItemStyle}>
              <div style={{ fontWeight: 600, color: "#f8fafc", fontSize: "0.9rem", marginBottom: "4px" }}>
                {topic}
              </div>
              <div style={{ fontSize: "0.72rem", color: "#64748b" }}>
                Weekly refresh • 3 connected connectors
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const cardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "24px",
};

const topicItemStyle: React.CSSProperties = {
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "16px",
};

export default MyTopicsPage;
