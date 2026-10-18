import React from "react";

export const AutomationCenterPage: React.FC = () => {
  return (
    <div>
      <div className="page-header">
        <h1>Automation Center</h1>
        <p>Manage scheduled source refreshes, Celery jobs, and incremental index updates.</p>
      </div>
      <div className="card">
        <p style={{ color: "var(--color-text-secondary)" }}>
          Screen 5: Cron schedule controls, run-now executions, and worker job history.
        </p>
      </div>
    </div>
  );
};

export default AutomationCenterPage;
