import React, { useState, useEffect, useRef } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useAuthStore } from "../../store/useAuthStore";
import { dropdownVariants } from "../../animations/variants";

interface NavItemConfig {
  to: string;
  label: string;
  end?: boolean;
  icon: (active: boolean) => React.ReactNode;
}

const navItems: NavItemConfig[] = [
  {
    to: "/",
    label: "Research",
    end: true,
    icon: (active) => (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke={active ? "#38bdf8" : "currentColor"}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="11" cy="11" r="8"></circle>
        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
      </svg>
    ),
  },
  {
    to: "/library",
    label: "My Library",
    icon: (active) => (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke={active ? "#38bdf8" : "currentColor"}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
      </svg>
    ),
  },
  {
    to: "/explorer",
    label: "Knowledge Explorer",
    icon: (active) => (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke={active ? "#38bdf8" : "currentColor"}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
        <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
        <line x1="12" y1="22.08" x2="12" y2="12"></line>
      </svg>
    ),
  },
  {
    to: "/history",
    label: "Research History",
    icon: (active) => (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke={active ? "#38bdf8" : "currentColor"}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
        <polyline points="14 2 14 8 20 8"></polyline>
        <line x1="16" y1="13" x2="8" y2="13"></line>
        <line x1="16" y1="17" x2="8" y2="17"></line>
        <polyline points="10 9 9 9 8 9"></polyline>
      </svg>
    ),
  },
];

