import React from "react";

export const ComparisonPage: React.FC = () => {
  return (
    <div>
      <div className="page-header">
        <h1>Pipeline Comparison</h1>
        <p>Side-by-side analysis, evidence differences, and winner selection rationale.</p>
      </div>
      <div className="card">
        <p style={{ color: "var(--color-text-secondary)" }}>
          Screen 2: Detailed side-by-side card evaluation, citation audit, and evidence threshold results.
        </p>
      </div>
    </div>
  );
};

export default ComparisonPage;
