import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { fetchSessions, deleteSession, fetchSessionDetail } from "../api/research";
import type { SessionSummary } from "../api/research";
import { useToast } from "../components/ui/ToastProvider";
import { useAuthStore } from "../store/useAuthStore";

function stripMarkdownPreview(raw: string): string {
  return (raw || "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`(.*?)`/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const ResearchHistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuthLoading = useAuthStore((s) => s.isLoading);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);

  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const data = await fetchSessions();
      setSessions(data);
    } catch (err) {
      console.error("Failed to load sessions:", err);
      showToast({ type: "error", title: "Error", message: "Failed to load research history" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthLoading) return;
    if (!isAuthenticated) {
      setSessions([]);
      setLoading(false);
      return;
    }
    loadHistory();
  }, [isAuthenticated, isAuthLoading]);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this research session?")) return;
    setDeletingId(id);
    try {
      await deleteSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      showToast({ type: "success", title: "Deleted", message: "Research session deleted" });
    } catch (err) {
      console.error("Failed to delete session:", err);
      showToast({ type: "error", title: "Error", message: "Failed to delete session" });
    } finally {
      setDeletingId(null);
    }
  };

  const handleExport = async (id: string, title: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const detail = await fetchSessionDetail(id);
      let md = `# Research Report: ${detail.title}\n*Conducted on KnowledgeBench*\n\n`;
      (detail.messages || []).forEach((msg) => {
        if (msg.role === "user") {
          md += `### User Query\n${msg.content}\n\n`;
        } else {
          md += `### Verified Answer\n${msg.content}\n\n`;
          if (msg.citations && msg.citations.length > 0) {
            md += `#### Citations & Evidence:\n`;
            msg.citations.forEach((c) => {
              md += `- **[${c.number}]** *${c.document_title}* (p. ${c.page_number})\n  > "${c.passage}"\n\n`;
            });
          }
        }
      });
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `research-session-${title.replace(/\s+/g, "_").slice(0, 30)}.md`;
      a.click();
      URL.revokeObjectURL(url);
      showToast({ type: "success", title: "Exported", message: "Session exported as Markdown" });
    } catch (err) {
      console.error("Failed to export session:", err);
      showToast({ type: "error", title: "Export Error", message: "Failed to export session" });
    }
  };

  const filtered = sessions.filter((s) =>
    s.title.toLowerCase().includes(search.toLowerCase()) ||
    s.answer_preview.toLowerCase().includes(search.toLowerCase())
  );

  if (!isAuthLoading && !isAuthenticated) {
    return (
      <div style={containerStyle}>
        <div style={{ ...emptyCardStyle, margin: "60px auto" }}>
          <div style={emptyIconStyle}>📜</div>
          <h3 style={{ fontSize: "1.1rem", fontWeight: 600, color: "#f8fafc", margin: "12px 0 6px" }}>
            Sign In to View Research History
          </h3>
          <p style={{ fontSize: "0.82rem", color: "#94a3b8", maxWidth: "420px", margin: "0 auto 20px" }}>
            Your saved conversations and citations are private to your account.
          </p>
          <button onClick={() => openAuthModal("login")} style={newResearchBtnStyle}>
            Sign In
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      {/* Compact Search & Actions Toolbar (title lives in TopHeader) */}
      <div style={headerStyle}>
        <input
          id="history-search"
          name="historySearch"
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search past research topics..."
          style={searchInputStyle}
        />
        <button
          onClick={() => navigate("/")}
          style={newResearchBtnStyle}
        >
          + New Query
        </button>
      </div>

      {/* Main Content List */}
      <div style={{ flex: 1, overflowY: "auto", padding: "24px 32px" }}>
        {loading ? (
          <div style={{ textAlign: "center", padding: "60px", color: "#64748b" }}>
            Loading research history...
          </div>
        ) : filtered.length === 0 ? (
          <div style={emptyCardStyle}>
            <div style={emptyIconStyle}>📜</div>
            <h3 style={{ fontSize: "1.1rem", fontWeight: 600, color: "#f8fafc", margin: "12px 0 6px" }}>
              No Research Sessions Found
            </h3>
            <p style={{ fontSize: "0.82rem", color: "#94a3b8", maxWidth: "440px", margin: "0 auto 20px" }}>
              {search
                ? "No past research questions match your query."
                : "You haven't conducted any research sessions yet. Head to the Research screen to ask questions."}
            </p>
            <button
              onClick={() => navigate("/")}
              style={newResearchBtnStyle}
            >
              Start Researching ➔
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {filtered.map((s) => (
              <motion.div
                key={s.id}
                whileHover={{ scale: 1.005 }}
                onClick={() => navigate(`/?session_id=${s.id}`)}
                style={sessionCardStyle}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", marginBottom: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
                    <span style={topicIconStyle}>🔍</span>
                    <h3 style={{ fontSize: "1.05rem", fontWeight: 700, color: "#f8fafc", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={s.title}>
                      {s.title}
                    </h3>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    {s.has_summary && (
                      <span
                        style={{
                          fontSize: "0.68rem",
                          fontWeight: 600,
                          color: "#c084fc",
                          background: "rgba(168, 85, 247, 0.12)",
                          border: "1px solid rgba(168, 85, 247, 0.25)",
                          borderRadius: "12px",
                          padding: "2px 8px",
                        }}
                        title="Long conversation has an automatic rolling summary"
                      >
                        Summary
                      </span>
                    )}
                    <span style={citationPillStyle}>
                      {s.citations_count} {s.citations_count === 1 ? "citation" : "citations"}
                    </span>
                    <span style={{ fontSize: "0.72rem", color: "#64748b" }}>
                      {new Date(s.created_at).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>

                <p style={previewTextStyle}>
                  {s.answer_preview
                    ? `${stripMarkdownPreview(s.answer_preview).replace(/(\.\.\.|…|\.)+$/g, "")}…`
                    : "No answer preview available."}
                </p>

                <div style={cardFooterStyle}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/?session_id=${s.id}`);
                      }}
                      style={reopenBtnStyle}
                    >
                      Reopen Session ➔
                    </button>
                    <button
                      onClick={(e) => handleExport(s.id, s.title, e)}
                      style={actionBtnStyle}
                      title="Download Markdown Report"
                    >
                      📥 Export
                    </button>
                  </div>

                  <button
                    onClick={(e) => handleDelete(s.id, e)}
                    disabled={deletingId === s.id}
                    style={deleteBtnStyle}
                    title="Delete Session"
                  >
                    {deletingId === s.id ? "Deleting..." : "🗑 Delete"}
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// Styles
const containerStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  height: "100%",
  background: "#080c14",
  overflow: "hidden",
};

const headerStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "12px 32px",
  borderBottom: "1px solid #1e293b",
};

const searchInputStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  color: "#f8fafc",
  fontSize: "0.82rem",
  padding: "8px 14px",
  outline: "none",
  width: "260px",
};

const newResearchBtnStyle: React.CSSProperties = {
  background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
  border: "1px solid rgba(56, 189, 248, 0.4)",
  borderRadius: "8px",
  color: "#ffffff",
  fontSize: "0.82rem",
  fontWeight: 600,
  padding: "8px 16px",
  cursor: "pointer",
  boxShadow: "0 2px 8px rgba(2, 132, 199, 0.3)",
};

const sessionCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "16px 20px",
  cursor: "pointer",
  transition: "all 0.15s ease",
  boxShadow: "0 2px 8px rgba(0, 0, 0, 0.2)",
};

const topicIconStyle: React.CSSProperties = {
  fontSize: "1rem",
};

const citationPillStyle: React.CSSProperties = {
  fontSize: "0.72rem",
  fontWeight: 600,
  color: "#38bdf8",
  background: "rgba(56, 189, 248, 0.1)",
  border: "1px solid rgba(56, 189, 248, 0.25)",
  borderRadius: "12px",
  padding: "2px 8px",
};

const previewTextStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  color: "#94a3b8",
  lineHeight: "1.5",
  margin: "6px 0 14px",
};

const cardFooterStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  paddingTop: "10px",
  borderTop: "1px solid #1e293b",
};

const reopenBtnStyle: React.CSSProperties = {
  background: "rgba(56, 189, 248, 0.15)",
  border: "1px solid rgba(56, 189, 248, 0.3)",
  borderRadius: "6px",
  color: "#38bdf8",
  fontSize: "0.75rem",
  fontWeight: 600,
  padding: "5px 10px",
  cursor: "pointer",
};

const actionBtnStyle: React.CSSProperties = {
  background: "rgba(255, 255, 255, 0.04)",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  color: "#94a3b8",
  fontSize: "0.75rem",
  padding: "5px 10px",
  cursor: "pointer",
};

const deleteBtnStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  color: "#f87171",
  fontSize: "0.75rem",
  cursor: "pointer",
  padding: "4px 8px",
};

const emptyCardStyle: React.CSSProperties = {
  textAlign: "center",
  padding: "60px 20px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "12px",
  maxWidth: "500px",
  margin: "40px auto",
};

const emptyIconStyle: React.CSSProperties = {
  fontSize: "2.5rem",
};

export default ResearchHistoryPage;
