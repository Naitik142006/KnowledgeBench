import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Sidebar from "./components/Layout/Sidebar";
import TopHeader from "./components/Layout/TopHeader";
import ResearchPage from "./pages/ResearchPage";
import ComparisonPage from "./pages/ComparisonPage";
import KnowledgeExplorerPage from "./pages/KnowledgeExplorerPage";
import EvaluationDashboardPage from "./pages/EvaluationDashboardPage";
import AutomationCenterPage from "./pages/AutomationCenterPage";
import ResearchHistoryPage from "./pages/ResearchHistoryPage";
import MyTopicsPage from "./pages/MyTopicsPage";
import SettingsPage from "./pages/SettingsPage";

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
          <div className="main-wrapper">
            <TopHeader />
            <main className="main-content">
              <Routes>
                <Route path="/" element={<ResearchPage />} />
                <Route path="/comparison" element={<ComparisonPage />} />
                <Route path="/explorer" element={<KnowledgeExplorerPage />} />
                <Route path="/evaluation" element={<EvaluationDashboardPage />} />
                <Route path="/automation" element={<AutomationCenterPage />} />
                <Route path="/history" element={<ResearchHistoryPage />} />
                <Route path="/my-topics" element={<MyTopicsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </main>
          </div>
        </div>
      </BrowserRouter>
    </QueryClientProvider>
  );
};

export default App;