export const Sidebar: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const workspace = useAuthStore((s) => s.workspace);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const logout = useAuthStore((s) => s.logout);
  const location = useLocation();

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSignOut = () => {
    logout();
    setIsProfileMenuOpen(false);
  };

  const displayName = isAuthenticated && user ? user.email.split("@")[0] : "Guest Explorer";
  const initialLetter = isAuthenticated && user ? user.email.charAt(0).toUpperCase() : "G";

  return (
    <aside style={sidebarStyle}>
      {/* Decorative ambient blue wave glow in bottom-left */}
      <div style={ambientGlowStyle} />
      <div style={waveGraphicStyle} />

      {/* Brand Header */}
      <div style={brandHeaderStyle}>
        <motion.div
          whileHover={{ scale: 1.05, rotate: 3 }}
          whileTap={{ scale: 0.95 }}
          style={cubeLogoContainerStyle}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ color: "#38bdf8" }}
          >
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
            <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
            <line x1="12" y1="22.08" x2="12" y2="12"></line>
          </svg>
        </motion.div>
        <div>
          <div style={brandTitleStyle}>KnowledgeBench</div>
          <div style={brandTaglineStyle}>Research. Ground. Explore.</div>
        </div>
      </div>

      {/* Main Navigation */}
      <nav style={navGroupStyle}>
        {navItems.map((item) => {
          const isItemActive = item.end
            ? location.pathname === item.to
            : location.pathname.startsWith(item.to);

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className="sidebar-nav-link"
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                gap: "11px",
                padding: "9px 12px",
                borderRadius: "9px",
                fontSize: "0.85rem",
                fontWeight: isItemActive ? 600 : 500,
                color: isItemActive ? "#ffffff" : "#94a3b8",
                textDecoration: "none",
                transition: "color 0.15s ease",
              }}
            >
              {isItemActive && (
                <motion.div
                  layoutId="sidebarActivePill"
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: "9px",
                    background: "linear-gradient(135deg, rgba(29, 78, 216, 0.95), rgba(37, 99, 235, 0.85))",
                    border: "1px solid rgba(56, 189, 248, 0.35)",
                    boxShadow: "0 2px 12px rgba(29, 78, 216, 0.4), inset 0 1px 1px rgba(255, 255, 255, 0.15)",
                    zIndex: 0,
                  }}
                  transition={{
                    type: "spring",
                    stiffness: 420,
                    damping: 32,
                  }}
                />
              )}

              <span
                style={{
                  position: "relative",
                  zIndex: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {item.icon(isItemActive)}
              </span>

              <span
                style={{
                  position: "relative",
                  zIndex: 1,
                  letterSpacing: "0.01em",
                }}
              >
                {item.label}
              </span>
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom Section: Settings & User Profile */}
      <div style={bottomSectionStyle}>
        <NavLink
          to="/settings"
          className="sidebar-nav-link"
          style={({ isActive }) => ({
            position: "relative",
            display: "flex",
            alignItems: "center",
            gap: "11px",
            padding: "9px 12px",
            borderRadius: "9px",
            fontSize: "0.85rem",
            fontWeight: isActive ? 600 : 500,
            color: isActive ? "#ffffff" : "#94a3b8",
            textDecoration: "none",
            transition: "color 0.15s ease",
          })}
        >
          {location.pathname === "/settings" && (
            <motion.div
              layoutId="sidebarActivePill"
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: "9px",
                background: "linear-gradient(135deg, rgba(29, 78, 216, 0.95), rgba(37, 99, 235, 0.85))",
                border: "1px solid rgba(56, 189, 248, 0.35)",
                boxShadow: "0 2px 12px rgba(29, 78, 216, 0.4)",
                zIndex: 0,
              }}
              transition={{
                type: "spring",
                stiffness: 420,
                damping: 32,
              }}
            />
          )}
          <span style={{ position: "relative", zIndex: 1, display: "flex", alignItems: "center" }}>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke={location.pathname === "/settings" ? "#38bdf8" : "currentColor"}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>
          </span>
          <span style={{ position: "relative", zIndex: 1 }}>Settings</span>
        </NavLink>

        {/* User Profile Row */}
        <div style={{ position: "relative" }} ref={profileMenuRef}>
          <motion.button
            whileTap={{ scale: 0.98 }}
            onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
            style={{
              ...userProfileBtnStyle,
              borderColor: isAuthenticated ? "rgba(56, 189, 248, 0.25)" : "#1e293b",
            }}
          >
            <div
              style={{
                ...avatarStyle,
                background: isAuthenticated
                  ? "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)"
                  : "#1e293b",
                color: isAuthenticated ? "#ffffff" : "#94a3b8",
              }}
            >
              {initialLetter}
            </div>
            <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
              <div style={userNameStyle}>{displayName}</div>
              <div
                style={{
                  fontSize: "0.68rem",
                  color: isAuthenticated ? "#38bdf8" : "#64748b",
                  marginTop: "1px",
                }}
              >
                {isAuthenticated ? workspace?.name || "Workspace Active" : "Progress not saved"}
              </div>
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
              style={{
                color: "#64748b",
                transition: "transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
                transform: isProfileMenuOpen ? "rotate(180deg)" : "none",
              }}
            >
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </motion.button>

          {/* Profile Dropdown Popover with AnimatePresence */}
          <AnimatePresence>
            {isProfileMenuOpen && (
              <motion.div
                variants={dropdownVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                style={profileDropdownStyle}
              >
                {isAuthenticated && user ? (
                  <>
                    <div style={{ padding: "10px 12px", borderBottom: "1px solid #1e293b" }}>
                      <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "#f8fafc" }}>
                        {user.email}
                      </div>
                      <div style={{ fontSize: "0.72rem", color: "#38bdf8", marginTop: "2px" }}>
                        ✓ {workspace?.name || "Personal Workspace"} (Saving Enabled)
                      </div>
                    </div>
                    <button
                      onClick={handleSignOut}
                      className="motion-pressable"
                      style={dropdownItemDestructiveStyle}
                    >
                      Sign Out
                    </button>
                  </>
                ) : (
                  <div style={{ padding: "10px 12px" }}>
                    <div
                      style={{
                        fontSize: "0.78rem",
                        fontWeight: 600,
                        color: "#f8fafc",
                        marginBottom: "4px",
                      }}
                    >
                      Guest Mode
                    </div>
                    <div
                      style={{
                        fontSize: "0.72rem",
                        color: "#94a3b8",
                        lineHeight: 1.35,
                        marginBottom: "10px",
                      }}
                    >
                      Sign in to upload papers, explore your private knowledge graph, and run cited
                      research queries.
                    </div>
                    <button
                      onClick={() => {
                        openAuthModal("login");
                        setIsProfileMenuOpen(false);
                      }}
                      className="motion-pressable"
                      style={{
                        ...dropdownItemStyle,
                        background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
                        color: "#ffffff",
                        borderRadius: "6px",
                        fontWeight: 600,
                        justifyContent: "center",
                        textAlign: "center",
                        padding: "8px 10px",
                      }}
                    >
                      🔑 Sign In / Register
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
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
  background:
    "radial-gradient(circle, rgba(37, 99, 235, 0.22) 0%, rgba(56, 189, 248, 0.08) 50%, transparent 75%)",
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
  cursor: "pointer",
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
