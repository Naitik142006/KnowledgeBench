import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useAuthStore } from "../../store/useAuthStore";
import { modalBackdropVariants, modalContentVariants } from "../../animations/variants";

interface AuthModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  initialMode?: "login" | "register";
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen: propIsOpen,
  onClose: propOnClose,
  initialMode,
}) => {
  const storeIsOpen = useAuthStore((s) => s.isAuthModalOpen);
  const storeMode = useAuthStore((s) => s.authModalMode);
  const storeClose = useAuthStore((s) => s.closeAuthModal);
  const storeLogin = useAuthStore((s) => s.login);
  const storeRegister = useAuthStore((s) => s.register);
  const isModalOpen = propIsOpen !== undefined ? propIsOpen : storeIsOpen;
  const handleClose = propOnClose || storeClose;

  const [authMode, setAuthMode] = useState<"login" | "register">(
    initialMode || storeMode || "login"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const isBackdropMouseDownRef = React.useRef(false);

  useEffect(() => {
    if (storeMode) {
      setAuthMode(storeMode);
    }
  }, [storeMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsLoading(true);
      setErrorMsg(null);
      if (authMode === "login") {
        await storeLogin(email, password);
      } else {
        await storeRegister(email, password, workspaceName);
      }
      handleClose();
      setEmail("");
      setPassword("");
    } catch (err: any) {
      setErrorMsg(
        err.response?.data?.detail || "Authentication failed. Please check your credentials."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleBackdropMouseDown = (e: React.MouseEvent) => {
    isBackdropMouseDownRef.current = e.target === e.currentTarget;
  };

  const handleBackdropMouseUp = (e: React.MouseEvent) => {
    if (isBackdropMouseDownRef.current && e.target === e.currentTarget) {
      handleClose();
    }
    isBackdropMouseDownRef.current = false;
  };

  return createPortal(
    <AnimatePresence>
      {isModalOpen && (
        <motion.div
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          style={backdropStyle}
          onMouseDown={handleBackdropMouseDown}
          onMouseUp={handleBackdropMouseUp}
        >
          <motion.div
            variants={modalContentVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            style={cardStyle}
            onMouseDown={(e) => e.stopPropagation()}
            onMouseUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                marginBottom: "20px",
              }}
            >
              <div>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "3px 8px",
                    background: "rgba(56, 189, 248, 0.1)",
                    border: "1px solid rgba(56, 189, 248, 0.2)",
                    borderRadius: "12px",
                    fontSize: "0.72rem",
                    color: "#38bdf8",
                    marginBottom: "8px",
                    fontWeight: 600,
                  }}
                >
                  <span>🔐 Account & Workspace Access</span>
                </div>
                <h3 style={{ fontSize: "1.25rem", fontWeight: 700, color: "#f8fafc" }}>
                  {authMode === "login" ? "Sign In to Your Workspace" : "Create Research Account"}
                </h3>
                <p style={{ fontSize: "0.82rem", color: "#94a3b8", marginTop: "4px", lineHeight: 1.4 }}>
                  {authMode === "login"
                    ? "Sign in to manage your private papers, concept graphs, and research history."
                    : "Create an account to start saving and organizing your research."}
                </p>
              </div>
              <motion.button
                whileHover={{ scale: 1.1, backgroundColor: "rgba(255, 255, 255, 0.1)" }}
                whileTap={{ scale: 0.92 }}
                onClick={handleClose}
                aria-label="Close"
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
                  fontSize: "0.9rem",
                }}
              >
                ✕
              </motion.button>
            </div>

            {/* Guest Choice Info Notice */}
            <div style={guestNoticeBoxStyle}>
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ color: "#38bdf8", flexShrink: 0, marginTop: "1px" }}
              >
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="16" x2="12" y2="12"></line>
                <line x1="12" y1="8" x2="12.01" y2="8"></line>
              </svg>
              <span style={{ fontSize: "0.76rem", color: "#94a3b8", lineHeight: 1.4 }}>
                Sign in or create an account to upload papers, build private collections, explore
                connected concepts, and run cited research queries.
              </span>
            </div>

            {errorMsg && <div style={errorBannerStyle}>{errorMsg}</div>}

            {/* Mode Toggle Tabs */}
            <div style={tabsContainerStyle}>
              <button
                type="button"
                onClick={() => {
                  setAuthMode("login");
                  setErrorMsg(null);
                }}
                style={{
                  ...tabButtonStyle,
                  position: "relative",
                  color: authMode === "login" ? "#38bdf8" : "#94a3b8",
                }}
              >
                {authMode === "login" && (
                  <motion.div
                    layoutId="authModalTabIndicator"
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: "#1e293b",
                      borderRadius: "6px",
                      zIndex: 0,
                      boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
                    }}
                    transition={{ type: "spring", stiffness: 450, damping: 35 }}
                  />
                )}
                <span style={{ position: "relative", zIndex: 1 }}>Sign In</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAuthMode("register");
                  setErrorMsg(null);
                }}
                style={{
                  ...tabButtonStyle,
                  position: "relative",
                  color: authMode === "register" ? "#38bdf8" : "#94a3b8",
                }}
              >
                {authMode === "register" && (
                  <motion.div
                    layoutId="authModalTabIndicator"
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: "#1e293b",
                      borderRadius: "6px",
                      zIndex: 0,
                      boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
                    }}
                    transition={{ type: "spring", stiffness: 450, damping: 35 }}
                  />
                )}
                <span style={{ position: "relative", zIndex: 1 }}>Register Account</span>
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {authMode === "register" && (
                <div>
                  <label htmlFor="auth-workspace-name" style={labelStyle}>Workspace Name</label>
                  <input
                    id="auth-workspace-name"
                    name="workspaceName"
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
                <label htmlFor="auth-email" style={labelStyle}>Email Address</label>
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  style={inputStyle}
                />
              </div>

              <div>
                <label htmlFor="auth-password" style={labelStyle}>Password</label>
                <input
                  id="auth-password"
                  name="password"
                  type="password"
                  autoComplete={authMode === "login" ? "current-password" : "new-password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  style={inputStyle}
                />
              </div>

              <motion.button
                type="submit"
                disabled={isLoading}
                whileHover={{ scale: 1.015, boxShadow: "0 6px 20px rgba(2, 132, 199, 0.45)" }}
                whileTap={{ scale: 0.97 }}
                style={primaryBtnStyle}
              >
                {isLoading
                  ? "Authenticating..."
                  : authMode === "login"
                  ? "Sign In to Save Progress"
                  : "Create Account & Save Progress"}
              </motion.button>
            </form>

            {/* Continue as Guest Footer */}
            <div
              style={{
                marginTop: "16px",
                paddingTop: "14px",
                borderTop: "1px solid #1e293b",
                textAlign: "center",
              }}
            >
              <button
                type="button"
                onClick={handleClose}
                style={continueGuestBtnStyle}
              >
                Continue as Guest (Do Not Save Progress) →
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

const backdropStyle: React.CSSProperties = {
  position: "fixed",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  background: "rgba(3, 7, 18, 0.8)",
  backdropFilter: "blur(6px)",
  WebkitBackdropFilter: "blur(6px)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 9999,
  padding: "20px",
};

const cardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  width: "100%",
  maxWidth: "430px",
  padding: "24px",
  boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.7), 0 0 40px rgba(56, 189, 248, 0.08)",
  position: "relative",
};

const guestNoticeBoxStyle: React.CSSProperties = {
  display: "flex",
  gap: "10px",
  background: "rgba(15, 23, 42, 0.6)",
  border: "1px solid rgba(56, 189, 248, 0.15)",
  borderRadius: "8px",
  padding: "10px 12px",
  marginBottom: "16px",
};

const tabsContainerStyle: React.CSSProperties = {
  display: "flex",
  background: "rgba(15, 23, 42, 0.7)",
  padding: "3px",
  borderRadius: "8px",
  marginBottom: "16px",
  border: "1px solid #1e293b",
};

const tabButtonStyle: React.CSSProperties = {
  flex: 1,
  padding: "8px 0",
  background: "transparent",
  border: "none",
  borderRadius: "6px",
  fontSize: "0.82rem",
  fontWeight: 600,
  cursor: "pointer",
  transition: "color 0.15s ease",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "0.78rem",
  fontWeight: 600,
  color: "#cbd5e1",
  marginBottom: "5px",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  color: "#f8fafc",
  fontSize: "0.85rem",
  outline: "none",
  boxSizing: "border-box",
  transition: "border-color 0.18s ease, box-shadow 0.18s ease",
};

const primaryBtnStyle: React.CSSProperties = {
  marginTop: "6px",
  padding: "11px 16px",
  background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
  border: "1px solid rgba(56, 189, 248, 0.4)",
  borderRadius: "8px",
  color: "#ffffff",
  fontSize: "0.88rem",
  fontWeight: 600,
  cursor: "pointer",
  boxShadow: "0 4px 12px rgba(2, 132, 199, 0.3)",
};

const continueGuestBtnStyle: React.CSSProperties = {
  background: "none",
  border: "none",
  color: "#94a3b8",
  fontSize: "0.78rem",
  cursor: "pointer",
  textDecoration: "underline",
  padding: "4px",
};

const errorBannerStyle: React.CSSProperties = {
  padding: "10px 12px",
  background: "rgba(239, 68, 68, 0.12)",
  border: "1px solid rgba(239, 68, 68, 0.3)",
  borderRadius: "8px",
  color: "#f87171",
  fontSize: "0.8rem",
  marginBottom: "14px",
};

export default AuthModal;
