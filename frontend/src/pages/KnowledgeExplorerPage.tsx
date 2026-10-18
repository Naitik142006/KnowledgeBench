import React from "react";

export const KnowledgeExplorerPage: React.FC = () => {
  return (
    <div>
      <div className="page-header">
        <h1>Knowledge Explorer</h1>
        <p>Inspect structured OKF concepts, provenance excerpts, and Git bundle versions.</p>
      </div>
      <div className="card">
        <p style={{ color: "var(--color-text-secondary)" }}>
          Screen 3: Open Knowledge Format concept graph, metadata inspector, and bundle history.
        </p>
      </div>
    </div>
  );
};

export default KnowledgeExplorerPage;
