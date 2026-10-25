import React, { useState } from "react";
import { createPortal } from "react-dom";
import {
  loginUser,
  registerUser,
  demoLoginUser,
  type AuthResponse,
} from "../../api/auth";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (profile: AuthResponse) => void;
  initialMode?: "login" | "register";
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialMode = "login",
}) => {
  const [authMode, setAuthMode] = useState<"login" | "register">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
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
      onSuccess(data);
      onClose();
      setEmail("");
      setPassword("");
    } catch (err: any) {
      setErrorMsg(err.response?.data?.detail || "Authentication failed. Please check credentials.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDemo = async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const data = await demoLoginUser();
      onSuccess(data);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.response?.data?.detail || "Demo login failed");
    } finally {
      setIsLoading(false);
    }
  };

  return createPortal(
    <div style={backdropStyle} onClick={onClose}>
      <div style={cardStyle} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
          <div>
            <h3 style={{ fontSize: "1.2rem", fontWeight: 700, color: "#f8fafc" }}>
              {authMode === "login" ? "Welcome Back" : "Create an Account"}
            </h3>
            <p style={{ fontSize: "0.82rem", color: "#94a3b8", marginTop: "4px" }}>
              {authMode === "login"
                ? "Sign in to access saved research and custom topics."
                : "Register for your KnowledgeBench research workspace."}
            </p>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.06)",
              border: "1px solid #1e293b",
              borderRadius: "8px",
              width: "32px",
              height: "32px",
              color: "#94a3b8",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            ✕
          </button>
        </div>

        {errorMsg && (
          <div style={errorBannerStyle}>
            {errorMsg}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {authMode === "register" && (
            <div>
              <label style={labelStyle}>Workspace Name</label>
              <input
                type="text"
                required
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                placeholder="e.g. AI Research Lab"
                style={inputStyle}
              />
            </div>
          )}

          <div>
            <label style={labelStyle}>Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              style={inputStyle}
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            style={primaryBtnStyle}
          >
            {isLoading
              ? "Authenticating..."
              : authMode === "login"
              ? "Sign In"
              : "Register Account"}
          </button>
        </form>

        <div style={{ margin: "16px 0", textAlign: "center", position: "relative" }}>
          <div style={{ borderBottom: "1px solid #1e293b" }} />
          <span style={dividerTextStyle}>or</span>
        </div>

        <button
          type="button"
          onClick={handleDemo}
          disabled={isLoading}
          style={demoBtnStyle}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "#38bdf8" }}>
            <polygon points="5 3 19 12 5 21 5 3"></polygon>
          </svg>
          Quick Demo Login (Naitik Gupta)
        </button>

        <div style={{ marginTop: "18px", textAlign: "center", fontSize: "0.82rem", color: "#94a3b8" }}>
          {authMode === "login" ? (
            <span>
              Don't have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setAuthMode("register");
                  setErrorMsg(null);
                }}
                style={linkBtnStyle}
              >
                Sign up
              </button>
            </span>
          ) : (
            <span>
              Already registered?{" "}
              <button
                type="button"
                onClick={() => {
                  setAuthMode("login");
                  setErrorMsg(null);
                }}
                style={linkBtnStyle}
              >
                Sign in
              </button>
            </span>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

const backdropStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(0, 0, 0, 0.75)",
  backdropFilter: "blur(6px)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 9999,
};

const cardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "16px",
  padding: "28px",
  width: "100%",
  maxWidth: "420px",
  boxShadow: "0 20px 40px rgba(0,0,0,0.6)",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "0.78rem",
  fontWeight: 600,
  color: "#94a3b8",
  marginBottom: "6px",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 14px",
  borderRadius: "8px",
  background: "#080c14",
  border: "1px solid #1e293b",
  color: "#f8fafc",
  fontSize: "0.85rem",
  outline: "none",
};

const primaryBtnStyle: React.CSSProperties = {
  width: "100%",
  padding: "11px",
  borderRadius: "8px",
  background: "#2563eb",
  color: "#ffffff",
  fontWeight: 600,
  fontSize: "0.88rem",
  marginTop: "4px",
  transition: "background 0.2s ease",
};

const dividerTextStyle: React.CSSProperties = {
  position: "absolute",
  top: "-10px",
  left: "50%",
  transform: "translateX(-50%)",
  background: "#0d1527",
  padding: "0 10px",
  color: "#64748b",
  fontSize: "0.76rem",
};

const demoBtnStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px",
  borderRadius: "8px",
  background: "rgba(56, 189, 248, 0.1)",
  border: "1px solid rgba(56, 189, 248, 0.25)",
  color: "#38bdf8",
  fontWeight: 600,
  fontSize: "0.82rem",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "8px",
};

const linkBtnStyle: React.CSSProperties = {
  color: "#38bdf8",
  fontWeight: 600,
  textDecoration: "underline",
  cursor: "pointer",
};

const errorBannerStyle: React.CSSProperties = {
  padding: "10px 14px",
  borderRadius: "8px",
  background: "rgba(239, 68, 68, 0.15)",
  border: "1px solid rgba(239, 68, 68, 0.3)",
  color: "#fca5a5",
  fontSize: "0.8rem",
  marginBottom: "16px",
};

export default AuthModal;
