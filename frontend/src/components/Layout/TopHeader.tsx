import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import {
  fetchCurrentProfile,
  loginUser,
  registerUser,
  demoLoginUser,
  removeStoredToken,
  type AuthResponse,
} from "../../api/auth";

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

  const [authProfile, setAuthProfile] = useState<AuthResponse | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");

  // Form states
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    fetchCurrentProfile().then((data) => {
      if (data) setAuthProfile(data);
    });
  }, []);

  const handleDemoLogin = async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const data = await demoLoginUser();
      setAuthProfile(data);
      setIsModalOpen(false);
    } catch (err: any) {
      setErrorMsg(err.response?.data?.detail || "Demo login failed");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsLoading(true);
      setErrorMsg(null);
      let data: AuthResponse;
      if (authMode === "login") {
        data = await loginUser(email, password);
      } else {
        data = await registerUser(email, password, workspaceName);
      }
      setAuthProfile(data);
      setIsModalOpen(false);
      setEmail("");
      setPassword("");
    } catch (err: any) {
      setErrorMsg(err.response?.data?.detail || "Authentication failed");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = () => {
    removeStoredToken();
    setAuthProfile(null);
    setIsUserMenuOpen(false);
  };

  const initialLetter = authProfile ? authProfile.user.email.charAt(0).toUpperCase() : "N";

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

        {/* User Avatar & Dropdown */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              if (authProfile) {
                setIsUserMenuOpen(!isUserMenuOpen);
              } else {
                setIsModalOpen(true);
              }
            }}
            className="motion-pressable"
            style={avatarBtnStyle}
            title={authProfile ? authProfile.user.email : "Click to sign in"}
          >
            {initialLetter}
          </button>

          {isUserMenuOpen && authProfile && (
            <div style={dropdownStyle} className="modal-animate-in">
              <div style={{ padding: "8px 12px", borderBottom: "1px solid #1e293b" }}>
                <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "#f8fafc" }}>
                  {authProfile.user.email}
                </div>
                <div style={{ fontSize: "0.72rem", color: "#38bdf8", marginTop: "2px" }}>
                  {authProfile.workspace.name}
                </div>
              </div>
              <button
                onClick={handleSignOut}
                className="motion-pressable"
                style={{
                  width: "100%",
                  textAlign: "left",
                  background: "transparent",
                  border: "none",
                  padding: "10px 12px",
                  color: "#f43f5e",
                  fontSize: "0.8rem",
                  cursor: "pointer",
                }}
              >
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>

      {/* AUTH MODAL */}
      {isModalOpen && createPortal(
        <div style={modalBackdropStyle} onClick={() => setIsModalOpen(false)}>
          <div
            style={modalContentStyle}
            className="modal-animate-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ margin: 0, fontSize: "1.1rem", color: "#f8fafc" }}>
                {authMode === "login" ? "Sign In to KnowledgeBench" : "Create Account"}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="motion-pressable"
                style={{ background: "transparent", border: "none", color: "#64748b", fontSize: "1.2rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            {/* Quick Demo Login Button */}
            <button onClick={handleDemoLogin} disabled={isLoading} className="motion-pressable" style={demoBtnStyle}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
              </svg>
              <span>1-Click Demo Login (naitik@example.com)</span>
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", margin: "16px 0" }}>
              <div style={{ flex: 1, height: "1px", background: "#1e293b" }}></div>
              <span style={{ fontSize: "0.72rem", color: "#64748b", textTransform: "uppercase" }}>or email</span>
              <div style={{ flex: 1, height: "1px", background: "#1e293b" }}></div>
            </div>

            {errorMsg && (
              <div style={{ background: "rgba(244, 63, 94, 0.15)", border: "1px solid rgba(244, 63, 94, 0.4)", borderRadius: "8px", padding: "10px", color: "#f43f5e", fontSize: "0.8rem", marginBottom: "12px" }}>
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmitAuth} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div>
                <label style={fieldLabelStyle}>Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="name@company.com"
                  style={inputFieldStyle}
                />
              </div>

              <div>
                <label style={fieldLabelStyle}>Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••"
                  style={inputFieldStyle}
                />
              </div>

              {authMode === "register" && (
                <div>
                  <label style={fieldLabelStyle}>Workspace Name</label>
                  <input
                    type="text"
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    placeholder="e.g. AI Research Lab"
                    style={inputFieldStyle}
                  />
                </div>
              )}

              <button type="submit" disabled={isLoading} className="motion-pressable" style={submitAuthBtnStyle}>
                {isLoading ? "Authenticating..." : authMode === "login" ? "Sign In" : "Register & Create"}
              </button>
            </form>

            <div style={{ textAlign: "center", marginTop: "14px" }}>
              <button
                type="button"
                onClick={() => setAuthMode(authMode === "login" ? "register" : "login")}
                style={{ background: "transparent", border: "none", color: "#38bdf8", fontSize: "0.8rem", cursor: "pointer" }}
              >
                {authMode === "login" ? "Don't have an account? Sign up" : "Already have an account? Sign in"}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </header>
  );
};

/* Styles */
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
  background: "transparent",
  border: "none",
  cursor: "pointer",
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

const avatarBtnStyle: React.CSSProperties = {
  width: "34px",
  height: "34px",
  borderRadius: "50%",
  background: "#8b5cf6",
  color: "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: 700,
  fontSize: "0.88rem",
  boxShadow: "0 2px 8px rgba(139, 92, 246, 0.4)",
  border: "none",
  cursor: "pointer",
};

const dropdownStyle: React.CSSProperties = {
  position: "absolute",
  right: 0,
  top: "42px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  width: "200px",
  boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
  zIndex: 100,
  overflow: "hidden",
};

const modalBackdropStyle: React.CSSProperties = {
  position: "fixed",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  width: "100vw",
  height: "100vh",
  background: "rgba(0, 0, 0, 0.78)",
  backdropFilter: "blur(6px)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 9999,
  padding: "20px",
  overflowY: "auto",
};

const modalContentStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "16px",
  padding: "24px 28px",
  width: "420px",
  maxWidth: "100%",
  maxHeight: "calc(100vh - 40px)",
  overflowY: "auto",
  boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.05)",
  margin: "auto",
  position: "relative",
};

const demoBtnStyle: React.CSSProperties = {
  width: "100%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "8px",
  background: "rgba(16, 185, 129, 0.15)",
  color: "#10b981",
  border: "1px solid rgba(16, 185, 129, 0.4)",
  borderRadius: "8px",
  padding: "10px",
  fontSize: "0.82rem",
  fontWeight: 600,
  cursor: "pointer",
  transition: "all 0.15s ease",
};

const fieldLabelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "0.74rem",
  fontWeight: 600,
  color: "#94a3b8",
  marginBottom: "5px",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const inputFieldStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "9px 12px",
  color: "#f8fafc",
  fontSize: "0.84rem",
  outline: "none",
};

const submitAuthBtnStyle: React.CSSProperties = {
  width: "100%",
  background: "#2563eb",
  color: "#ffffff",
  border: "none",
  borderRadius: "8px",
  padding: "10px",
  fontSize: "0.84rem",
  fontWeight: 600,
  cursor: "pointer",
  marginTop: "6px",
};

export default TopHeader;
