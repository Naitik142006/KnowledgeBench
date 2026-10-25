import React, { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import {
  fetchCurrentProfile,
  type AuthResponse,
} from "../../api/auth";
import AuthModal from "../Common/AuthModal";

interface HeaderInfo {
  title: string;
  subtitle: string;
  searchPlaceholder: string;
}

const routeHeaders: Record<string, HeaderInfo> = {
  "/comparison": {
    title: "Pipeline Comparison",
    subtitle: "Compare Traditional RAG, OKF-Based, and Hybrid retrieval fairly",
    searchPlaceholder: "Filter pipelines, metrics...",
  },
  "/explorer": {
    title: "Knowledge Explorer",
    subtitle: "Browse source documents, structured OKF concepts, and provenance",
    searchPlaceholder: "Search concepts, sources...",
  },
  "/evaluation": {
    title: "Evaluation Dashboard",
    subtitle: "Track pipeline performance trends, correctness, win rates, and latency",
    searchPlaceholder: "Search benchmark questions...",
  },
  "/automation": {
    title: "Automation Center",
    subtitle: "Manage scheduled source refreshes, knowledge updates, and evaluations",
    searchPlaceholder: "Search schedules...",
  },
  "/history": {
    title: "Research History",
    subtitle: "Find and revisit previous research sessions and original answers",
    searchPlaceholder: "Filter historical questions...",
  },
  "/settings": {
    title: "Settings",
    subtitle: "Configure API integrations, model thresholds, and workspace preferences",
    searchPlaceholder: "Search settings...",
  },
};

export const TopHeader: React.FC = () => {
  const location = useLocation();

  // Research page has its own dedicated header matching the design mockup!
  if (location.pathname === "/") {
    return null;
  }

  const current = routeHeaders[location.pathname] || {
    title: "KnowledgeBench",
    subtitle: "Research. Compare. Trust.",
    searchPlaceholder: "Search...",
  };

  const [authProfile, setAuthProfile] = useState<AuthResponse | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    fetchCurrentProfile().then((data) => {
      if (data) setAuthProfile(data);
    });
  }, []);

  return (
    <header style={headerStyle}>
      <div>
        <h1 style={titleStyle}>{current.title}</h1>
        <p style={subtitleStyle}>{current.subtitle}</p>
      </div>

      <div style={actionsContainerStyle}>
        {/* Search Bar */}
        <div style={searchBoxStyle}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "#64748b" }}>
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="text"
            placeholder={current.searchPlaceholder}
            style={inputStyle}
          />
        </div>

        {/* User avatar indicator */}
        <button
          onClick={() => setIsModalOpen(true)}
          style={profileIndicatorBtnStyle}
          title={authProfile ? authProfile.user.email : "Sign in / Register"}
        >
          <div style={avatarCircleStyle}>
            {authProfile ? authProfile.user.email.charAt(0).toUpperCase() : "N"}
          </div>
        </button>
      </div>

      <AuthModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={(auth) => setAuthProfile(auth)}
      />
    </header>
  );
};

const headerStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "20px 32px 16px",
  background: "#080c14",
  borderBottom: "1px solid #1e293b",
};

const titleStyle: React.CSSProperties = {
  fontSize: "1.45rem",
  fontWeight: 700,
  color: "#f8fafc",
  margin: 0,
};

const subtitleStyle: React.CSSProperties = {
  fontSize: "0.85rem",
  color: "#94a3b8",
  margin: "4px 0 0 0",
};

const actionsContainerStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "12px",
};

const searchBoxStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "8px 12px",
  width: "240px",
};

const inputStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  color: "#f8fafc",
  fontSize: "0.82rem",
  width: "100%",
  outline: "none",
};

const profileIndicatorBtnStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  cursor: "pointer",
  padding: "2px",
};

const avatarCircleStyle: React.CSSProperties = {
  width: "32px",
  height: "32px",
  borderRadius: "50%",
  background: "#8b5cf6",
  color: "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: 700,
  fontSize: "0.82rem",
};

export default TopHeader;
