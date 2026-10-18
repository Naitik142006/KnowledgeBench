import React from "react";
import { useLocation } from "react-router-dom";

interface HeaderInfo {
  title: string;
  subtitle: string;
  searchPlaceholder: string;
}

const routeHeaders: Record<string, HeaderInfo> = {
  "/": {
    title: "1. Research Screen",
    subtitle: "Ask a question and get the best-supported answer",
    searchPlaceholder: "Search your research...",
  },
  "/comparison": {
    title: "2. Pipeline Comparison Screen",
    subtitle: "Compare all three answers with evidence and evaluation metrics",
    searchPlaceholder: "Filter pipelines, metrics...",
  },
  "/explorer": {
    title: "4. Knowledge Explorer Screen",
    subtitle: "Browse sources, OKF concepts and relationships",
    searchPlaceholder: "Search concepts, sources...",
  },
  "/evaluation": {
    title: "5. Evaluation Dashboard",
    subtitle: "Track performance, trends and detailed metrics",
    searchPlaceholder: "Search benchmarks...",
  },
  "/automation": {
    title: "6. Automation Center",
    subtitle: "Schedule source refreshes and automatic evaluations",
    searchPlaceholder: "Search schedules...",
  },
  "/history": {
    title: "Research History",
    subtitle: "Browse and compare past research runs",
    searchPlaceholder: "Search historical questions...",
  },
};

export const TopHeader: React.FC = () => {
  const location = useLocation();
  const current = routeHeaders[location.pathname] || {
    title: "KnowledgeBench",
    subtitle: "Research. Compare. Trust.",
    searchPlaceholder: "Search...",
  };

  return (
    <header style={headerStyle}>
      <div>
        <h1 style={titleStyle}>{current.title}</h1>
        <p style={subtitleStyle}>{current.subtitle}</p>
      </div>

      <div style={actionsContainerStyle}>
        {/* Search Bar */}
        <div style={searchBoxStyle}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--color-text-muted)" }}>
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="text"
            placeholder={current.searchPlaceholder}
            style={inputStyle}
          />
        </div>

        {/* Notification Bell */}
        <button style={iconBtnStyle} title="Notifications">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
            <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
          </svg>
          <span style={dotStyle}></span>
        </button>

        {/* User Avatar */}
        <div style={avatarStyle}>
          N
        </div>
      </div>
    </header>
  );
};

const headerStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "var(--space-5) var(--space-8)",
  borderBottom: "1px solid var(--color-border-subtle)",
  background: "rgba(8, 12, 20, 0.85)",
  backdropFilter: "blur(12px)",
  position: "sticky",
  top: 0,
  zIndex: 40,
};

const titleStyle: React.CSSProperties = {
  fontSize: "1.25rem",
  fontWeight: 700,
  color: "var(--color-text-primary)",
  letterSpacing: "-0.01em",
};

const subtitleStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  color: "var(--color-text-secondary)",
  marginTop: "2px",
};

const actionsContainerStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "var(--space-4)",
};

const searchBoxStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "var(--space-2)",
  background: "var(--color-bg-surface)",
  border: "1px solid var(--color-border-subtle)",
  borderRadius: "var(--radius-full)",
  padding: "7px 14px",
  width: "260px",
  transition: "border-color 0.2s ease",
};

const inputStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  outline: "none",
  color: "var(--color-text-primary)",
  fontSize: "0.82rem",
  width: "100%",
};

const iconBtnStyle: React.CSSProperties = {
  position: "relative",
  color: "var(--color-text-secondary)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "8px",
  borderRadius: "var(--radius-full)",
  transition: "color 0.15s ease",
};

const dotStyle: React.CSSProperties = {
  position: "absolute",
  top: "6px",
  right: "6px",
  width: "7px",
  height: "7px",
  borderRadius: "50%",
  background: "#3b82f6",
  boxShadow: "0 0 6px #3b82f6",
};

const avatarStyle: React.CSSProperties = {
  width: "32px",
  height: "32px",
  borderRadius: "50%",
  background: "#8b5cf6",
  color: "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: 700,
  fontSize: "0.85rem",
  boxShadow: "0 2px 8px rgba(139, 92, 246, 0.4)",
};

export default TopHeader;
