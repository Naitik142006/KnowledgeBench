import React from "react";

export const ResearchHistoryPage: React.FC = () => {
  return (
    <div>
      <div className="page-header">
        <h1>Research History</h1>
        <p>Review past queries, inspect historical runs, and compare answers across time.</p>
      </div>
      <div className="card">
        <p style={{ color: "var(--color-text-secondary)" }}>
          Screen 6: Searchable past research requests, historical winners, and answer diffs.
        </p>
      </div>
    </div>
  );
};

export default ResearchHistoryPage;
