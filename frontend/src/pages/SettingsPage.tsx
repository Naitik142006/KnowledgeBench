import React from "react";
import { useAuthStore } from "../store/useAuthStore";

export const SettingsPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const workspace = useAuthStore((s) => s.workspace);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);

  return (
    <div style={{ padding: "24px 32px", maxWidth: "820px", display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={cardStyle}>
        <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "#f8fafc", margin: "0 0 6px" }}>
          Account &amp; Workspace
        </h3>
        <p style={{ fontSize: "0.84rem", color: "#94a3b8", margin: "0 0 18px" }}>
          Your uploaded papers, collections, and research history are private to your account.
        </p>

        {isAuthenticated && user ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <SettingRow label="Signed-in Email" value={user.email} />
            <SettingRow label="Workspace" value={workspace?.name || "Personal Workspace"} />
            <SettingRow label="Supported Uploads" value="PDF, DOCX, TXT" />
            <SettingRow label="Paper Discovery" value="arXiv Search (optional)" />
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", padding: "14px 16px", background: "#080c14", border: "1px solid #1e293b", borderRadius: "8px" }}>
            <span style={{ fontSize: "0.85rem", color: "#94a3b8" }}>
              Sign in to manage your workspace and private research library.
            </span>
            <button onClick={() => openAuthModal("login")} style={signInBtnStyle}>
              Sign In
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

const SettingRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", padding: "12px 16px", background: "#080c14", border: "1px solid #1e293b", borderRadius: "8px" }}>
    <span style={{ fontSize: "0.85rem", color: "#f8fafc", fontWeight: 500 }}>{label}</span>
    <span style={{ fontSize: "0.82rem", color: "#38bdf8" }}>{value}</span>
  </div>
);

const cardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "24px",
};

const signInBtnStyle: React.CSSProperties = {
  background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
  border: "1px solid rgba(56, 189, 248, 0.4)",
  borderRadius: "8px",
  color: "#ffffff",
  fontSize: "0.82rem",
  fontWeight: 600,
  padding: "8px 16px",
  cursor: "pointer",
};

export default SettingsPage;
