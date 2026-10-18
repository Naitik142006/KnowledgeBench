import React from "react";
import { NavLink } from "react-router-dom";

interface NavItem {
  name: string;
  path: string;
  icon: string;
  badge?: string;
}

const navItems: NavItem[] = [
  { name: "Research", path: "/", icon: "🔍" },
  { name: "Pipeline Comparison", path: "/comparison", icon: "⚖️" },
  { name: "Knowledge Explorer", path: "/explorer", icon: "🧠" },
  { name: "Evaluation Dashboard", path: "/evaluation", icon: "📊" },
  { name: "Automation Center", path: "/automation", icon: "⚡" },
  { name: "Research History", path: "/history", icon: "📜" },
];

export const Sidebar: React.FC = () => {
  return (
    <aside style={sidebarStyle}>
      <div style={logoContainerStyle}>
        <div style={logoIconStyle}>KB</div>
        <div>
          <div style={logoTitleStyle}>KnowledgeBench</div>
          <div style={logoSubtitleStyle}>Tri-Pipeline AI Platform</div>
        </div>
      </div>

      <nav style={navStyle}>
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === "/"}
            style={({ isActive }) => ({
              ...linkStyle,
              ...(isActive ? activeLinkStyle : {}),
            })}
          >
            <span style={{ fontSize: "1.1rem" }}>{item.icon}</span>
            <span style={{ flex: 1 }}>{item.name}</span>
          </NavLink>
        ))}
      </nav>

      <div style={footerStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "var(--color-accent-emerald)", display: "inline-block" }}></span>
          <span>Core API: Ready</span>
        </div>
        <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "4px" }}>
          KnowledgeBench v0.1.0
        </div>
      </div>
    </aside>
  );
};

const sidebarStyle: React.CSSProperties = {
  width: "260px",
  background: "var(--color-bg-surface)",
  borderRight: "1px solid var(--color-border-subtle)",
  display: "flex",
  flexDirection: "column",
  padding: "var(--space-6) var(--space-4)",
  height: "100vh",
  position: "sticky",
  top: 0,
};

const logoContainerStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "var(--space-3)",
  paddingBottom: "var(--space-6)",
  borderBottom: "1px solid var(--color-border-subtle)",
  marginBottom: "var(--space-6)",
};

const logoIconStyle: React.CSSProperties = {
  width: "36px",
  height: "36px",
  borderRadius: "var(--radius-md)",
  background: "linear-gradient(135deg, var(--color-accent-blue), var(--color-accent-violet))",
  color: "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: 700,
  fontSize: "0.95rem",
};

const logoTitleStyle: React.CSSProperties = {
  fontWeight: 700,
  fontSize: "1.05rem",
  color: "var(--color-text-primary)",
  letterSpacing: "-0.01em",
};

const logoSubtitleStyle: React.CSSProperties = {
  fontSize: "0.75rem",
  color: "var(--color-text-secondary)",
};

const navStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "var(--space-1)",
  flex: 1,
};

const linkStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "var(--space-3)",
  padding: "var(--space-3) var(--space-3)",
  borderRadius: "var(--radius-md)",
  color: "var(--color-text-secondary)",
  fontSize: "0.9rem",
  fontWeight: 500,
  textDecoration: "none",
  transition: "all 0.15s ease",
};

const activeLinkStyle: React.CSSProperties = {
  color: "var(--color-text-primary)",
  background: "var(--color-bg-elevated)",
  borderLeft: "3px solid var(--color-accent-blue)",
  fontWeight: 600,
};

const footerStyle: React.CSSProperties = {
  paddingTop: "var(--space-4)",
  borderTop: "1px solid var(--color-border-subtle)",
};

export default Sidebar;
