import React, { Suspense, lazy, useEffect, useRef } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import Sidebar from "./components/Layout/Sidebar";
import TopHeader from "./components/Layout/TopHeader";

const ResearchPage = lazy(() => import("./pages/ResearchPage"));
const LibraryPage = lazy(() => import("./pages/LibraryPage"));
const KnowledgeExplorerPage = lazy(() => import("./pages/KnowledgeExplorerPage"));
const ResearchHistoryPage = lazy(() => import("./pages/ResearchHistoryPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));

const RouteFallback: React.FC = () => (
  <div style={{ padding: "48px 32px", textAlign: "center", color: "#64748b", fontSize: "0.85rem" }}>
    Loading...
  </div>
);

import { useAuthStore } from "./store/useAuthStore";
import AuthModal from "./components/Common/AuthModal";
import { ToastProvider } from "./components/ui/ToastProvider";
import PageTransition from "./components/animations/PageTransition";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const AnimatedRoutes: React.FC = () => {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait" initial={false}>
      <Suspense fallback={<RouteFallback />}>
        <Routes location={location} key={location.pathname}>
          <Route
            path="/"
            element={
              <PageTransition>
                <ResearchPage />
              </PageTransition>
            }
          />
          <Route
            path="/library"
            element={
              <PageTransition>
                <LibraryPage />
              </PageTransition>
            }
          />
          <Route
            path="/explorer"
            element={
              <PageTransition>
                <KnowledgeExplorerPage />
              </PageTransition>
            }
          />
          <Route
            path="/history"
            element={
              <PageTransition>
                <ResearchHistoryPage />
              </PageTransition>
            }
          />
          <Route
            path="/settings"
            element={
              <PageTransition>
                <SettingsPage />
              </PageTransition>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AnimatePresence>
  );
};

export const App: React.FC = () => {
  const isAuthModalOpen = useAuthStore((s) => s.isAuthModalOpen);
  const closeAuthModal = useAuthStore((s) => s.closeAuthModal);
  const initAuth = useAuthStore((s) => s.initAuth);
  const authStartedRef = useRef(false);

  useEffect(() => {
    if (authStartedRef.current) return;
    authStartedRef.current = true;
    initAuth();
  }, [initAuth]);

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <div
            style={{
              display: "flex",
              width: "100vw",
              height: "100vh",
              overflow: "hidden",
              background: "#080c14",
              color: "#f8fafc",
              fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif",
            }}
          >
            {/* Ambient Background Glow Effect */}
            <div
              style={{
                position: "fixed",
                bottom: "-10%",
                left: "-5%",
                width: "450px",
                height: "450px",
                borderRadius: "50%",
                background: "radial-gradient(circle, rgba(56, 189, 248, 0.04) 0%, rgba(13, 21, 39, 0) 70%)",
                pointerEvents: "none",
                zIndex: 0,
              }}
            />
            <div
              style={{
                position: "fixed",
                top: "-10%",
                right: "10%",
                width: "400px",
                height: "400px",
                borderRadius: "50%",
                background: "radial-gradient(circle, rgba(168, 85, 247, 0.03) 0%, rgba(13, 21, 39, 0) 70%)",
                pointerEvents: "none",
                zIndex: 0,
              }}
            />

            {/* Left Sidebar */}
            <Sidebar />

            {/* Main Content Area */}
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                height: "100vh",
                overflow: "hidden",
                position: "relative",
                zIndex: 1,
              }}
            >
              {/* Top Header */}
              <TopHeader />

              {/* Dynamic Scrollable Page Content */}
              <main
                style={{
                  flex: 1,
                  overflowY: "auto",
                  position: "relative",
                }}
              >
                <AnimatedRoutes />
              </main>
            </div>

            {/* Auth Modal Portal */}
            <AuthModal isOpen={isAuthModalOpen} onClose={closeAuthModal} />
          </div>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
};

export default App;
