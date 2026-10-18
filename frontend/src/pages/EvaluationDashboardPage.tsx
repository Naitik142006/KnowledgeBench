import React from "react";

export const EvaluationDashboardPage: React.FC = () => {
  return (
    <div>
      <div className="page-header">
        <h1>Evaluation Dashboard</h1>
        <p>Benchmark dataset runs, win rates by category, latency, and regression alerts.</p>
      </div>
      <div className="card">
        <p style={{ color: "var(--color-text-secondary)" }}>
          Screen 4: Benchmark question evaluation runs, citation precision, and pipeline metric trends.
        </p>
      </div>
    </div>
  );
};

export default EvaluationDashboardPage;
