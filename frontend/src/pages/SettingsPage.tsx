import React from "react";

export const SettingsPage: React.FC = () => {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={cardStyle}>
        <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#ffffff", marginBottom: "8px" }}>
          Platform Settings
        </h3>
        <p style={{ fontSize: "0.84rem", color: "#94a3b8", marginBottom: "20px" }}>
          Configure API connectors, LLM providers, and evaluation scoring policies.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <SettingRow label="Default Answering Model" value="OpenAI gpt-4o-mini" />
          <SettingRow label="Embedding Model" value="text-embedding-3-small (1536 dims)" />
          <SettingRow label="Brave Web Search Connector" value="Active (10 results max)" />
          <SettingRow label="arXiv Papers Connector" value="Active (Atom API)" />
          <SettingRow label="Wikipedia REST Connector" value="Active (Summary API)" />
        </div>
      </div>
    </div>
  );
};

const SettingRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", background: "#080c14", border: "1px solid #1e293b", borderRadius: "8px" }}>
    <span style={{ fontSize: "0.85rem", color: "#f8fafc", fontWeight: 500 }}>{label}</span>
    <span style={{ fontSize: "0.8rem", color: "#38bdf8", fontFamily: "var(--font-mono)" }}>{value}</span>
  </div>
);

const cardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "24px",
};

export default SettingsPage;
