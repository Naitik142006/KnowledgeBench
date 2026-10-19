import React from "react";
import { NavLink } from "react-router-dom";

export const Sidebar: React.FC = () => {
  return (
    <aside style={sidebarStyle}>
      {/* Brand Header */}
      <div style={brandHeaderStyle}>
        <div style={cubeLogoStyle}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "#38bdf8" }}>
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
            <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
            <line x1="12" y1="22.08" x2="12" y2="12"></line>
          </svg>
        </div>
        <div>
          <div style={brandTitleStyle}>KnowledgeBench</div>
          <div style={brandTaglineStyle}>Research. Compare. Trust.</div>
        </div>
      </div>

      {/* Primary Navigation */}
      <nav style={navGroupStyle}>
        <NavLink
          to="/"
          end
          className="sidebar-nav-link"
          style={({ isActive }) => ({ ...navLinkStyle, ...(isActive ? activeNavLinkStyle : {}) })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <span>Research</span>
        </NavLink>

        <NavLink
          to="/comparison"
          className="sidebar-nav-link"
          style={({ isActive }) => ({ ...navLinkStyle, ...(isActive ? activeNavLinkStyle : {}) })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="3" width="6" height="18" rx="1"></rect>
            <rect x="10" y="8" width="6" height="13" rx="1"></rect>
            <rect x="18" y="5" width="6" height="16" rx="1"></rect>
          </svg>
          <span>Pipeline Comparison</span>
        </NavLink>

        <NavLink
          to="/explorer"
          className="sidebar-nav-link"
          style={({ isActive }) => ({ ...navLinkStyle, ...(isActive ? activeNavLinkStyle : {}) })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="18" cy="5" r="3"></circle>
            <circle cx="6" cy="12" r="3"></circle>
            <circle cx="18" cy="19" r="3"></circle>
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
          </svg>
          <span>Knowledge Explorer</span>
        </NavLink>

        <NavLink
          to="/evaluation"
          className="sidebar-nav-link"
          style={({ isActive }) => ({ ...navLinkStyle, ...(isActive ? activeNavLinkStyle : {}) })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="20" x2="18" y2="10"></line>
            <line x1="12" y1="20" x2="12" y2="4"></line>
            <line x1="6" y1="20" x2="6" y2="14"></line>
          </svg>
          <span>Evaluation Dashboard</span>
        </NavLink>

        <NavLink
          to="/automation"
          className="sidebar-nav-link"
          style={({ isActive }) => ({ ...navLinkStyle, ...(isActive ? activeNavLinkStyle : {}) })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <polyline points="12 6 12 12 16 14"></polyline>
          </svg>
          <span>Automation Center</span>
        </NavLink>
      </nav>

      <div style={dividerStyle}></div>

      {/* Secondary Navigation */}
      <nav style={navGroupStyle}>
        <NavLink
          to="/my-topics"
          className="sidebar-nav-link"
          style={({ isActive }) => ({ ...navLinkStyle, ...(isActive ? activeNavLinkStyle : {}) })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
          </svg>
          <span>My Topics</span>
        </NavLink>

        <NavLink
          to="/history"
          className="sidebar-nav-link"
          style={({ isActive }) => ({ ...navLinkStyle, ...(isActive ? activeNavLinkStyle : {}) })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
            <polyline points="17 21 17 13 7 13 7 21"></polyline>
            <polyline points="7 3 7 8 15 8"></polyline>
          </svg>
          <span>Saved Research</span>
        </NavLink>

        <NavLink
          to="/settings"
          className="sidebar-nav-link"
          style={({ isActive }) => ({ ...navLinkStyle, ...(isActive ? activeNavLinkStyle : {}) })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3"></circle>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
          </svg>
          <span>Settings</span>
        </NavLink>
      </nav>

      {/* User Profile Footer */}
      <div style={userProfileStyle}>
        <div style={avatarStyle}>N</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={userNameStyle}>Naitik Gupta</div>
          <div style={userEmailStyle}>naitik@example.com</div>
        </div>
      </div>
    </aside>
  );
};

const sidebarStyle: React.CSSProperties = {
  width: "240px",
  minWidth: "240px",
  height: "100vh",
  background: "#080c14",
  borderRight: "1px solid #1e293b",
  display: "flex",
  flexDirection: "column",
  padding: "20px 16px",
  position: "sticky",
  top: 0,
};

const brandHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "12px",
  paddingBottom: "24px",
};

const cubeLogoStyle: React.CSSProperties = {
  width: "36px",
  height: "36px",
  borderRadius: "10px",
  background: "linear-gradient(135deg, rgba(56, 189, 248, 0.2), rgba(37, 99, 235, 0.3))",
  border: "1px solid rgba(56, 189, 248, 0.4)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  boxShadow: "0 0 12px rgba(56, 189, 248, 0.2)",
};

const brandTitleStyle: React.CSSProperties = {
  fontSize: "1.05rem",
  fontWeight: 700,
  color: "#f8fafc",
  letterSpacing: "-0.01em",
};

const brandTaglineStyle: React.CSSProperties = {
  fontSize: "0.7rem",
  color: "#64748b",
  letterSpacing: "0.02em",
};

const navGroupStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
};

const navLinkStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "12px",
  padding: "9px 12px",
  borderRadius: "8px",
  fontSize: "0.85rem",
  fontWeight: 500,
  color: "#94a3b8",
  transition: "all 0.15s ease",
};

const activeNavLinkStyle: React.CSSProperties = {
  color: "#ffffff",
  background: "rgba(37, 99, 235, 0.8)",
  fontWeight: 600,
  boxShadow: "0 2px 10px rgba(37, 99, 235, 0.35)",
};

const dividerStyle: React.CSSProperties = {
  height: "1px",
  background: "#1e293b",
  margin: "18px 0",
};

const userProfileStyle: React.CSSProperties = {
  marginTop: "auto",
  paddingTop: "16px",
  borderTop: "1px solid #1e293b",
  display: "flex",
  alignItems: "center",
  gap: "10px",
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
  fontSize: "0.82rem",
};

const userNameStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  fontWeight: 600,
  color: "#f8fafc",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const userEmailStyle: React.CSSProperties = {
  fontSize: "0.72rem",
  color: "#64748b",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

export default Sidebar;
