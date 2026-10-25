import React, { useState, useEffect } from "react";
import { NavLink } from "react-router-dom";
import { fetchCurrentProfile, removeStoredToken, type AuthResponse } from "../../api/auth";
import AuthModal from "../Common/AuthModal";

export const Sidebar: React.FC = () => {
  const [profile, setProfile] = useState<AuthResponse | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);

  useEffect(() => {
    fetchCurrentProfile().then((data) => {
      if (data) setProfile(data);
    });
  }, []);

  const handleSignOut = () => {
    removeStoredToken();
    setProfile(null);
    setIsProfileMenuOpen(false);
  };

  const displayName = profile?.user?.email?.split("@")[0] || "Naitik Gupta";
  const initialLetter = displayName.charAt(0).toUpperCase() || "N";

  return (
    <aside style={sidebarStyle}>
      {/* Decorative ambient blue wave glow in bottom-left */}
      <div style={ambientGlowStyle} />
      <div style={waveGraphicStyle} />

      {/* Brand Header */}
      <div style={brandHeaderStyle}>
        <div style={cubeLogoContainerStyle}>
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

      {/* Main Navigation */}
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
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
            <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
            <line x1="12" y1="22.08" x2="12" y2="12"></line>
          </svg>
          <span>Knowledge Explorer</span>
        </NavLink>

        <NavLink
          to="/evaluation"
          className="sidebar-nav-link"
          style={({ isActive }) => ({ ...navLinkStyle, ...(isActive ? activeNavLinkStyle : {}) })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="3" y1="9" x2="21" y2="9"></line>
            <line x1="9" y1="21" x2="9" y2="9"></line>
          </svg>
          <span>Evaluation Dashboard</span>
        </NavLink>

        <NavLink
          to="/automation"
          className="sidebar-nav-link"
          style={({ isActive }) => ({ ...navLinkStyle, ...(isActive ? activeNavLinkStyle : {}) })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
            <line x1="8" y1="21" x2="16" y2="21"></line>
            <line x1="12" y1="17" x2="12" y2="21"></line>
          </svg>
          <span>Automation Center</span>
        </NavLink>

        <NavLink
          to="/history"
          className="sidebar-nav-link"
          style={({ isActive }) => ({ ...navLinkStyle, ...(isActive ? activeNavLinkStyle : {}) })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="16" y1="13" x2="8" y2="13"></line>
            <line x1="16" y1="17" x2="8" y2="17"></line>
            <polyline points="10 9 9 9 8 9"></polyline>
          </svg>
          <span>Research History</span>
        </NavLink>
      </nav>

      {/* Bottom Section: Settings & User Profile */}
      <div style={bottomSectionStyle}>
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

        {/* User Profile Row */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
            style={userProfileBtnStyle}
          >
            <div style={avatarStyle}>{initialLetter}</div>
            <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
              <div style={userNameStyle}>{displayName}</div>
            </div>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ color: "#64748b", transition: "transform 0.2s ease", transform: isProfileMenuOpen ? "rotate(180deg)" : "none" }}
            >
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>

          {/* Profile Dropdown Popover */}
          {isProfileMenuOpen && (
            <div style={profileDropdownStyle}>
              {profile ? (
                <>
                  <div style={{ padding: "8px 12px", borderBottom: "1px solid #1e293b" }}>
                    <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "#f8fafc" }}>
                      {profile.user.email}
                    </div>
                    <div style={{ fontSize: "0.72rem", color: "#38bdf8", marginTop: "2px" }}>
                      {profile.workspace?.name || "Personal Workspace"}
                    </div>
                  </div>
                  <button
                    onClick={handleSignOut}
                    style={dropdownItemDestructiveStyle}
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => {
                      setIsAuthModalOpen(true);
                      setIsProfileMenuOpen(false);
                    }}
                    style={dropdownItemStyle}
                  >
                    Sign In / Register
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={(auth) => setProfile(auth)}
      />
    </aside>
  );
};

const sidebarStyle: React.CSSProperties = {
  width: "230px",
  minWidth: "230px",
  height: "100vh",
  background: "#09101D",
  borderRight: "1px solid #1e293b",
  display: "flex",
  flexDirection: "column",
  padding: "20px 14px",
  position: "sticky",
  top: 0,
  overflow: "hidden",
  userSelect: "none",
  zIndex: 10,
};

const ambientGlowStyle: React.CSSProperties = {
  position: "absolute",
  bottom: "-40px",
  left: "-40px",
  width: "260px",
  height: "260px",
  background: "radial-gradient(circle, rgba(37, 99, 235, 0.22) 0%, rgba(56, 189, 248, 0.08) 50%, transparent 75%)",
  pointerEvents: "none",
  zIndex: 0,
};

const waveGraphicStyle: React.CSSProperties = {
  position: "absolute",
  bottom: 0,
  left: 0,
  width: "100%",
  height: "160px",
  background: "radial-gradient(ellipse at bottom left, rgba(59, 130, 246, 0.18) 0%, transparent 65%)",
  pointerEvents: "none",
  zIndex: 0,
};

const brandHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  paddingBottom: "24px",
  position: "relative",
  zIndex: 1,
};

const cubeLogoContainerStyle: React.CSSProperties = {
  width: "36px",
  height: "36px",
  borderRadius: "10px",
  background: "linear-gradient(135deg, rgba(37, 99, 235, 0.25), rgba(56, 189, 248, 0.15))",
  border: "1px solid rgba(56, 189, 248, 0.4)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  boxShadow: "0 0 14px rgba(56, 189, 248, 0.2)",
};

const brandTitleStyle: React.CSSProperties = {
  fontSize: "1.02rem",
  fontWeight: 700,
  color: "#f8fafc",
  letterSpacing: "-0.01em",
  lineHeight: 1.2,
};

const brandTaglineStyle: React.CSSProperties = {
  fontSize: "0.68rem",
  color: "#64748b",
  letterSpacing: "0.02em",
  marginTop: "2px",
};

const navGroupStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "3px",
  position: "relative",
  zIndex: 1,
};

const navLinkStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "11px",
  padding: "9px 12px",
  borderRadius: "9px",
  fontSize: "0.85rem",
  fontWeight: 500,
  color: "#94a3b8",
  transition: "all 0.15s ease",
  textDecoration: "none",
};

const activeNavLinkStyle: React.CSSProperties = {
  color: "#ffffff",
  background: "#1d4ed8",
  fontWeight: 600,
  boxShadow: "0 2px 10px rgba(29, 78, 216, 0.4)",
};

const bottomSectionStyle: React.CSSProperties = {
  marginTop: "auto",
  display: "flex",
  flexDirection: "column",
  gap: "6px",
  position: "relative",
  zIndex: 1,
};

const userProfileBtnStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  padding: "8px 10px",
  borderRadius: "10px",
  background: "rgba(15, 23, 42, 0.6)",
  border: "1px solid #1e293b",
  cursor: "pointer",
  width: "100%",
  transition: "all 0.15s ease",
};

const avatarStyle: React.CSSProperties = {
  width: "28px",
  height: "28px",
  borderRadius: "50%",
  background: "#8b5cf6",
  color: "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: 700,
  fontSize: "0.8rem",
  flexShrink: 0,
};

const userNameStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  fontWeight: 600,
  color: "#f8fafc",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const profileDropdownStyle: React.CSSProperties = {
  position: "absolute",
  bottom: "calc(100% + 8px)",
  left: 0,
  width: "100%",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "4px",
  boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
  zIndex: 100,
};

const dropdownItemStyle: React.CSSProperties = {
  width: "100%",
  textAlign: "left",
  padding: "8px 12px",
  fontSize: "0.8rem",
  color: "#38bdf8",
  background: "transparent",
  border: "none",
  borderRadius: "6px",
  cursor: "pointer",
  fontWeight: 500,
};

const dropdownItemDestructiveStyle: React.CSSProperties = {
  width: "100%",
  textAlign: "left",
  padding: "8px 12px",
  fontSize: "0.8rem",
  color: "#f43f5e",
  background: "transparent",
  border: "none",
  borderRadius: "6px",
  cursor: "pointer",
  fontWeight: 500,
};

export default Sidebar;
