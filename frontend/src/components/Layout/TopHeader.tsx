import React, { useState, useRef, useEffect, useCallback } from "react";
import { useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useAuthStore } from "../../store/useAuthStore";
import { fetchDocuments, reprocessDocument } from "../../api/library";
import type { DocumentItem } from "../../api/library";
import { dropdownVariants } from "../../animations/variants";

interface HeaderInfo {
  title: string;
  subtitle: string;
}

const routeHeaders: Record<string, HeaderInfo> = {
  "/library": {
    title: "My Library",
    subtitle: "Build, organize, and monitor your persistent research knowledge base",
  },
  "/explorer": {
    title: "Knowledge Explorer",
    subtitle: "Explore connected concepts and relationships across your papers",
  },
  "/history": {
    title: "Research History",
    subtitle: "Revisit, inspect, and export past evidence-grounded research sessions",
  },
  "/settings": {
    title: "Settings",
    subtitle: "Manage your account and workspace information",
  },
};

export const TopHeader: React.FC = () => {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const logout = useAuthStore((s) => s.logout);

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isJobsOpen, setIsJobsOpen] = useState(false);
  const [docs, setDocs] = useState<DocumentItem[] | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const jobsRef = useRef<HTMLDivElement>(null);
  const loadGenRef = useRef(0);
  const currentUserId = user?.id ?? null;

  const loadDocs = useCallback(async () => {
    const reqGen = ++loadGenRef.current;
    if (!isAuthenticated || !currentUserId) {
      setDocs(null);
      return;
    }
    try {
      const data = await fetchDocuments();
      if (reqGen === loadGenRef.current) {
        setDocs(data);
      }
    } catch {
      if (reqGen === loadGenRef.current) {
        setDocs(null);
      }
    }
  }, [isAuthenticated, currentUserId]);

  useEffect(() => {
    setDocs(null);
    loadDocs();
    const onLibraryUpdated = () => {
      loadDocs();
    };
    window.addEventListener("kb:library-updated", onLibraryUpdated);
    return () => {
      loadGenRef.current += 1;
      window.removeEventListener("kb:library-updated", onLibraryUpdated);
    };
  }, [loadDocs, location.pathname]);

  // Poll every 5s only while background jobs are actively running
  useEffect(() => {
    if (!isAuthenticated || !docs) return;
    const hasActive = docs.some((d) => d.processing_status !== "ready" && d.processing_status !== "error");
    if (!hasActive) return;
    const id = window.setInterval(loadDocs, 5000);
    return () => window.clearInterval(id);
  }, [isAuthenticated, docs, loadDocs]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
      if (jobsRef.current && !jobsRef.current.contains(e.target as Node)) {
        setIsJobsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (location.pathname === "/") {
    return null;
  }

  const current = routeHeaders[location.pathname] || {
    title: "KnowledgeBench",
    subtitle: "Research. Ground. Explore.",
  };

  const readyDocs = docs?.filter((d) => d.processing_status === "ready") || [];
  const failedDocs = docs?.filter((d) => d.processing_status === "error") || [];
  const activeDocs = docs?.filter((d) => d.processing_status !== "ready" && d.processing_status !== "error") || [];

  const handleRetry = async (docId: string) => {
    setRetryingId(docId);
    try {
      await reprocessDocument(docId);
      await loadDocs();
    } finally {
      setRetryingId(null);
    }
  };

  const pillColor = activeDocs.length > 0 ? "#38bdf8" : failedDocs.length > 0 ? "#f43f5e" : readyDocs.length > 0 ? "#10b981" : "#94a3b8";
  const pillLabel =
    activeDocs.length > 0
      ? `Processing (${activeDocs.length})`
      : failedDocs.length > 0
        ? `${failedDocs.length} Failed`
        : readyDocs.length > 0
          ? `${readyDocs.length} Indexed`
          : "Library Empty";

  return (
    <header style={headerStyle}>
      <div>
        <h1 style={titleStyle}>{current.title}</h1>
        <p style={subtitleStyle}>{current.subtitle}</p>
      </div>

      <div style={actionsContainerStyle}>
        {/* Interactive Background Activity Pill */}
        {isAuthenticated && docs !== null && (
          <div style={{ position: "relative" }} ref={jobsRef}>
            <button
              onClick={() => setIsJobsOpen((v) => !v)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                background: `${pillColor}1a`,
                border: `1px solid ${pillColor}40`,
                padding: "5px 10px",
                borderRadius: "16px",
                fontSize: "0.74rem",
                color: pillColor,
                fontWeight: 600,
                cursor: "pointer",
              }}
              title="Inspect document processing activity"
            >
              <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: pillColor, display: "inline-block" }} />
              <span>{pillLabel}</span>
            </button>

            <AnimatePresence>
              {isJobsOpen && (
                <motion.div
                  variants={dropdownVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  style={jobsPopoverStyle}
                >
                  <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#f8fafc", marginBottom: "8px" }}>
                    Ingestion Activity
                  </div>
                  <div style={{ fontSize: "0.72rem", color: "#94a3b8", marginBottom: "10px" }}>
                    {readyDocs.length} ready · {activeDocs.length} active · {failedDocs.length} failed
                  </div>

                  {activeDocs.length === 0 && failedDocs.length === 0 ? (
                    <div style={{ fontSize: "0.74rem", color: "#64748b", padding: "6px 0" }}>
                      No active or failed jobs.
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "220px", overflowY: "auto" }}>
                      {activeDocs.map((d) => (
                        <div key={d.id} style={jobItemStyle}>
                          <div style={{ fontSize: "0.74rem", color: "#f8fafc", fontWeight: 600 }}>{d.title}</div>
                          <div style={{ fontSize: "0.7rem", color: "#38bdf8" }}>
                            Stage: {d.processing_status.replace(/_/g, " ")}
                          </div>
                        </div>
                      ))}
                      {failedDocs.map((d) => (
                        <div key={d.id} style={jobItemStyle}>
                          <div style={{ fontSize: "0.74rem", color: "#f8fafc", fontWeight: 600 }}>{d.title}</div>
                          <div style={{ fontSize: "0.68rem", color: "#fda4af", marginBottom: "4px" }}>
                            {d.error_message || "Processing failed"}
                          </div>
                          <button
                            onClick={() => handleRetry(d.id)}
                            disabled={retryingId === d.id}
                            style={retryBtnStyle}
                          >
                            {retryingId === d.id ? "Retrying..." : "Retry"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Auth / Guest Status */}
        {isAuthenticated && user ? (
          <div style={{ position: "relative" }} ref={menuRef}>
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              style={profileIndicatorBtnStyle}
              title={user.email}
            >
              <div style={avatarCircleStyle}>
                {user.email.charAt(0).toUpperCase()}
              </div>
            </motion.button>

            <AnimatePresence>
              {isMenuOpen && (
                <motion.div
                  variants={dropdownVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  style={profileDropdownStyle}
                >
                  <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "#f8fafc" }}>
                    {user.email}
                  </div>
                  <div style={{ fontSize: "0.72rem", color: "#38bdf8", marginTop: "2px", marginBottom: "8px" }}>
                    ✓ Progress Saved
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      logout();
                      setIsMenuOpen(false);
                    }}
                    style={signOutBtnStyle}
                  >
                    Sign Out
                  </motion.button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={guestBadgeStyle}>Guest (Not saved)</div>
            <motion.button
              whileHover={{ scale: 1.02, boxShadow: "0 4px 12px rgba(2, 132, 199, 0.45)" }}
              whileTap={{ scale: 0.96 }}
              onClick={() => openAuthModal("login")}
              style={signInBtnStyle}
            >
              <span>Sign In</span>
            </motion.button>
          </div>
        )}
      </div>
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

const jobsPopoverStyle: React.CSSProperties = {
  position: "absolute",
  top: "100%",
  right: 0,
  marginTop: "8px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "12px 14px",
  minWidth: "260px",
  zIndex: 100,
  boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
};

const jobItemStyle: React.CSSProperties = {
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  padding: "8px 10px",
};

const retryBtnStyle: React.CSSProperties = {
  background: "rgba(56, 189, 248, 0.15)",
  border: "1px solid rgba(56, 189, 248, 0.35)",
  borderRadius: "4px",
  color: "#38bdf8",
  fontSize: "0.7rem",
  fontWeight: 600,
  padding: "3px 8px",
  cursor: "pointer",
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

const profileDropdownStyle: React.CSSProperties = {
  position: "absolute",
  top: "100%",
  right: 0,
  marginTop: "8px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "10px 14px",
  minWidth: "200px",
  zIndex: 100,
  boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
};

const signOutBtnStyle: React.CSSProperties = {
  width: "100%",
  padding: "6px 10px",
  background: "rgba(239, 68, 68, 0.12)",
  border: "1px solid rgba(239, 68, 68, 0.3)",
  borderRadius: "6px",
  color: "#f87171",
  fontSize: "0.78rem",
  cursor: "pointer",
};

const guestBadgeStyle: React.CSSProperties = {
  fontSize: "0.72rem",
  color: "#94a3b8",
  background: "rgba(255, 255, 255, 0.04)",
  border: "1px solid #1e293b",
  padding: "4px 8px",
  borderRadius: "6px",
};

const signInBtnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  padding: "6px 14px",
  background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
  border: "1px solid rgba(56, 189, 248, 0.4)",
  borderRadius: "8px",
  color: "#ffffff",
  fontSize: "0.82rem",
  fontWeight: 600,
  cursor: "pointer",
  boxShadow: "0 2px 8px rgba(2, 132, 199, 0.3)",
};

export default TopHeader;
