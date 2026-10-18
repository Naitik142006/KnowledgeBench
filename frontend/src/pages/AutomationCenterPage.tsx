import React, { useState } from "react";

interface ScheduleItem {
  id: string;
  topic: string;
  sources: string[];
  frequency: string;
  nextRun: string;
  lastRun: string;
  status: "Active" | "Paused";
}

const mockSchedules: ScheduleItem[] = [
  {
    id: "sch-1",
    topic: "AI Agents - Weekly Update",
    sources: ["brave", "arxiv", "wiki"],
    frequency: "Weekly",
    nextRun: "May 30, 2024 9:00 AM",
    lastRun: "May 23, 2024",
    status: "Active",
  },
  {
    id: "sch-2",
    topic: "LLM Safety Research",
    sources: ["arxiv", "wiki"],
    frequency: "Weekly",
    nextRun: "May 29, 2024 6:00 AM",
    lastRun: "May 22, 2024",
    status: "Active",
  },
  {
    id: "sch-3",
    topic: "Multimodal AI Advances",
    sources: ["brave", "arxiv", "wiki"],
    frequency: "Weekly",
    nextRun: "May 30, 2024 8:00 AM",
    lastRun: "May 23, 2024",
    status: "Active",
  },
  {
    id: "sch-4",
    topic: "New arXiv Papers (AI)",
    sources: ["arxiv"],
    frequency: "Daily",
    nextRun: "May 29, 2024 7:00 AM",
    lastRun: "May 28, 2024",
    status: "Active",
  },
  {
    id: "sch-5",
    topic: "Evaluate Knowledge Base",
    sources: ["brave", "wiki"],
    frequency: "Weekly",
    nextRun: "Jun 2, 2024 10:00 AM",
    lastRun: "May 26, 2024",
    status: "Active",
  },
];

export const AutomationCenterPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>("active");
  const [schedules] = useState<ScheduleItem[]>(mockSchedules);
  const [runningId, setRunningId] = useState<string | null>(null);

  const handleRunNow = (id: string) => {
    setRunningId(id);
    setTimeout(() => {
      setRunningId(null);
      alert("Job triggered successfully! Ingestion and evaluation enqueued.");
    }, 1000);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {/* Top Controls Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div className="pill-tab-group">
          {["Active Schedules", "Job History", "Change Alerts"].map((tab) => {
            const key = tab.toLowerCase().split(" ")[0];
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(key)}
                className={`pill-tab ${activeTab === key ? "active" : ""}`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        <button style={newScheduleBtnStyle}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          <span>New Schedule</span>
        </button>
      </div>

      {/* Schedules Table */}
      <div style={tableContainerStyle}>
        <table style={tableStyle}>
          <thead>
            <tr style={tableHeaderRowStyle}>
              <th style={thStyle}>Topic</th>
              <th style={thStyle}>Sources</th>
              <th style={thStyle}>Frequency</th>
              <th style={thStyle}>Next Run</th>
              <th style={thStyle}>Last Run</th>
              <th style={thStyle}>Status</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {schedules.map((item) => (
              <tr key={item.id} style={tableBodyRowStyle}>
                {/* Topic */}
                <td style={tdStyle}>
                  <div style={{ fontWeight: 600, color: "#f8fafc", fontSize: "0.86rem" }}>
                    {item.topic}
                  </div>
                </td>

                {/* Sources Badges */}
                <td style={tdStyle}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    {item.sources.includes("brave") && (
                      <span title="Brave Search" style={sourceBadge}>🌐</span>
                    )}
                    {item.sources.includes("arxiv") && (
                      <span title="arXiv Papers" style={sourceBadge}>📄</span>
                    )}
                    {item.sources.includes("wiki") && (
                      <span title="Wikipedia" style={sourceBadge}>W</span>
                    )}
                  </div>
                </td>

                {/* Frequency */}
                <td style={tdStyle}>
                  <span style={{ color: "#cbd5e1", fontSize: "0.82rem" }}>{item.frequency}</span>
                </td>

                {/* Next Run */}
                <td style={tdStyle}>
                  <span style={{ color: "#94a3b8", fontSize: "0.8rem" }}>{item.nextRun}</span>
                </td>

                {/* Last Run */}
                <td style={tdStyle}>
                  <span style={{ color: "#64748b", fontSize: "0.8rem" }}>{item.lastRun}</span>
                </td>

                {/* Status */}
                <td style={tdStyle}>
                  <span style={activeStatusBadgeStyle}>
                    <span style={{ width: "5px", height: "5px", borderRadius: "50%", background: "#10b981" }}></span>
                    <span>{item.status}</span>
                  </span>
                </td>

                {/* Actions */}
                <td style={{ ...tdStyle, textAlign: "right" }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                    <button
                      title="Run Now"
                      onClick={() => handleRunNow(item.id)}
                      style={actionBtnStyle}
                      disabled={runningId === item.id}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polygon points="5 3 19 12 5 21 5 3"></polygon>
                      </svg>
                    </button>
                    <button title="Edit" style={actionBtnStyle}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 20h9"></path>
                        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                      </svg>
                    </button>
                    <button title="Options" style={actionBtnStyle}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="1"></circle>
                        <circle cx="12" cy="5" r="1"></circle>
                        <circle cx="12" cy="19" r="1"></circle>
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* Styles */
const newScheduleBtnStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  background: "#2563eb",
  color: "#ffffff",
  border: "none",
  borderRadius: "8px",
  padding: "8px 16px",
  fontSize: "0.82rem",
  fontWeight: 600,
  cursor: "pointer",
  boxShadow: "0 2px 8px rgba(37, 99, 235, 0.4)",
};

const tableContainerStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  overflow: "hidden",
};

const tableStyle: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  textAlign: "left",
};

const tableHeaderRowStyle: React.CSSProperties = {
  borderBottom: "1px solid #1e293b",
  background: "rgba(15, 23, 42, 0.6)",
};

const thStyle: React.CSSProperties = {
  padding: "14px 20px",
  fontSize: "0.76rem",
  fontWeight: 600,
  color: "#94a3b8",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const tableBodyRowStyle: React.CSSProperties = {
  borderBottom: "1px solid #1e293b",
  transition: "background 0.15s ease",
};

const tdStyle: React.CSSProperties = {
  padding: "16px 20px",
  verticalAlign: "middle",
};

const sourceBadge: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: "22px",
  height: "22px",
  borderRadius: "50%",
  background: "#1e293b",
  fontSize: "0.72rem",
  color: "#cbd5e1",
  fontWeight: 700,
};

const activeStatusBadgeStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  background: "rgba(16, 185, 129, 0.12)",
  color: "#10b981",
  border: "1px solid rgba(16, 185, 129, 0.3)",
  borderRadius: "9999px",
  padding: "2px 10px",
  fontSize: "0.72rem",
  fontWeight: 600,
};

const actionBtnStyle: React.CSSProperties = {
  width: "28px",
  height: "28px",
  borderRadius: "6px",
  background: "#080c14",
  border: "1px solid #1e293b",
  color: "#94a3b8",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
};

export default AutomationCenterPage;
