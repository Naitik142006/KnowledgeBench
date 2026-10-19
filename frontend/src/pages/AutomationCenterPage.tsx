import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  fetchAutomationSummary,
  fetchSchedules,
  createSchedule,
  updateSchedule,
  deleteSchedule,
  triggerScheduleRunNow,
  fetchJobRuns,
  fetchAlerts,
  acknowledgeAlert,
  type ScheduleItem,
  type JobRunItem,
  type ChangeAlertItem,
  type AutomationSummary,
} from "../api/automation";


export const AutomationCenterPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"schedules" | "history" | "alerts">("schedules");
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [jobRuns, setJobRuns] = useState<JobRunItem[]>([]);
  const [alerts, setAlerts] = useState<ChangeAlertItem[]>([]);
  const [summary, setSummary] = useState<AutomationSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);

  // New Schedule Form state
  const [newName, setNewName] = useState("");
  const [newQuery, setNewQuery] = useState("");
  const [newFrequency, setNewFrequency] = useState("weekly");
  const [newSources, setNewSources] = useState<string[]>(["brave", "arxiv", "wiki"]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadAllData = async () => {
    try {
      setLoading(true);
      const [sumData, schData, runData, alertData] = await Promise.all([
        fetchAutomationSummary().catch(() => null),
        fetchSchedules().catch(() => []),
        fetchJobRuns(25).catch(() => []),
        fetchAlerts(25).catch(() => []),
      ]);
      if (sumData) setSummary(sumData);
      setSchedules(schData);
      setJobRuns(runData);
      setAlerts(alertData);
    } catch (err) {
      console.error("Failed to load automation data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, []);

  const handleRunNow = async (id: string) => {
    try {
      setRunningId(id);
      await triggerScheduleRunNow(id);
      // Wait briefly then refresh
      setTimeout(() => {
        loadAllData();
        setRunningId(null);
      }, 1500);
    } catch (err) {
      console.error("Error triggering schedule:", err);
      setRunningId(null);
    }
  };

  const handleToggleStatus = async (item: ScheduleItem) => {
    try {
      const updated = await updateSchedule(item.id, { is_active: !item.is_active });
      setSchedules((prev) => prev.map((s) => (s.id === item.id ? updated : s)));
    } catch (err) {
      console.error("Failed to update status:", err);
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this schedule?")) return;
    try {
      await deleteSchedule(id);
      setSchedules((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      console.error("Failed to delete schedule:", err);
    }
  };

  const handleAcknowledgeAlert = async (id: string) => {
    try {
      await acknowledgeAlert(id);
      setAlerts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, is_acknowledged: true } : a))
      );
    } catch (err) {
      console.error("Failed to acknowledge alert:", err);
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newQuery.trim()) return;
    try {
      setIsSubmitting(true);
      await createSchedule({
        name: newName.trim(),
        query: newQuery.trim(),
        frequency: newFrequency,
        sources: newSources,
      });
      setIsModalOpen(false);
      setNewName("");
      setNewQuery("");
      loadAllData();
    } catch (err) {
      console.error("Failed to create schedule:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleSourceSelection = (src: string) => {
    if (newSources.includes(src)) {
      if (newSources.length > 1) {
        setNewSources(newSources.filter((s) => s !== src));
      }
    } else {
      setNewSources([...newSources, src]);
    }
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return "Never";
    const d = new Date(isoString);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Top Metric Cards */}
      <div style={metricsGridStyle}>
        <div className="motion-card" style={metricCardStyle}>
          <div style={metricLabelStyle}>Active Schedules</div>
          <div style={metricValueStyle}>
            {summary ? summary.active_schedules : schedules.filter((s) => s.is_active).length}
            <span style={{ fontSize: "0.85rem", color: "#64748b", fontWeight: 400, marginLeft: "6px" }}>
              / {summary ? summary.total_schedules : schedules.length}
            </span>
          </div>
          <div style={{ fontSize: "0.74rem", color: "#10b981", marginTop: "4px" }}>
            Automated monitoring active
          </div>
        </div>

        <div className="motion-card" style={metricCardStyle}>
          <div style={metricLabelStyle}>Total Job Runs</div>
          <div style={metricValueStyle}>
            {summary ? summary.total_job_runs : jobRuns.length}
          </div>
          <div style={{ fontSize: "0.74rem", color: "#38bdf8", marginTop: "4px" }}>
            {summary ? summary.successful_runs : jobRuns.filter((r) => r.status === "completed").length} succeeded
          </div>
        </div>

        <div className="motion-card" style={metricCardStyle}>
          <div style={metricLabelStyle}>Sources Refreshed Today</div>
          <div style={metricValueStyle}>
            {summary ? summary.sources_refreshed_today : 0}
          </div>
          <div style={{ fontSize: "0.74rem", color: "#a855f7", marginTop: "4px" }}>
            SHA-256 hash verified
          </div>
        </div>

        <div className="motion-card" style={metricCardStyle}>
          <div style={metricLabelStyle}>Change Alerts</div>
          <div style={{ ...metricValueStyle, color: alerts.filter((a) => !a.is_acknowledged).length > 0 ? "#f43f5e" : "#10b981" }}>
            {alerts.filter((a) => !a.is_acknowledged).length}
          </div>
          <div style={{ fontSize: "0.74rem", color: "#94a3b8", marginTop: "4px" }}>
            Regression guardrails active
          </div>
        </div>
      </div>

      {/* Top Controls Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div className="pill-tab-group">
          <button
            onClick={() => setActiveTab("schedules")}
            className={`pill-tab ${activeTab === "schedules" ? "active" : ""} motion-pressable`}
          >
            Active Schedules ({schedules.length})
          </button>
          <button
            onClick={() => setActiveTab("history")}
            className={`pill-tab ${activeTab === "history" ? "active" : ""} motion-pressable`}
          >
            Job History ({jobRuns.length})
          </button>
          <button
            onClick={() => setActiveTab("alerts")}
            className={`pill-tab ${activeTab === "alerts" ? "active" : ""} motion-pressable`}
          >
            Change Alerts ({alerts.filter((a) => !a.is_acknowledged).length})
          </button>
        </div>

        <button onClick={() => setIsModalOpen(true)} className="motion-pressable" style={newScheduleBtnStyle}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          <span>New Schedule</span>
        </button>
      </div>

      {/* TAB 1: Schedules Table */}
      {activeTab === "schedules" && (
        <div className="motion-card" style={tableContainerStyle}>
          <table style={tableStyle}>
            <thead>
              <tr style={tableHeaderRowStyle}>
                <th style={thStyle}>Topic / Query</th>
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
                      {item.name}
                    </div>
                    <div style={{ fontSize: "0.74rem", color: "#64748b", marginTop: "2px", maxWidth: "340px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {item.query}
                    </div>
                  </td>

                  {/* Sources Badges */}
                  <td style={tdStyle}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      {item.sources.some((s) => s.includes("brave") || s.includes("web")) && (
                        <span title="Brave Web Search" style={sourceBadge}>🌐</span>
                      )}
                      {item.sources.some((s) => s.includes("arxiv")) && (
                        <span title="arXiv Papers" style={sourceBadge}>📄</span>
                      )}
                      {item.sources.some((s) => s.includes("wiki")) && (
                        <span title="Wikipedia" style={sourceBadge}>W</span>
                      )}
                    </div>
                  </td>

                  {/* Frequency */}
                  <td style={tdStyle}>
                    <span style={{ color: "#cbd5e1", fontSize: "0.82rem", textTransform: "capitalize" }}>
                      {item.frequency}
                    </span>
                  </td>

                  {/* Next Run */}
                  <td style={tdStyle}>
                    <span style={{ color: "#94a3b8", fontSize: "0.8rem" }}>
                      {formatDate(item.next_run_at)}
                    </span>
                  </td>

                  {/* Last Run */}
                  <td style={tdStyle}>
                    <span style={{ color: "#64748b", fontSize: "0.8rem" }}>
                      {formatDate(item.last_run_at)}
                    </span>
                  </td>

                  {/* Status Toggle */}
                  <td style={tdStyle}>
                    <button
                      onClick={() => handleToggleStatus(item)}
                      style={item.is_active ? activeStatusBadgeStyle : pausedStatusBadgeStyle}
                      title="Click to toggle status"
                    >
                      <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: item.is_active ? "#10b981" : "#94a3b8" }}></span>
                      <span>{item.is_active ? "Active" : "Paused"}</span>
                    </button>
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
                        {runningId === item.id ? (
                          <div className="spinner" style={{ width: "12px", height: "12px", borderWidth: "2px" }}></div>
                        ) : (
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polygon points="5 3 19 12 5 21 5 3"></polygon>
                          </svg>
                        )}
                      </button>
                      <button
                        title="Delete Schedule"
                        onClick={() => handleDeleteSchedule(item.id)}
                        style={{ ...actionBtnStyle, color: "#f43f5e" }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="3 6 5 6 21 6"></polyline>
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {schedules.length === 0 && !loading && (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: "40px", color: "#64748b" }}>
                    No automated schedules configured yet. Click "New Schedule" above to create one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: Job History */}
      {activeTab === "history" && (
        <div style={tableContainerStyle}>
          <table style={tableStyle}>
            <thead>
              <tr style={tableHeaderRowStyle}>
                <th style={thStyle}>Job Type / Schedule</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Sources Checked</th>
                <th style={thStyle}>Updated / Skipped</th>
                <th style={thStyle}>OKF Concepts</th>
                <th style={thStyle}>Duration</th>
                <th style={{ ...thStyle, textAlign: "right" }}>Started At</th>
              </tr>
            </thead>
            <tbody>
              {jobRuns.map((run) => (
                <tr key={run.id} style={tableBodyRowStyle}>
                  <td style={tdStyle}>
                    <div style={{ fontWeight: 600, color: "#f8fafc", fontSize: "0.85rem" }}>
                      {run.schedule_name || "Ad-hoc Run"}
                    </div>
                    <div style={{ fontSize: "0.72rem", color: "#64748b", textTransform: "capitalize" }}>
                      {run.job_type.replace("_", " ")}
                    </div>
                  </td>

                  <td style={tdStyle}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "2px 8px",
                        borderRadius: "9999px",
                        fontSize: "0.72rem",
                        fontWeight: 600,
                        background:
                          run.status === "completed"
                            ? "rgba(16, 185, 129, 0.12)"
                            : run.status === "running"
                            ? "rgba(56, 189, 248, 0.12)"
                            : "rgba(244, 63, 94, 0.12)",
                        color:
                          run.status === "completed"
                            ? "#10b981"
                            : run.status === "running"
                            ? "#38bdf8"
                            : "#f43f5e",
                        border: `1px solid ${
                          run.status === "completed"
                            ? "rgba(16, 185, 129, 0.3)"
                            : run.status === "running"
                            ? "rgba(56, 189, 248, 0.3)"
                            : "rgba(244, 63, 94, 0.3)"
                        }`,
                      }}
                    >
                      <span
                        style={{
                          width: "5px",
                          height: "5px",
                          borderRadius: "50%",
                          background:
                            run.status === "completed"
                              ? "#10b981"
                              : run.status === "running"
                              ? "#38bdf8"
                              : "#f43f5e",
                        }}
                      ></span>
                      <span style={{ textTransform: "capitalize" }}>{run.status}</span>
                    </span>
                  </td>

                  <td style={tdStyle}>
                    <span style={{ color: "#cbd5e1", fontSize: "0.82rem" }}>
                      {run.sources_checked} sources
                    </span>
                  </td>

                  <td style={tdStyle}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.78rem" }}>
                      <span style={{ color: "#10b981" }}>+{run.sources_updated} updated</span>
                      <span style={{ color: "#64748b" }}>•</span>
                      <span style={{ color: "#94a3b8" }}>{run.sources_skipped} unchanged</span>
                    </div>
                  </td>

                  <td style={tdStyle}>
                    <span style={{ color: "#a855f7", fontSize: "0.82rem", fontWeight: 600 }}>
                      +{run.concepts_extracted} nodes
                    </span>
                  </td>

                  <td style={tdStyle}>
                    <span style={{ color: "#94a3b8", fontSize: "0.8rem" }}>
                      {run.duration_ms ? `${(run.duration_ms / 1000).toFixed(1)}s` : "--"}
                    </span>
                  </td>

                  <td style={{ ...tdStyle, textAlign: "right" }}>
                    <span style={{ color: "#64748b", fontSize: "0.8rem" }}>
                      {formatDate(run.started_at)}
                    </span>
                  </td>
                </tr>
              ))}
              {jobRuns.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: "40px", color: "#64748b" }}>
                    No job runs recorded yet. Click "Run Now" on any schedule to trigger an automated indexing job.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: Change Alerts */}
      {activeTab === "alerts" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {alerts.map((alert) => (
            <div
              key={alert.id}
              style={{
                background: "#0d1527",
                border: `1px solid ${
                  alert.severity === "critical" || alert.severity === "high"
                    ? "rgba(244, 63, 94, 0.4)"
                    : "rgba(30, 41, 59, 1)"
                }`,
                borderRadius: "12px",
                padding: "16px 20px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                opacity: alert.is_acknowledged ? 0.6 : 1,
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: "14px" }}>
                <span
                  style={{
                    padding: "4px 8px",
                    borderRadius: "6px",
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    background:
                      alert.severity === "critical"
                        ? "rgba(244, 63, 94, 0.2)"
                        : alert.severity === "high"
                        ? "rgba(245, 158, 11, 0.2)"
                        : "rgba(56, 189, 248, 0.15)",
                    color:
                      alert.severity === "critical"
                        ? "#f43f5e"
                        : alert.severity === "high"
                        ? "#f59e0b"
                        : "#38bdf8",
                  }}
                >
                  {alert.severity}
                </span>

                <div>
                  <div style={{ fontWeight: 600, color: "#f8fafc", fontSize: "0.88rem" }}>
                    {alert.title}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: "4px" }}>
                    {alert.description}
                  </div>
                  <div style={{ fontSize: "0.72rem", color: "#64748b", marginTop: "6px" }}>
                    {formatDate(alert.created_at)} • Schedule: {alert.schedule_name || "General"}
                  </div>
                </div>
              </div>

              <div>
                {!alert.is_acknowledged ? (
                  <button
                    onClick={() => handleAcknowledgeAlert(alert.id)}
                    style={{
                      background: "#1e293b",
                      border: "1px solid #334155",
                      color: "#f8fafc",
                      borderRadius: "6px",
                      padding: "6px 12px",
                      fontSize: "0.76rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Acknowledge
                  </button>
                ) : (
                  <span style={{ fontSize: "0.76rem", color: "#10b981", fontWeight: 600 }}>
                    ✓ Acknowledged
                  </span>
                )}
              </div>
            </div>
          ))}
          {alerts.length === 0 && (
            <div style={{ textAlign: "center", padding: "40px", color: "#64748b", background: "#0d1527", borderRadius: "12px" }}>
              No regression or change alerts triggered. All pipelines are operating within performance thresholds.
            </div>
          )}
        </div>
      )}

      {/* NEW SCHEDULE MODAL */}
      {isModalOpen && createPortal(
        <div style={modalBackdropStyle} onClick={() => setIsModalOpen(false)}>
          <div className="modal-animate-in" style={modalContentStyle} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ margin: 0, fontSize: "1.1rem", color: "#f8fafc" }}>Create New Automated Schedule</h3>
              <button
                onClick={() => setIsModalOpen(false)}
                style={{ background: "transparent", border: "none", color: "#64748b", fontSize: "1.2rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSchedule} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div>
                <label style={fieldLabelStyle}>Schedule Name / Topic</label>
                <input
                  type="text"
                  placeholder="e.g. Quantum Computing Algorithm Advances"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={fieldLabelStyle}>Research Search Query</label>
                <textarea
                  placeholder="e.g. Surface codes fault tolerant quantum algorithms recent breakthroughs"
                  value={newQuery}
                  onChange={(e) => setNewQuery(e.target.value)}
                  required
                  rows={2}
                  style={{ ...inputStyle, resize: "vertical" }}
                />
              </div>

              <div>
                <label style={fieldLabelStyle}>Refresh Frequency</label>
                <select
                  value={newFrequency}
                  onChange={(e) => setNewFrequency(e.target.value)}
                  style={inputStyle}
                >
                  <option value="hourly">Hourly</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </div>

              <div>
                <label style={fieldLabelStyle}>Connectors to Query</label>
                <div style={{ display: "flex", gap: "10px", marginTop: "6px" }}>
                  {[
                    { id: "brave", label: "🌐 Brave Search" },
                    { id: "arxiv", label: "📄 arXiv Papers" },
                    { id: "wiki", label: "W Wikipedia" },
                  ].map((src) => (
                    <button
                      type="button"
                      key={src.id}
                      onClick={() => toggleSourceSelection(src.id)}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "8px",
                        fontSize: "0.78rem",
                        fontWeight: 600,
                        cursor: "pointer",
                        background: newSources.includes(src.id) ? "rgba(37, 99, 235, 0.25)" : "#080c14",
                        border: `1px solid ${newSources.includes(src.id) ? "#2563eb" : "#1e293b"}`,
                        color: newSources.includes(src.id) ? "#38bdf8" : "#94a3b8",
                      }}
                    >
                      {src.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "12px" }}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="motion-pressable"
                  style={{
                    background: "transparent",
                    border: "1px solid #1e293b",
                    color: "#cbd5e1",
                    borderRadius: "8px",
                    padding: "8px 16px",
                    fontSize: "0.82rem",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="motion-pressable"
                  style={{
                    background: "#2563eb",
                    border: "none",
                    color: "#ffffff",
                    borderRadius: "8px",
                    padding: "8px 18px",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {isSubmitting ? "Creating..." : "Create Schedule"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

/* Styles */
const metricsGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(4, 1fr)",
  gap: "16px",
};

const metricCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "12px",
  padding: "16px 20px",
  display: "flex",
  flexDirection: "column",
};

const metricLabelStyle: React.CSSProperties = {
  fontSize: "0.76rem",
  fontWeight: 600,
  color: "#94a3b8",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const metricValueStyle: React.CSSProperties = {
  fontSize: "1.5rem",
  fontWeight: 700,
  color: "#f8fafc",
  marginTop: "6px",
};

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
  padding: "3px 10px",
  fontSize: "0.72rem",
  fontWeight: 600,
  cursor: "pointer",
};

const pausedStatusBadgeStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  background: "rgba(148, 163, 184, 0.12)",
  color: "#94a3b8",
  border: "1px solid rgba(148, 163, 184, 0.3)",
  borderRadius: "9999px",
  padding: "3px 10px",
  fontSize: "0.72rem",
  fontWeight: 600,
  cursor: "pointer",
};

const actionBtnStyle: React.CSSProperties = {
  width: "30px",
  height: "30px",
  borderRadius: "6px",
  background: "#080c14",
  border: "1px solid #1e293b",
  color: "#94a3b8",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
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
  width: "520px",
  maxWidth: "100%",
  maxHeight: "calc(100vh - 40px)",
  overflowY: "auto",
  boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.05)",
  margin: "auto",
  position: "relative",
};

const fieldLabelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "0.76rem",
  fontWeight: 600,
  color: "#94a3b8",
  marginBottom: "6px",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "10px 14px",
  color: "#f8fafc",
  fontSize: "0.85rem",
  outline: "none",
};

export default AutomationCenterPage;
