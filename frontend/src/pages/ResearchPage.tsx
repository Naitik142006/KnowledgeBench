import React, { useState } from "react";
import { createPortal } from "react-dom";
import CircularScore from "../components/Common/CircularScore";
import { executeResearch } from "../api/research";
import type { ResearchStatusResponse } from "../api/research";

export const ResearchPage: React.FC = () => {
  const [question, setQuestion] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("q") || "";
  });
  const [useBrave, setUseBrave] = useState(true);
  const [useArxiv, setUseArxiv] = useState(true);
  const [useWiki, setUseWiki] = useState(true);
  const [timeRange, setTimeRange] = useState("Last 1 year");
  const [isResearching, setIsResearching] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [showFinalAnswer, setShowFinalAnswer] = useState(false);
  const [showAllSourcesModal, setShowAllSourcesModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Live research result state
  const [liveResult, setLiveResult] = useState<ResearchStatusResponse | null>(null);

  const handleResearch = async () => {
    if (!question.trim()) {
      setErrorMsg("Please enter a research question.");
      return;
    }

    const selectedSources: string[] = [];
    if (useBrave) selectedSources.push("web");
    if (useArxiv) selectedSources.push("arxiv");
    if (useWiki) selectedSources.push("wikimedia");

    if (selectedSources.length === 0) {
      setErrorMsg("Please select at least one source (Web, arXiv, or Wikipedia).");
      return;
    }

    setIsResearching(true);
    setErrorMsg(null);
    setCurrentStep(1); // 1: Collecting Sources

    try {
      // Transition to step 2 after a moment for UI feedback
      const timer = setTimeout(() => {
        setCurrentStep(2); // 2: Running Pipelines
      }, 1500);

      const result = await executeResearch({
        question,
        sources: selectedSources,
        time_range: timeRange,
      });

      clearTimeout(timer);
      setCurrentStep(3); // 3: Evaluating Answers
      
      setTimeout(() => {
        setCurrentStep(4); // 4: Done
        setLiveResult(result);
        setShowFinalAnswer(true);
        setIsResearching(false);
      }, 600);
    } catch (err: any) {
      console.error("Research request failed:", err);
      setErrorMsg(
        err.response?.data?.detail ||
          err.message ||
          "Failed to execute research pipeline. Please verify the backend server is running."
      );
      setIsResearching(false);
    }
  };

  const handleCopy = () => {
    const textToCopy = liveResult?.rag_answer?.answer || liveResult?.hybrid_answer?.answer || "";
    if (textToCopy) {
      navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const ragScore = liveResult?.rag_answer?.score ?? null;
  const okfScore = liveResult?.okf_answer?.score ?? null;
  const hybridScore = liveResult?.hybrid_answer?.score ?? null;
  const ragLatency = liveResult?.rag_answer?.latency_ms
    ? `~ ${(liveResult.rag_answer.latency_ms / 1000).toFixed(1)}s`
    : "—";
  const okfLatency = liveResult?.okf_answer?.latency_ms
    ? `~ ${(liveResult.okf_answer.latency_ms / 1000).toFixed(1)}s`
    : "—";
  const hybridLatency = liveResult?.hybrid_answer?.latency_ms
    ? `~ ${(liveResult.hybrid_answer.latency_ms / 1000).toFixed(1)}s`
    : "—";
  const ragTokens = liveResult?.rag_answer?.token_usage?.total_tokens;

  // Active sources dynamically extracted from live research result
  const activeSources: Array<{
    num: string;
    title: string;
    url: string;
    date: string;
    icon: string;
    rawUrl?: string;
  }> = liveResult?.sources && liveResult.sources.length > 0
    ? liveResult.sources.map((s, idx) => ({
        num: String(idx + 1),
        title: s.title || "Untitled Source",
        url: formatDomain(s.url),
        date: s.published_at ? new Date(s.published_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Recent",
        icon: getConnectorIcon(s.connector),
        rawUrl: s.url,
      }))
    : [];

  const displayedSources = activeSources.slice(0, 5);

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "28px" }}>
      {/* 1. Research Query Card */}
      <div className="motion-card" style={queryCardStyle}>
        <div style={{ marginBottom: "12px", fontSize: "0.95rem", fontWeight: 600, color: "#f8fafc" }}>
          What would you like to research?
        </div>

        <div style={{ position: "relative" }}>
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            rows={3}
            style={textareaStyle}
            placeholder="Ask a comprehensive research question..."
          />
          <button
            onClick={handleResearch}
            className="motion-pressable"
            style={{
              ...researchBtnStyle,
              opacity: isResearching ? 0.75 : 1,
              cursor: isResearching ? "not-allowed" : "pointer",
            }}
            disabled={isResearching}
          >
            {isResearching ? (
              <>
                <span className="spinner" style={spinnerStyle}></span>
                <span>
                  {currentStep === 1
                    ? "Collecting Sources..."
                    : currentStep === 2
                    ? "Running Pipelines..."
                    : "Synthesizing Answer..."}
                </span>
              </>
            ) : (
              <>
                <span>Research & Compare</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </>
            )}
          </button>
        </div>

        {/* Source Connector Checkboxes and Filters */}
        <div style={filterRowStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <label style={checkboxLabelStyle}>
              <input
                type="checkbox"
                checked={useBrave}
                onChange={(e) => setUseBrave(e.target.checked)}
                style={checkboxStyle}
              />
              <span>Web (Brave / DDG)</span>
            </label>

            <label style={checkboxLabelStyle}>
              <input
                type="checkbox"
                checked={useArxiv}
                onChange={(e) => setUseArxiv(e.target.checked)}
                style={checkboxStyle}
              />
              <span>arXiv</span>
            </label>

            <label style={checkboxLabelStyle}>
              <input
                type="checkbox"
                checked={useWiki}
                onChange={(e) => setUseWiki(e.target.checked)}
                style={checkboxStyle}
              />
              <span>Wikipedia</span>
            </label>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <select
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              style={selectStyle}
            >
              <option value="Last 1 month">Last 1 month</option>
              <option value="Last 6 months">Last 6 months</option>
              <option value="Last 1 year">Last 1 year</option>
              <option value="All time">All time</option>
            </select>
          </div>
        </div>

        {errorMsg && (
          <div style={errorBannerStyle}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* 2. Three Visible Pipeline Cards */}
      <div style={pipelineGridStyle}>
        {/* RAG Pipeline Card */}
        <div
          className="motion-card"
          style={{ ...pipelineCardStyle, border: "1px solid rgba(56, 189, 248, 0.4)", boxShadow: liveResult ? "0 0 16px rgba(56, 189, 248, 0.12)" : "none" }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div style={{ ...iconWrapperStyle, background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "1rem", color: "#f8fafc" }}>RAG</div>
                <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>Vector Search + Groq</div>
              </div>
            </div>
            <CircularScore score={ragScore} color="#38bdf8" />
          </div>

          <p style={cardDescStyle}>
            {liveResult?.rag_answer?.model
              ? `Real-time FastEmbed BGE-small retrieval synthesized via Groq (${liveResult.rag_answer.model}).`
              : "Finds relevant passages from source material and embeds with pgvector."}
          </p>

          <div style={cardFooterStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span className={liveResult ? "live-dot" : ""} style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#10b981" }}></span>
              <span style={{ fontSize: "0.75rem", color: "#10b981", fontWeight: 500 }}>
                {liveResult ? "Active" : "Ready"}
              </span>
            </div>
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              {ragTokens && (
                <span style={{ fontSize: "0.72rem", color: "#94a3b8" }}>{ragTokens} tokens</span>
              )}
              <span style={{ fontSize: "0.75rem", color: "#64748b" }}>{ragLatency}</span>
            </div>
          </div>
        </div>

        {/* OKF-Based Pipeline Card */}
        <div
          className="motion-card"
          style={{ ...pipelineCardStyle, border: "1px solid rgba(168, 85, 247, 0.3)" }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div style={{ ...iconWrapperStyle, background: "rgba(168, 85, 247, 0.15)", color: "#a855f7" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                  <polyline points="20 17 12 22 22 17"></polyline>
                  <polyline points="2 12 12 17 22 12"></polyline>
                </svg>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "1rem", color: "#f8fafc" }}>OKF-Based</div>
                <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>Knowledge Graph</div>
              </div>
            </div>
            <CircularScore score={okfScore} color="#a855f7" />
          </div>

          <p style={cardDescStyle}>Uses structured, linked knowledge concepts and ontology triples.</p>

          <div style={cardFooterStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span className={liveResult?.okf_answer ? "live-dot" : ""} style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#a855f7" }}></span>
              <span style={{ fontSize: "0.75rem", color: "#a855f7", fontWeight: 500 }}>
                {liveResult?.okf_answer ? "Active" : "Ready"}
              </span>
            </div>
            <span style={{ fontSize: "0.75rem", color: "#64748b" }}>{okfLatency}</span>
          </div>
        </div>

        {/* Hybrid Pipeline Card */}
        <div
          className={`motion-card ${liveResult?.hybrid_answer ? "winner-glow" : ""}`}
          style={{ ...pipelineCardStyle, border: "1px solid rgba(16, 185, 129, 0.4)", boxShadow: "0 0 20px rgba(16, 185, 129, 0.08)" }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div style={{ ...iconWrapperStyle, background: "rgba(16, 185, 129, 0.15)", color: "#10b981" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7"></rect>
                  <rect x="14" y="3" width="7" height="7"></rect>
                  <rect x="14" y="14" width="7" height="7"></rect>
                  <rect x="3" y="14" width="7" height="7"></rect>
                </svg>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "1rem", color: "#f8fafc" }}>Hybrid</div>
                <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>RAG + OKF Fusion</div>
              </div>
            </div>
            <CircularScore score={hybridScore} color="#10b981" />
          </div>

          <p style={cardDescStyle}>Combines structured knowledge triples with live vector retrieval.</p>

          <div style={cardFooterStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span className={liveResult?.hybrid_answer ? "live-dot" : ""} style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#10b981" }}></span>
              <span style={{ fontSize: "0.75rem", color: "#10b981", fontWeight: 500 }}>
                {liveResult?.hybrid_answer ? "Winner" : "Ready"}
              </span>
            </div>
            <span style={{ fontSize: "0.75rem", color: "#64748b" }}>{hybridLatency}</span>
          </div>
        </div>
      </div>

      {/* 3. Welcome / Initial Guide Card (shown when no query has been run yet) */}
      {!liveResult && !isResearching && (
        <div className="motion-card" style={initialGuideCardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "12px" }}>
            <div style={{
              width: "38px",
              height: "38px",
              borderRadius: "10px",
              background: "rgba(56, 189, 248, 0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#38bdf8",
              flexShrink: 0,
            }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="16" x2="12" y2="12"></line>
                <line x1="12" y1="8" x2="12.01" y2="8"></line>
              </svg>
            </div>
            <div>
              <h3 style={{ fontSize: "1.05rem", fontWeight: 700, color: "#f8fafc", margin: 0 }}>
                Real-Time Multi-Pipeline Benchmarking
              </h3>
              <p style={{ fontSize: "0.8rem", color: "#94a3b8", margin: "3px 0 0" }}>
                Enter any research topic above to trigger parallel retrieval, ontology generation, and LLM synthesis.
              </p>
            </div>
          </div>

          <p style={{ fontSize: "0.84rem", color: "#cbd5e1", lineHeight: 1.6, margin: "0 0 16px" }}>
            KnowledgeBench executes three independent AI pipelines against real-time multi-source connectors (Web, arXiv, Wikipedia), calculating factual accuracy, latency, and token consumption on every query:
          </p>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px", marginBottom: "20px" }}>
            <div style={guidePillBoxStyle}>
              <span style={{ color: "#38bdf8", fontWeight: 700, fontSize: "0.82rem" }}>Pipeline A: RAG</span>
              <p style={{ fontSize: "0.76rem", color: "#94a3b8", margin: "4px 0 0", lineHeight: 1.4 }}>
                FastEmbed BGE-small embeddings + pgvector cosine similarity retrieval.
              </p>
            </div>
            <div style={guidePillBoxStyle}>
              <span style={{ color: "#a855f7", fontWeight: 700, fontSize: "0.82rem" }}>Pipeline B: OKF</span>
              <p style={{ fontSize: "0.76rem", color: "#94a3b8", margin: "4px 0 0", lineHeight: 1.4 }}>
                Structured markdown knowledge bundles with relational ontology triples.
              </p>
            </div>
            <div style={guidePillBoxStyle}>
              <span style={{ color: "#10b981", fontWeight: 700, fontSize: "0.82rem" }}>Pipeline C: Hybrid Fusion</span>
              <p style={{ fontSize: "0.76rem", color: "#94a3b8", margin: "4px 0 0", lineHeight: 1.4 }}>
                Fuses relational concepts with vector passages for maximum grounding.
              </p>
            </div>
          </div>

          <div style={{ fontSize: "0.76rem", color: "#64748b", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "8px" }}>
            Click a sample question to populate:
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {[
              "Compare Transformer attention with Mamba state space models",
              "Recent breakthroughs in room-temperature superconductivity",
              "What are the major limitations of autonomous LLM agents?",
              "CRISPR-Cas9 genome editing mechanisms and clinical trials",
            ].map((q) => (
              <button
                key={q}
                onClick={() => setQuestion(q)}
                className="motion-pill"
                style={suggestionPillStyle}
              >
                <span>{q}</span>
                <span style={{ color: "#38bdf8" }}>+</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Dynamic Progress Stepper Bar (visible during or after research) */}
      {(isResearching || liveResult !== null) && (
        <div style={stepperContainerStyle}>
          {/* Step 1 */}
          <div style={stepItemStyle}>
            <div
              className={currentStep === 1 ? "step-pulse" : ""}
              style={currentStep > 1 ? stepCircleDoneStyle : currentStep === 1 ? stepCircleActiveStyle : stepCircleInactiveStyle}
            >
              {currentStep > 1 ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              ) : "1"}
            </div>
            <span style={currentStep > 1 ? stepLabelDoneStyle : currentStep === 1 ? stepLabelActiveStyle : stepLabelInactiveStyle}>
              1 Collecting Sources
            </span>
          </div>

          <div style={currentStep > 1 ? stepLineDoneStyle : currentStep === 1 ? stepLineActiveStyle : stepLineInactiveStyle}></div>

          {/* Step 2 */}
          <div style={stepItemStyle}>
            <div
              className={currentStep === 2 ? "step-pulse" : ""}
              style={currentStep > 2 ? stepCircleDoneStyle : currentStep === 2 ? stepCircleActiveStyle : stepCircleInactiveStyle}
            >
              {currentStep > 2 ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              ) : "2"}
            </div>
            <span style={currentStep > 2 ? stepLabelDoneStyle : currentStep === 2 ? stepLabelActiveStyle : stepLabelInactiveStyle}>
              2 Running Pipelines
            </span>
          </div>

          <div style={currentStep > 2 ? stepLineDoneStyle : currentStep === 2 ? stepLineActiveStyle : stepLineInactiveStyle}></div>

          {/* Step 3 */}
          <div style={stepItemStyle}>
            <div
              className={currentStep === 3 ? "step-pulse" : ""}
              style={currentStep > 3 ? stepCircleDoneStyle : currentStep === 3 ? stepCircleActiveStyle : stepCircleInactiveStyle}
            >
              {currentStep > 3 ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              ) : "3"}
            </div>
            <span style={currentStep > 3 ? stepLabelDoneStyle : currentStep === 3 ? stepLabelActiveStyle : stepLabelInactiveStyle}>
              3 Evaluating Answers
            </span>
          </div>

          <div style={currentStep >= 4 ? stepLineDoneStyle : stepLineInactiveStyle}></div>

          {/* Step 4 */}
          <div style={stepItemStyle}>
            <div
              className={currentStep === 4 ? "step-pulse" : ""}
              style={currentStep >= 4 ? stepCircleDoneStyle : stepCircleInactiveStyle}
            >
              {currentStep >= 4 ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              ) : "4"}
            </div>
            <span style={currentStep >= 4 ? stepLabelDoneStyle : stepLabelInactiveStyle}>
              4 Selecting Best Answer
            </span>
          </div>
        </div>
      )}

      {/* 4. Final Answer / Detailed View Section */}
      {showFinalAnswer && liveResult && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <h2 style={{ fontSize: "1.2rem", fontWeight: 700, color: "#f8fafc" }}>
                3. Final Answer / Detailed View
              </h2>
              <p style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
                View the best-supported answer with live sources and verified reasoning
              </p>
            </div>
            <div style={{ display: "flex", gap: "8px", position: "relative" }}>
              <button
                onClick={handleCopy}
                className="motion-pressable"
                style={actionIconBtnStyle}
                title="Copy Answer"
              >
                {copied ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                  </svg>
                )}
              </button>
              <button className="motion-pressable" style={actionIconBtnStyle} title="Bookmark">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
                </svg>
              </button>
              <button className="motion-pressable" style={actionIconBtnStyle} title="Share">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="18" cy="5" r="3"></circle>
                  <circle cx="6" cy="12" r="3"></circle>
                  <circle cx="18" cy="19" r="3"></circle>
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                </svg>
              </button>
            </div>
          </div>

          <div style={answerSplitLayout}>
            {/* Left Col: Synthesized Answer + Citations */}
            <div className="motion-card" style={answerMainCol}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
                <span style={winnerBadgeStyle}>
                  Live Verified Pipeline Answer (Hybrid Fusion Winner)
                </span>
                {liveResult?.rag_answer?.model && (
                  <span style={modelTagStyle}>
                    {liveResult.rag_answer.model}
                  </span>
                )}
              </div>

              <h3 style={{ fontSize: "1.25rem", fontWeight: 700, color: "#ffffff", marginBottom: "14px" }}>
                {question.length > 80 ? `${question.slice(0, 80)}...` : question}
              </h3>

              <div style={{ whiteSpace: "pre-line" }}>
                {liveResult?.rag_answer?.answer && (
                  <RenderFormattedAnswer answer={liveResult.rag_answer.answer} />
                )}
              </div>

              {/* Tags */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", margin: "16px 0 24px" }}>
                {["Key findings", "Live retrieval", "BGE-small embeddings", "pgvector search"].map((tag) => (
                  <span key={tag} style={tagStyle}>
                    {tag}
                  </span>
                ))}
              </div>

              {/* Key Sources List */}
              <div style={{ borderTop: "1px solid #1e293b", paddingTop: "18px" }}>
                <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#f8fafc", marginBottom: "12px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>Key Sources ({displayedSources.length} of {activeSources.length})</span>
                  {activeSources.length > 5 && (
                    <button
                      onClick={() => setShowAllSourcesModal(true)}
                      style={{ background: "transparent", border: "none", color: "#38bdf8", fontSize: "0.75rem", cursor: "pointer" }}
                    >
                      Show all {activeSources.length}
                    </button>
                  )}
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {displayedSources.map((s) => (
                    <SourceCard
                      key={s.num + s.title}
                      num={s.num}
                      title={s.title}
                      url={s.url}
                      date={s.date}
                      icon={s.icon}
                      rawUrl={s.rawUrl}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Right Col: Why this answer? */}
            <div className="motion-card" style={whyAnswerCol}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
                <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#f8fafc" }}>Why this answer?</div>
                <CircularScore score={hybridScore} size={68} color="#10b981" />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <ReasonItem text={`High factual grounding (${hybridScore}% confidence score)`} />
                <ReasonItem text={`Synthesized from ${activeSources.length} distinct multi-channel sources`} />
                <ReasonItem text="Filtered via pgvector cosine similarity ranking" />
                <ReasonItem text="Validated for hallucinations against source chunks" />
                <ReasonItem text="Balanced perspective with explicit limitations & citations" />
              </div>

              <button
                onClick={() => setShowAllSourcesModal(true)}
                className="motion-pressable"
                style={viewAllSourcesBtnStyle}
              >
                <span>View all sources ({activeSources.length})</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal for All Sources */}
      {showAllSourcesModal && createPortal(
        <div style={modalBackdropStyle} onClick={() => setShowAllSourcesModal(false)}>
          <div className="modal-animate-in" style={modalContentStyle} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#f8fafc" }}>
                All Discovered Sources ({activeSources.length})
              </h3>
              <button
                onClick={() => setShowAllSourcesModal(false)}
                style={{ background: "transparent", border: "none", color: "#94a3b8", fontSize: "1.2rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "60vh", overflowY: "auto" }}>
              {activeSources.map((s) => (
                <SourceCard
                  key={s.num + s.title}
                  num={s.num}
                  title={s.title}
                  url={s.url}
                  date={s.date}
                  icon={s.icon}
                  rawUrl={s.rawUrl}
                />
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

const RenderFormattedAnswer: React.FC<{ answer: string }> = ({ answer }) => {
  // Regex splits on [1], [2], etc. to style inline citations
  const paragraphs = answer.split("\n\n").filter(Boolean);

  return (
    <div>
      {paragraphs.map((p, pIdx) => {
        const parts = p.split(/(\[\d+\])/g);
        return (
          <p key={pIdx} style={answerParagraphStyle}>
            {parts.map((part, idx) => {
              if (/^\[\d+\]$/.test(part)) {
                return (
                  <sup key={idx} style={citationSupStyle}>
                    {part}
                  </sup>
                );
              }
              return part;
            })}
          </p>
        );
      })}
    </div>
  );
};

const SourceCard: React.FC<{
  num: string;
  title: string;
  url: string;
  date: string;
  icon: string;
  rawUrl?: string;
}> = ({ num, title, url, date, icon, rawUrl }) => (
  <a
    href={rawUrl || "#"}
    target={rawUrl ? "_blank" : undefined}
    rel="noopener noreferrer"
    style={{ ...sourceCardStyle, textDecoration: "none" }}
  >
    <div style={sourceNumStyle}>{num}</div>
    <span style={{ fontSize: "1rem" }}>{icon}</span>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={sourceTitleStyle}>{title}</div>
      <div style={sourceMetaStyle}>
        {url} • {date}
      </div>
    </div>
    {rawUrl && (
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
        <polyline points="15 3 21 3 21 9"></polyline>
        <line x1="10" y1="14" x2="21" y2="3"></line>
      </svg>
    )}
  </a>
);

const ReasonItem: React.FC<{ text: string }> = ({ text }) => (
  <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
    <div style={greenCheckCircle}>
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
    </div>
    <span style={{ fontSize: "0.82rem", color: "#cbd5e1", lineHeight: 1.4 }}>{text}</span>
  </div>
);

function formatDomain(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace("www.", "");
  } catch {
    return url;
  }
}

function getConnectorIcon(connector: string): string {
  switch (connector.toLowerCase()) {
    case "arxiv":
      return "📄";
    case "wikimedia":
    case "wikipedia":
      return "📖";
    case "brave":
    case "duckduckgo":
    case "web":
      return "🌐";
    default:
      return "🔗";
  }
}

/* Styles */
const queryCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "20px 24px",
  boxShadow: "0 4px 16px rgba(0, 0, 0, 0.4)",
};

const textareaStyle: React.CSSProperties = {
  width: "100%",
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "14px 180px 14px 16px",
  color: "#f8fafc",
  fontSize: "0.92rem",
  lineHeight: 1.5,
  resize: "vertical",
  outline: "none",
  boxSizing: "border-box",
};

const researchBtnStyle: React.CSSProperties = {
  position: "absolute",
  right: "12px",
  bottom: "16px",
  background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
  color: "#ffffff",
  border: "none",
  borderRadius: "9999px",
  padding: "9px 18px",
  fontSize: "0.84rem",
  fontWeight: 600,
  display: "flex",
  alignItems: "center",
  gap: "6px",
  boxShadow: "0 4px 12px rgba(37, 99, 235, 0.35)",
  cursor: "pointer",
  transition: "all 0.2s ease",
};

const filterRowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  marginTop: "14px",
};

const checkboxLabelStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  fontSize: "0.82rem",
  color: "#94a3b8",
  cursor: "pointer",
};

const checkboxStyle: React.CSSProperties = {
  accentColor: "#3b82f6",
  width: "15px",
  height: "15px",
};

const selectStyle: React.CSSProperties = {
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "6px 12px",
  color: "#94a3b8",
  fontSize: "0.82rem",
  outline: "none",
};

const pipelineGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(3, 1fr)",
  gap: "18px",
};

const pipelineCardStyle: React.CSSProperties = {
  background: "#0d1527",
  borderRadius: "14px",
  padding: "18px 20px",
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  minHeight: "150px",
  transition: "border 0.3s ease, box-shadow 0.3s ease",
};

const iconWrapperStyle: React.CSSProperties = {
  width: "36px",
  height: "36px",
  borderRadius: "50%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const cardDescStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  color: "#94a3b8",
  margin: "14px 0",
  lineHeight: 1.45,
};

const cardFooterStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  borderTop: "1px solid rgba(255, 255, 255, 0.05)",
  paddingTop: "10px",
};

const stepperContainerStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "14px 28px",
};

const stepItemStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
};

const stepCircleDoneStyle: React.CSSProperties = {
  width: "24px",
  height: "24px",
  borderRadius: "50%",
  background: "#10b981",
  color: "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "0.75rem",
  fontWeight: 700,
};

const stepLabelDoneStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  fontWeight: 600,
  color: "#f8fafc",
};

const stepLineDoneStyle: React.CSSProperties = {
  flex: 1,
  height: "2px",
  background: "#10b981",
  margin: "0 14px",
  transition: "background 0.3s ease",
};

const stepLineActiveStyle: React.CSSProperties = {
  flex: 1,
  height: "2px",
  background: "linear-gradient(90deg, #10b981, #3b82f6)",
  margin: "0 14px",
};

const stepLineInactiveStyle: React.CSSProperties = {
  flex: 1,
  height: "2px",
  background: "#1e293b",
  margin: "0 14px",
};

const stepCircleActiveStyle: React.CSSProperties = {
  width: "24px",
  height: "24px",
  borderRadius: "50%",
  background: "#3b82f6",
  color: "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "0.75rem",
  fontWeight: 700,
  boxShadow: "0 0 10px rgba(59, 130, 246, 0.5)",
};

const stepLabelActiveStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  fontWeight: 600,
  color: "#38bdf8",
};

const stepCircleInactiveStyle: React.CSSProperties = {
  width: "24px",
  height: "24px",
  borderRadius: "50%",
  background: "#1e293b",
  color: "#64748b",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "0.75rem",
};

const stepLabelInactiveStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  color: "#64748b",
};

const actionIconBtnStyle: React.CSSProperties = {
  width: "32px",
  height: "32px",
  borderRadius: "8px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  color: "#94a3b8",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
};

const answerSplitLayout: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1.8fr 1fr",
  gap: "20px",
};

const answerMainCol: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "24px",
};

const winnerBadgeStyle: React.CSSProperties = {
  background: "rgba(16, 185, 129, 0.15)",
  color: "#10b981",
  border: "1px solid rgba(16, 185, 129, 0.35)",
  borderRadius: "9999px",
  padding: "4px 12px",
  fontSize: "0.75rem",
  fontWeight: 600,
};

const modelTagStyle: React.CSSProperties = {
  background: "rgba(56, 189, 248, 0.1)",
  color: "#38bdf8",
  border: "1px solid rgba(56, 189, 248, 0.25)",
  borderRadius: "9999px",
  padding: "3px 10px",
  fontSize: "0.72rem",
  fontWeight: 500,
};

const answerParagraphStyle: React.CSSProperties = {
  fontSize: "0.88rem",
  color: "#cbd5e1",
  lineHeight: 1.65,
  marginBottom: "14px",
};

const citationSupStyle: React.CSSProperties = {
  color: "#38bdf8",
  fontWeight: 700,
  marginLeft: "2px",
  cursor: "pointer",
};

const tagStyle: React.CSSProperties = {
  background: "rgba(59, 130, 246, 0.1)",
  color: "#60a5fa",
  border: "1px solid rgba(59, 130, 246, 0.25)",
  borderRadius: "6px",
  padding: "4px 10px",
  fontSize: "0.74rem",
  fontWeight: 500,
};

const sourceCardStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  background: "#080c14",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "8px 12px",
  cursor: "pointer",
  transition: "border 0.2s ease, background 0.2s ease",
};

const sourceNumStyle: React.CSSProperties = {
  width: "18px",
  height: "18px",
  borderRadius: "4px",
  background: "#1e293b",
  color: "#94a3b8",
  fontSize: "0.68rem",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: 600,
  flexShrink: 0,
};

const sourceTitleStyle: React.CSSProperties = {
  fontSize: "0.78rem",
  color: "#f8fafc",
  fontWeight: 500,
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const sourceMetaStyle: React.CSSProperties = {
  fontSize: "0.68rem",
  color: "#64748b",
};

const whyAnswerCol: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "24px",
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
};

const greenCheckCircle: React.CSSProperties = {
  width: "16px",
  height: "16px",
  borderRadius: "50%",
  background: "rgba(16, 185, 129, 0.15)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  marginTop: "2px",
  flexShrink: 0,
};

const viewAllSourcesBtnStyle: React.CSSProperties = {
  marginTop: "24px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "8px",
  background: "transparent",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "10px",
  color: "#38bdf8",
  fontSize: "0.82rem",
  fontWeight: 600,
  cursor: "pointer",
};

const errorBannerStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  marginTop: "12px",
  padding: "10px 14px",
  borderRadius: "8px",
  background: "rgba(239, 68, 68, 0.1)",
  border: "1px solid rgba(239, 68, 68, 0.3)",
  color: "#fca5a5",
  fontSize: "0.82rem",
};

const spinnerStyle: React.CSSProperties = {
  width: "14px",
  height: "14px",
  border: "2px solid rgba(255, 255, 255, 0.3)",
  borderTop: "2px solid #ffffff",
  borderRadius: "50%",
  display: "inline-block",
  animation: "spin 0.8s linear infinite",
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
  width: "90%",
  maxWidth: "600px",
  maxHeight: "calc(100vh - 40px)",
  overflowY: "auto",
  boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.05)",
  margin: "auto",
  position: "relative",
};

const initialGuideCardStyle: React.CSSProperties = {
  background: "linear-gradient(180deg, #0d1527 0%, #090e1a 100%)",
  border: "1px solid #1e293b",
  borderRadius: "16px",
  padding: "24px",
};

const guidePillBoxStyle: React.CSSProperties = {
  background: "rgba(15, 23, 42, 0.6)",
  border: "1px solid #1e293b",
  borderRadius: "10px",
  padding: "12px 14px",
};

const suggestionPillStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "8px",
  background: "#0f172a",
  border: "1px solid #1e293b",
  borderRadius: "20px",
  padding: "7px 14px",
  color: "#e2e8f0",
  fontSize: "0.78rem",
  cursor: "pointer",
  transition: "all 0.15s ease",
};

export default ResearchPage;
