import React from "react";

export const ResearchPage: React.FC = () => {
  return (
    <div>
      <div className="page-header">
        <h1>Research Engine</h1>
        <p>Live question answering across Traditional RAG, OKF, and Hybrid pipelines.</p>
      </div>
      <div className="card">
        <p style={{ color: "var(--color-text-secondary)" }}>
          Screen 1: Live research query input, source connector options, and real-time pipeline answers.
        </p>
        <div style={{ marginTop: "var(--space-4)", display: "flex", gap: "var(--space-2)" }}>
          <span className="badge badge-rag">RAG</span>
          <span className="badge badge-okf">OKF</span>
          <span className="badge badge-hybrid">Hybrid</span>
        </div>
      </div>
    </div>
  );
};

export default ResearchPage;
