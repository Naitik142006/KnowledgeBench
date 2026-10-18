import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Sidebar from "./components/Layout/Sidebar";
import ResearchPage from "./pages/ResearchPage";
import ComparisonPage from "./pages/ComparisonPage";
import KnowledgeExplorerPage from "./pages/KnowledgeExplorerPage";
import EvaluationDashboardPage from "./pages/EvaluationDashboardPage";
import AutomationCenterPage from "./pages/AutomationCenterPage";
import ResearchHistoryPage from "./pages/ResearchHistoryPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <div className="app-container">
          <Sidebar />
          <main className="main-content">
            <Routes>
              <Route path="/" element={<ResearchPage />} />
              <Route path="/comparison" element={<ComparisonPage />} />
              <Route path="/explorer" element={<KnowledgeExplorerPage />} />
              <Route path="/evaluation" element={<EvaluationDashboardPage />} />
              <Route path="/automation" element={<AutomationCenterPage />} />
              <Route path="/history" element={<ResearchHistoryPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </QueryClientProvider>
  );
};

export default App;
