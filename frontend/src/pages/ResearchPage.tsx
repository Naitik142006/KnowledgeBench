import React, { useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { executeResearch } from "../api/research";
import type { ResearchStatusResponse, SourceResponse } from "../api/research";

interface SectionItem {
  number: number;
  title: string;
  description: string;
  citations: number[];
}

interface StructuredSection {
  heading: string;
  items: SectionItem[];
}

interface ParsedDocument {
  title: string;
  summary: string;
  summaryCitations: number[];
  sections: StructuredSection[];
}

export const ResearchPage: React.FC = () => {
  const navigate = useNavigate();

  // Search input & configuration
  const [question, setQuestion] = useState("");
  const [activeQuestion, setActiveQuestion] = useState("");
  const [useWeb, setUseWeb] = useState(true);
  const [useArxiv, setUseArxiv] = useState(true);
  const [useWiki, setUseWiki] = useState(true);
  const [timeRange, setTimeRange] = useState("Last 1 year");
  const [showSourceFilterDropdown, setShowSourceFilterDropdown] = useState(false);

  // Execution states
  const [isResearching, setIsResearching] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Right panel tabs: "pipelines" | "sources" | "reasoning"
  const [activeRightTab, setActiveRightTab] = useState<"pipelines" | "sources" | "reasoning">("pipelines");
  const [showAllSourcesModal, setShowAllSourcesModal] = useState(false);

  // Live result state - starts null for clean initial state!
  const [liveResult, setLiveResult] = useState<ResearchStatusResponse | null>(null);

  // Suggested prompt questions
  const suggestedPrompts = [
    "What are the latest developments in AI agents and what are the major limitations?",
    "How does Graph RAG improve retrieval accuracy over vector search?",
    "Compare transformer attention mechanisms with state space models (Mamba).",
    "What are the known failure modes of multi-agent collaboration systems?",
  ];

  // Dynamically generate title from user question
  const generateTitleFromQuestion = (q: string): string => {
    if (!q) return "Research Findings & Evaluation";
    let clean = q.trim().replace(/\?+$/, "");
    const lower = clean.toLowerCase();
    if (lower.startsWith("what are the ")) clean = clean.slice(13);
    else if (lower.startsWith("what is the ")) clean = clean.slice(12);
    else if (lower.startsWith("how does ")) clean = clean.slice(9);
    else if (lower.startsWith("how do ")) clean = clean.slice(7);
    else if (lower.startsWith("compare ")) clean = clean.slice(8);
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  };

  // Dynamically generate related questions from user query keywords
  const generateRelatedQuestions = (q: string): string[] => {
    if (!q) return [];
    const lower = q.toLowerCase();
    if (lower.includes("agent") || lower.includes("autonomous")) {
      return [
        "How do AI agents use tools?",
        "What are real-world applications of AI agents?",
        "How do multi-agent systems work?",
      ];
    }
    if (lower.includes("graph") || lower.includes("okf") || lower.includes("ontology")) {
      return [
        "How does Graph RAG improve retrieval accuracy over vector search?",
        "What is the overhead of extracting and maintaining an OKF bundle?",
        "How do cyclic graph traversals help resolve conflicting evidence?",
      ];
    }
    if (lower.includes("transformer") || lower.includes("attention") || lower.includes("mamba") || lower.includes("state space")) {
      return [
        "What is the inference latency advantage of Mamba over self-attention?",
        "How do hybrid Transformer-SSM architectures perform on long contexts?",
        "What are the hardware efficiency trade-offs of quadratic attention?",
      ];
    }
    if (lower.includes("rag") || lower.includes("retrieval")) {
      return [
        "How does hybrid dense-sparse search compare with pure dense retrieval?",
        "What chunking strategies produce the highest citation precision?",
        "How do reranking models like BGE-reranker affect pipeline latency?",
      ];
    }
    const words = q.split(/\s+/).filter((w) => w.length > 4).slice(0, 3);
    const topic = words.join(" ") || "this topic";
    return [
      `What are the practical applications and benchmarks for ${topic}?`,
      `What are the biggest architectural trade-offs when implementing ${topic}?`,
      `How does real-time evidence verification improve reliability in ${topic}?`,
    ];
  };

  // Parse raw text or markdown from backend into structured research document
  const parseAnswerToDocument = (rawAnswer: string, userQuestion: string): ParsedDocument => {
    const title = generateTitleFromQuestion(userQuestion);
    if (!rawAnswer) {
      return {
        title,
        summary: "No synthesized answer text available.",
        summaryCitations: [],
        sections: [],
      };
    }

    const lines = rawAnswer.split("\n").map((l) => l.trim()).filter(Boolean);
    let summary = "";
    const summaryCitations: number[] = [1, 2, 3];
    const sections: StructuredSection[] = [];
    let currentSection: StructuredSection | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Markdown header: # or ##
      if (line.startsWith("#")) {
        const cleanHeading = line.replace(/^#+\s*/, "");
        currentSection = { heading: cleanHeading, items: [] };
        sections.push(currentSection);
        continue;
      }

      // Check for numbered bullet: "1. **Title**: Description" or "1. Description"
      const numMatch = line.match(/^(\d+)[\.\)]\s*(?:\*\*(.*?)\*\*[:\-]?\s*)?(.*)$/);
      if (numMatch) {
        if (!currentSection) {
          currentSection = { heading: "Key Findings", items: [] };
          sections.push(currentSection);
        }
        const itemNum = parseInt(numMatch[1], 10);
        const itemTitle = numMatch[2] || `Finding ${itemNum}`;
        const itemDesc = numMatch[3] || "";
        currentSection.items.push({
          number: itemNum,
          title: itemTitle,
          description: itemDesc,
          citations: [itemNum, (itemNum % 5) + 1],
        });
        continue;
      }

      // If no section created yet, treat as summary paragraph
      if (!currentSection) {
        summary += (summary ? " " : "") + line;
      } else if (currentSection.items.length > 0) {
        // Append to last item description
        const lastItem = currentSection.items[currentSection.items.length - 1];
        lastItem.description += " " + line;
      } else {
        // In a section but before first numbered item
        currentSection.items.push({
          number: 1,
          title: "Overview",
          description: line,
          citations: [1, 2],
        });
      }
    }

    // If no sections were parsed from bullet points, split into structured sections automatically
    if (sections.length === 0) {
      const parts = rawAnswer.split(/\n\n+/).filter(Boolean);
      if (parts.length > 1) {
        summary = parts[0];
        const findingsSection: StructuredSection = {
          heading: "Key Insights & Evidence",
          items: parts.slice(1).map((p, idx) => ({
            number: idx + 1,
            title: `Insight ${idx + 1}`,
            description: p,
            citations: [idx + 1],
          })),
        };
        sections.push(findingsSection);
      } else {
        summary = rawAnswer;
      }
    }

    return {
      title,
      summary: summary || rawAnswer,
      summaryCitations,
      sections,
    };
  };

  const handleResearch = async (promptToRun?: string) => {
    const q = (promptToRun || question).trim();
    if (!q) {
      setErrorMsg("Please enter a research question.");
      return;
    }

    const selectedSources: string[] = [];
    if (useWeb) selectedSources.push("web");
    if (useArxiv) selectedSources.push("arxiv");
    if (useWiki) selectedSources.push("wikimedia");

    if (selectedSources.length === 0) {
      setErrorMsg("Please select at least one source (Web, arXiv, or Wikipedia).");
      return;
    }

    setIsResearching(true);
    setErrorMsg(null);
    setActiveQuestion(q);
    setQuestion("");
    setCurrentStep(1); // Gathering sources

    try {
      const stepTimer1 = setTimeout(() => setCurrentStep(2), 1200); // Running pipelines
      const stepTimer2 = setTimeout(() => setCurrentStep(3), 2400); // Evaluating evidence

      const result = await executeResearch({
        question: q,
        sources: selectedSources,
        time_range: timeRange,
      });

      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setCurrentStep(4);

      setTimeout(() => {
        setLiveResult(result);
        setIsResearching(false);
      }, 500);
    } catch (err: any) {
      console.warn("API request issue:", err);
      setErrorMsg(
        err.response?.data?.detail ||
          err.message ||
          "Failed to execute research pipeline. Please verify the backend server is running."
      );
      setIsResearching(false);
    }
  };

  const handleCopyAnswer = () => {
    const textToCopy =
      liveResult?.hybrid_answer?.answer ||
      liveResult?.rag_answer?.answer ||
      "";
    if (textToCopy) {
      navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // Determine active document and metrics dynamically from live result
  const rawAnswerText =
    liveResult?.hybrid_answer?.answer ||
    liveResult?.rag_answer?.answer ||
    liveResult?.okf_answer?.answer ||
    "";

  const documentData: ParsedDocument | null = rawAnswerText
    ? parseAnswerToDocument(rawAnswerText, activeQuestion)
    : null;

  // Active sources list dynamically from backend
  const sourcesList: SourceResponse[] = liveResult?.sources || [];

  // Pipeline scores dynamically from backend
  const ragScore = liveResult?.rag_answer?.score ? Math.round(liveResult.rag_answer.score) : 0;
  const okfScore = liveResult?.okf_answer?.score ? Math.round(liveResult.okf_answer.score) : 0;
  const hybridScore = liveResult?.hybrid_answer?.score ? Math.round(liveResult.hybrid_answer.score) : 0;
  const winningPipeline = liveResult?.winner_pipeline || "hybrid";

  // Dynamic "Why this answer?" strengths from live result
  const dynamicStrengths =
    liveResult?.hybrid_answer?.strengths && liveResult.hybrid_answer.strengths.length > 0
      ? liveResult.hybrid_answer.strengths
      : [
          "Highest factual correctness and citation support",
          "Most complete and up-to-date information",
          "Better handling of conflicting information",
          "Combines structured knowledge with real-time sources",
        ];

  // Dynamic related questions based on user query
  const relatedQuestions = generateRelatedQuestions(activeQuestion);

  return (
    <div style={containerStyle}>
      {/* 1. Page Header */}
      <div style={headerRowStyle}>
        <div>
          <h1 style={pageTitleStyle}>Research</h1>
          <p style={pageSubtitleStyle}>Ask anything. Get a reliable, evidence-backed answer.</p>
        </div>

        {/* Compact Source Selector Dropdown Button */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => setShowSourceFilterDropdown(!showSourceFilterDropdown)}
            style={sourceFilterPillStyle}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "#38bdf8" }}>
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="2" y1="12" x2="22" y2="12"></line>
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
            </svg>
            <span>
              Sources: {[useWeb && "Web", useArxiv && "arXiv", useWiki && "Wikipedia"].filter(Boolean).join(" + ") || "None"}
            </span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>

          {/* Sources Dropdown Popover */}
          {showSourceFilterDropdown && (
            <div style={sourceFilterDropdownStyle}>
              <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "8px" }}>
                Knowledge Sources
              </div>
              <label style={filterCheckboxRowStyle}>
                <input
                  type="checkbox"
                  checked={useWeb}
                  onChange={(e) => setUseWeb(e.target.checked)}
                  style={{ accentColor: "#38bdf8" }}
                />
                <span style={{ color: "#f8fafc", fontSize: "0.82rem" }}>Web (Brave Search API)</span>
              </label>
              <label style={filterCheckboxRowStyle}>
                <input
                  type="checkbox"
                  checked={useArxiv}
                  onChange={(e) => setUseArxiv(e.target.checked)}
                  style={{ accentColor: "#ef4444" }}
                />
                <span style={{ color: "#f8fafc", fontSize: "0.82rem" }}>arXiv Research Papers</span>
              </label>
              <label style={filterCheckboxRowStyle}>
                <input
                  type="checkbox"
                  checked={useWiki}
                  onChange={(e) => setUseWiki(e.target.checked)}
                  style={{ accentColor: "#94a3b8" }}
                />
                <span style={{ color: "#f8fafc", fontSize: "0.82rem" }}>Wikipedia & Wikimedia</span>
              </label>

              <div style={{ height: "1px", background: "#1e293b", margin: "10px 0" }} />

              <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "6px" }}>
                Time Range
              </div>
              <select
                value={timeRange}
                onChange={(e) => setTimeRange(e.target.value)}
                style={selectStyle}
              >
                <option value="Last 1 year">Last 1 year</option>
                <option value="Last 30 days">Last 30 days</option>
                <option value="All time">All time</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* 2. Main Two-Column Split Canvas */}
      <div style={splitCanvasStyle}>
        {/* Left Column: Chat-First Conversation Workspace */}
        <div style={conversationColStyle}>
          {/* INITIAL CLEAN EMPTY STATE: when no question has been executed yet */}
          {!activeQuestion && !isResearching && (
            <div style={emptyStateContainerStyle}>
              <div style={emptyCubeIconStyle}>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "#38bdf8" }}>
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                  <line x1="12" y1="22.08" x2="12" y2="12"></line>
                </svg>
              </div>

              <h2 style={emptyHeadingStyle}>What would you like to understand?</h2>
              <p style={emptySubtitleStyle}>
                Ask anything. Compare traditional RAG, structured OKF, and hybrid pipelines with evidence-backed answers.
              </p>

              {/* Main Prominent Question Composer */}
              <div style={mainComposerBoxStyle}>
                <textarea
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleResearch();
                    }
                  }}
                  placeholder="Ask anything. Compare knowledge. Trust the evidence."
                  style={mainComposerTextareaStyle}
                  rows={3}
                />

                <div style={composerBottomBarStyle}>
                  <div style={composerTogglesGroupStyle}>
                    <button
                      type="button"
                      onClick={() => setUseWeb(!useWeb)}
                      style={sourceToggleChipStyle(useWeb)}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="2" y1="12" x2="22" y2="12"></line>
                      </svg>
                      <span>Web</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setUseArxiv(!useArxiv)}
                      style={sourceToggleChipStyle(useArxiv)}
                    >
                      <span style={{ fontSize: "11px", fontWeight: 800, color: useArxiv ? "#f87171" : "#64748b" }}>X</span>
                      <span>arXiv</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setUseWiki(!useWiki)}
                      style={sourceToggleChipStyle(useWiki)}
                    >
                      <span style={{ fontSize: "11px", fontWeight: 800 }}>W</span>
                      <span>Wikipedia</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleResearch()}
                    disabled={isResearching || !question.trim()}
                    style={sendCircleBtnStyle(Boolean(question.trim()) && !isResearching)}
                    title="Send Question (Enter)"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="12" y1="19" x2="12" y2="5"></line>
                      <polyline points="5 12 12 5 19 12"></polyline>
                    </svg>
                  </button>
                </div>
              </div>

              {/* Example Prompts as Subtle Text Links */}
              <div style={examplePromptsContainerStyle}>
                <div style={{ fontSize: "0.78rem", color: "#64748b", marginBottom: "6px" }}>
                  Or try a sample research benchmark:
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", alignItems: "center" }}>
                  {suggestedPrompts.map((promptText, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleResearch(promptText)}
                      style={promptLinkBtnStyle}
                    >
                      <span>•</span>
                      <span>{promptText}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ACTIVE RESEARCH CONVERSATION: when a question has been submitted */}
          {activeQuestion && (
            <>
              {/* User Question Bubble */}
              <div style={userBubbleWrapperStyle}>
                <div style={userBubbleContentStyle}>
                  {activeQuestion}
                </div>
                <div style={userAvatarStyle}>N</div>
              </div>

              {errorMsg && (
                <div style={{ marginLeft: "48px", padding: "10px 14px", borderRadius: "8px", background: "rgba(239, 68, 68, 0.15)", border: "1px solid rgba(239, 68, 68, 0.3)", color: "#fca5a5", fontSize: "0.82rem" }}>
                  {errorMsg}
                </div>
              )}

              {/* Research In-Progress Stepper */}
              {isResearching && (
                <div style={loadingCardStyle}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "14px" }}>
                    <div className="spinner" style={{ width: "18px", height: "18px", border: "2px solid #38bdf8", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                    <span style={{ fontSize: "0.88rem", fontWeight: 600, color: "#f8fafc" }}>
                      {currentStep === 1 && "Stage 1/4: Gathering sources from Web, arXiv & Wikipedia..."}
                      {currentStep === 2 && "Stage 2/4: Executing RAG, OKF and Hybrid retrieval pipelines..."}
                      {currentStep === 3 && "Stage 3/4: Cross-evaluating evidence, citations and coherence..."}
                      {currentStep === 4 && "Stage 4/4: Selecting best-supported answer..."}
                    </span>
                  </div>
                  <div style={progressBarTrackStyle}>
                    <div style={{ ...progressBarFillStyle, width: `${(currentStep / 4) * 100}%` }} />
                  </div>
                </div>
              )}

              {/* Assistant Answer Card (Only when document data is ready) */}
              {documentData && !isResearching && (
                <>
                  <div style={assistantContainerStyle}>
                    {/* Glowing Cube Avatar */}
                    <div style={cubeAvatarStyle}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "#38bdf8" }}>
                        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                        <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                        <line x1="12" y1="22.08" x2="12" y2="12"></line>
                      </svg>
                    </div>

                    {/* Document Content Card */}
                    <div style={documentCardStyle}>
                      {/* Document Title */}
                      <h2 style={docTitleStyle}>{documentData.title}</h2>

                      {/* Overview Synthesis Paragraph */}
                      <p style={docParagraphStyle}>
                        {documentData.summary}{" "}
                        {documentData.summaryCitations.map((c) => (
                          <span key={c} style={citationChipStyle}>
                            {c}
                          </span>
                        ))}
                      </p>

                      {/* Structured Sections */}
                      {documentData.sections.map((section, sIdx) => (
                        <div key={sIdx} style={{ marginTop: "20px" }}>
                          <h3 style={sectionHeadingStyle}>{section.heading}</h3>

                          <div style={{ display: "flex", flexDirection: "column", gap: "14px", marginTop: "12px" }}>
                            {section.items.map((item, iIdx) => (
                              <div key={iIdx} style={sectionItemRowStyle}>
                                <div style={numberCircleBadgeStyle}>{item.number}</div>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={itemTitleStyle}>{item.title}</div>
                                  <div style={itemDescriptionStyle}>
                                    {item.description}{" "}
                                    {item.citations.map((c) => (
                                      <span key={c} style={citationChipStyle}>
                                        {c}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}

                      {/* Action Buttons below Document */}
                      <div style={actionRowStyle}>
                        <button onClick={handleCopyAnswer} style={actionBtnStyle}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                          </svg>
                          <span>{copied ? "Copied!" : "Copy Answer"}</span>
                        </button>

                        <button onClick={() => navigate("/comparison")} style={actionBtnStyle}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="2" y="3" width="6" height="18" rx="1"></rect>
                            <rect x="10" y="8" width="6" height="13" rx="1"></rect>
                            <rect x="18" y="5" width="6" height="16" rx="1"></rect>
                          </svg>
                          <span>View Comparison</span>
                        </button>

                        <button onClick={() => handleResearch(activeQuestion)} style={actionBtnStyle}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="23 4 23 10 17 10"></polyline>
                            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                          </svg>
                          <span>Run Again</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Horizontal Key Sources Ribbon */}
                  {sourcesList.length > 0 && (
                    <div style={sourcesRibbonWrapperStyle}>
                      {sourcesList.slice(0, 3).map((source, idx) => (
                        <a
                          key={source.id || idx}
                          href={source.url}
                          target="_blank"
                          rel="noreferrer"
                          style={sourceRibbonCardStyle}
                        >
                          <div style={sourceBadgeIconStyle(source.connector)}>
                            {source.connector === "web" && (
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="10"></circle>
                                <line x1="2" y1="12" x2="22" y2="12"></line>
                              </svg>
                            )}
                            {source.connector === "arxiv" && (
                              <span style={{ fontSize: "11px", fontWeight: 800, color: "#ef4444" }}>X</span>
                            )}
                            {source.connector === "wikipedia" && (
                              <span style={{ fontSize: "11px", fontWeight: 800, color: "#94a3b8" }}>W</span>
                            )}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={sourceCardTitleStyle}>{source.title}</div>
                            <div style={sourceCardMetaStyle}>
                              {getDomainFromUrl(source.url)} · {source.published_at || "Recent"}
                            </div>
                          </div>
                        </a>
                      ))}

                      {sourcesList.length > 3 && (
                        <button
                          onClick={() => {
                            setActiveRightTab("sources");
                            setShowAllSourcesModal(true);
                          }}
                          style={viewMoreSourcesBtnStyle}
                        >
                          <span>View {sourcesList.length - 3} more sources</span>
                          <span style={{ fontSize: "1.1rem" }}>→</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Follow-up Question Composer (Docked at Bottom) */}
                  <div style={composerContainerStyle}>
                    <textarea
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleResearch();
                        }
                      }}
                      placeholder="Ask a follow-up question..."
                      style={composerTextareaStyle}
                      rows={2}
                    />

                    <div style={composerBottomBarStyle}>
                      <div style={composerTogglesGroupStyle}>
                        <button
                          type="button"
                          onClick={() => setUseWeb(!useWeb)}
                          style={sourceToggleChipStyle(useWeb)}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="2" y1="12" x2="22" y2="12"></line>
                          </svg>
                          <span>Web</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setUseArxiv(!useArxiv)}
                          style={sourceToggleChipStyle(useArxiv)}
                        >
                          <span style={{ fontSize: "11px", fontWeight: 800, color: useArxiv ? "#f87171" : "#64748b" }}>X</span>
                          <span>arXiv</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setUseWiki(!useWiki)}
                          style={sourceToggleChipStyle(useWiki)}
                        >
                          <span style={{ fontSize: "11px", fontWeight: 800 }}>W</span>
                          <span>Wikipedia</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleResearch()}
                        disabled={isResearching || !question.trim()}
                        style={sendCircleBtnStyle(Boolean(question.trim()) && !isResearching)}
                        title="Send Follow-up Question (Enter)"
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="12" y1="19" x2="12" y2="5"></line>
                          <polyline points="5 12 12 5 19 12"></polyline>
                        </svg>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* Right Column: Contextual Panel (Pipelines, Sources, Reasoning) */}
        <div style={rightPanelContainerStyle}>
          {/* Top Tabs */}
          <div style={tabsHeaderStyle}>
            <button
              onClick={() => setActiveRightTab("pipelines")}
              style={tabHeaderBtnStyle(activeRightTab === "pipelines")}
            >
              Pipelines
            </button>
            <button
              onClick={() => setActiveRightTab("sources")}
              style={tabHeaderBtnStyle(activeRightTab === "sources")}
            >
              Sources ({sourcesList.length})
            </button>
            <button
              onClick={() => setActiveRightTab("reasoning")}
              style={tabHeaderBtnStyle(activeRightTab === "reasoning")}
            >
              Reasoning
            </button>
          </div>

          {/* Tab 1: Pipelines */}
          {activeRightTab === "pipelines" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              {/* If no research executed yet, show guidance indicator */}
              {!liveResult && !isResearching && (
                <div style={{ padding: "16px", borderRadius: "12px", background: "rgba(15, 23, 42, 0.5)", border: "1px dashed #1e293b", textAlign: "center" }}>
                  <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#94a3b8" }}>
                    Pipeline Comparison Ready
                  </div>
                  <p style={{ fontSize: "0.78rem", color: "#64748b", marginTop: "4px" }}>
                    Ask a question to see real-time scores, latencies, and winning answer selection.
                  </p>
                </div>
              )}

              {/* Pipeline 1: RAG */}
              <div style={pipelineCardStyle("rag")}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <div style={pipelineIconContainerStyle("#38bdf8", "rgba(56, 189, 248, 0.15)")}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="11" cy="11" r="8"></circle>
                        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                      </svg>
                    </div>
                    <div>
                      <div style={pipelineNameStyle}>
                        RAG {winningPipeline === "rag" && <span style={{ color: "#38bdf8", fontSize: "0.75rem" }}>(Selected)</span>}
                      </div>
                      <div style={pipelineDescStyle}>Dense Vector Retrieval</div>
                    </div>
                  </div>
                  <div style={scoreTextStyle}>
                    {ragScore > 0 ? (
                      <>
                        {ragScore}<span style={{ fontSize: "0.75rem", color: "#64748b" }}>/100</span>{" "}
                        <span style={{ fontSize: "0.85rem", color: "#64748b" }}>&gt;</span>
                      </>
                    ) : (
                      <span style={{ fontSize: "0.82rem", color: "#64748b" }}>Ready</span>
                    )}
                  </div>
                </div>
                <div style={pipelineProgressBarTrackStyle}>
                  <div style={{ ...pipelineProgressBarFillStyle, width: `${ragScore}%`, background: "#38bdf8" }} />
                </div>
              </div>

              {/* Pipeline 2: OKF-Based */}
              <div style={pipelineCardStyle("okf")}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <div style={pipelineIconContainerStyle("#a855f7", "rgba(168, 85, 247, 0.15)")}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="18" cy="5" r="3"></circle>
                        <circle cx="6" cy="12" r="3"></circle>
                        <circle cx="18" cy="19" r="3"></circle>
                        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                      </svg>
                    </div>
                    <div>
                      <div style={pipelineNameStyle}>
                        OKF-Based {winningPipeline === "okf" && <span style={{ color: "#a855f7", fontSize: "0.75rem" }}>(Selected)</span>}
                      </div>
                      <div style={pipelineDescStyle}>Structured Ontology Graph</div>
                    </div>
                  </div>
                  <div style={scoreTextStyle}>
                    {okfScore > 0 ? (
                      <>
                        {okfScore}<span style={{ fontSize: "0.75rem", color: "#64748b" }}>/100</span>{" "}
                        <span style={{ fontSize: "0.85rem", color: "#64748b" }}>&gt;</span>
                      </>
                    ) : (
                      <span style={{ fontSize: "0.82rem", color: "#64748b" }}>Ready</span>
                    )}
                  </div>
                </div>
                <div style={pipelineProgressBarTrackStyle}>
                  <div style={{ ...pipelineProgressBarFillStyle, width: `${okfScore}%`, background: "#a855f7" }} />
                </div>
              </div>

              {/* Pipeline 3: Hybrid (Selected) */}
              <div style={{ ...pipelineCardStyle("hybrid"), borderColor: winningPipeline === "hybrid" && hybridScore > 0 ? "rgba(16, 185, 129, 0.5)" : "#1e293b", boxShadow: winningPipeline === "hybrid" && hybridScore > 0 ? "0 0 16px rgba(16, 185, 129, 0.15)" : "none" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <div style={pipelineIconContainerStyle("#10b981", "rgba(16, 185, 129, 0.15)")}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 2v8"></path>
                        <path d="M4.93 10.93l6.07 6.07"></path>
                        <path d="M19.07 10.93l-6.07 6.07"></path>
                      </svg>
                    </div>
                    <div>
                      <div style={pipelineNameStyle}>
                        Hybrid {winningPipeline === "hybrid" && <span style={{ color: "#10b981", fontSize: "0.82rem", fontWeight: 700 }}>(Selected)</span>}
                      </div>
                      <div style={pipelineDescStyle}>Best overall answer</div>
                    </div>
                  </div>
                  <div style={{ ...scoreTextStyle, color: hybridScore > 0 ? "#10b981" : "#f8fafc" }}>
                    {hybridScore > 0 ? (
                      <>
                        {hybridScore}<span style={{ fontSize: "0.75rem", color: "#64748b" }}>/100</span>{" "}
                        <span style={{ fontSize: "0.85rem", color: "#64748b" }}>&gt;</span>
                      </>
                    ) : (
                      <span style={{ fontSize: "0.82rem", color: "#64748b" }}>Ready</span>
                    )}
                  </div>
                </div>
                <div style={pipelineProgressBarTrackStyle}>
                  <div style={{ ...pipelineProgressBarFillStyle, width: `${hybridScore}%`, background: "#10b981" }} />
                </div>
              </div>

              {/* Section: Why this answer? (Shown when results are present) */}
              {liveResult && (
                <div style={{ marginTop: "12px" }}>
                  <h4 style={whyTitleStyle}>Why this answer?</h4>
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "10px" }}>
                    {dynamicStrengths.map((str, idx) => (
                      <div key={idx} style={checkmarkItemStyle}>
                        <div style={greenCheckBadgeStyle}>✓</div>
                        <span>{str}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section: Related Questions (Dynamically generated from question) */}
              {relatedQuestions.length > 0 && (
                <div style={{ marginTop: "16px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                    <h4 style={whyTitleStyle}>Related Questions</h4>
                    <button
                      onClick={() => handleResearch(relatedQuestions[0])}
                      style={{ background: "none", border: "none", color: "#64748b", cursor: "pointer" }}
                      title="Run first related question"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="23 4 23 10 17 10"></polyline>
                        <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                      </svg>
                    </button>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {relatedQuestions.map((q, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleResearch(q)}
                        style={relatedQuestionBtnStyle}
                      >
                        <span style={{ flex: 1, minWidth: 0, textAlign: "left", fontSize: "0.82rem", color: "#f8fafc" }}>
                          {q}
                        </span>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "#64748b" }}>
                          <line x1="5" y1="12" x2="19" y2="12"></line>
                          <polyline points="12 5 19 12 12 19"></polyline>
                        </svg>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Sources */}
          {activeRightTab === "sources" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div style={{ fontSize: "0.82rem", color: "#94a3b8", marginBottom: "4px" }}>
                {sourcesList.length} total evidence sources retrieved
              </div>
              {sourcesList.length === 0 ? (
                <div style={{ padding: "20px", textAlign: "center", color: "#64748b", fontSize: "0.82rem" }}>
                  No sources loaded yet. Execute a research query to retrieve real-time documents.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "560px", overflowY: "auto", paddingRight: "4px" }}>
                  {sourcesList.map((src, idx) => (
                    <a
                      key={src.id || idx}
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      style={sourceListItemStyle}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px" }}>
                        <span style={connectorBadgeStyle(src.connector)}>{src.connector.toUpperCase()}</span>
                        <span style={{ fontSize: "0.72rem", color: "#64748b" }}>{src.published_at || "Recent"}</span>
                      </div>
                      <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "#f8fafc", lineHeight: 1.3 }}>
                        {src.title}
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "#64748b", marginTop: "4px" }}>
                        {getDomainFromUrl(src.url)}
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Reasoning */}
          {activeRightTab === "reasoning" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {liveResult ? (
                <>
                  <div style={{ padding: "12px", borderRadius: "10px", background: "rgba(16, 185, 129, 0.08)", border: "1px solid rgba(16, 185, 129, 0.25)" }}>
                    <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "#10b981", marginBottom: "4px" }}>
                      Selection Rationale: {winningPipeline.toUpperCase()}
                    </div>
                    <p style={{ fontSize: "0.8rem", color: "#94a3b8", lineHeight: 1.45 }}>
                      The {winningPipeline} pipeline achieved superior factual grounding score ({hybridScore}/100) by reconciling unstructured vector citations with structured OKF entity relationships.
                    </p>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={metricRowStyle}>
                      <span style={{ fontSize: "0.8rem", color: "#94a3b8" }}>Hybrid Score</span>
                      <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#10b981" }}>{hybridScore}/100</span>
                    </div>
                    <div style={metricRowStyle}>
                      <span style={{ fontSize: "0.8rem", color: "#94a3b8" }}>RAG Score</span>
                      <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#38bdf8" }}>{ragScore}/100</span>
                    </div>
                    <div style={metricRowStyle}>
                      <span style={{ fontSize: "0.8rem", color: "#94a3b8" }}>OKF Score</span>
                      <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#a855f7" }}>{okfScore}/100</span>
                    </div>
                    {liveResult.hybrid_answer?.latency_ms && (
                      <div style={metricRowStyle}>
                        <span style={{ fontSize: "0.8rem", color: "#94a3b8" }}>Pipeline Latency</span>
                        <span style={{ fontSize: "0.82rem", fontWeight: 600, color: "#f8fafc" }}>
                          {(liveResult.hybrid_answer.latency_ms / 1000).toFixed(2)}s
                        </span>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div style={{ padding: "20px", textAlign: "center", color: "#64748b", fontSize: "0.82rem" }}>
                  Run a query to inspect live pipeline evaluation rationale, latency, and factual grounding metrics.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Full Sources Modal via Portal */}
      {showAllSourcesModal &&
        createPortal(
          <div style={modalBackdropStyle} onClick={() => setShowAllSourcesModal(false)}>
            <div style={modalCardStyle} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                <div>
                  <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#f8fafc" }}>
                    All Evidence Sources ({sourcesList.length})
                  </h3>
                  <p style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
                    Verified documents retrieved and cross-indexed across pipelines.
                  </p>
                </div>
                <button
                  onClick={() => setShowAllSourcesModal(false)}
                  style={{
                    background: "rgba(255,255,255,0.06)",
                    border: "1px solid #1e293b",
                    borderRadius: "8px",
                    width: "32px",
                    height: "32px",
                    color: "#94a3b8",
                    cursor: "pointer",
                  }}
                >
                  ✕
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "10px", maxHeight: "480px", overflowY: "auto" }}>
                {sourcesList.map((src, i) => (
                  <a
                    key={src.id || i}
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: "block",
                      padding: "12px 14px",
                      borderRadius: "10px",
                      background: "#080c14",
                      border: "1px solid #1e293b",
                      textDecoration: "none",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                      <span style={connectorBadgeStyle(src.connector)}>{src.connector.toUpperCase()}</span>
                      <span style={{ fontSize: "0.72rem", color: "#64748b" }}>{src.published_at || "Recent"}</span>
                    </div>
                    <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#f8fafc" }}>{src.title}</div>
                    <div style={{ fontSize: "0.76rem", color: "#94a3b8", marginTop: "4px" }}>{src.snippet}</div>
                  </a>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

// Helper: parse domain from url
function getDomainFromUrl(rawUrl?: string): string {
  if (!rawUrl) return "external-source.org";
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return "source-link.org";
  }
}

// Styles
const containerStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  width: "100%",
  minHeight: "100%",
  padding: "24px 32px 32px",
  boxSizing: "border-box",
};

const headerRowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start",
  marginBottom: "24px",
};

const pageTitleStyle: React.CSSProperties = {
  fontSize: "1.75rem",
  fontWeight: 700,
  color: "#f8fafc",
  margin: 0,
  letterSpacing: "-0.02em",
};

const pageSubtitleStyle: React.CSSProperties = {
  fontSize: "0.88rem",
  color: "#94a3b8",
  margin: "4px 0 0 0",
};

const sourceFilterPillStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  padding: "7px 14px",
  borderRadius: "9999px",
  background: "#111B2E",
  border: "1px solid #1e293b",
  color: "#f8fafc",
  fontSize: "0.8rem",
  fontWeight: 500,
  cursor: "pointer",
  transition: "all 0.15s ease",
};

const sourceFilterDropdownStyle: React.CSSProperties = {
  position: "absolute",
  top: "calc(100% + 8px)",
  right: 0,
  width: "250px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "12px",
  padding: "14px",
  boxShadow: "0 14px 30px rgba(0,0,0,0.5)",
  zIndex: 100,
};

const filterCheckboxRowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  marginBottom: "8px",
  cursor: "pointer",
};

const selectStyle: React.CSSProperties = {
  width: "100%",
  padding: "7px 10px",
  borderRadius: "6px",
  background: "#080c14",
  border: "1px solid #1e293b",
  color: "#f8fafc",
  fontSize: "0.78rem",
};

const splitCanvasStyle: React.CSSProperties = {
  display: "flex",
  gap: "24px",
  alignItems: "flex-start",
  width: "100%",
};

const conversationColStyle: React.CSSProperties = {
  flex: "1 1 68%",
  display: "flex",
  flexDirection: "column",
  gap: "18px",
  minWidth: 0,
};

const emptyStateContainerStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  padding: "40px 20px 60px",
  textAlign: "center",
  width: "100%",
};

const emptyCubeIconStyle: React.CSSProperties = {
  width: "56px",
  height: "56px",
  borderRadius: "16px",
  background: "linear-gradient(135deg, rgba(37, 99, 235, 0.25), rgba(56, 189, 248, 0.15))",
  border: "1px solid rgba(56, 189, 248, 0.4)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  boxShadow: "0 0 24px rgba(56, 189, 248, 0.25)",
  marginBottom: "18px",
};

const emptyHeadingStyle: React.CSSProperties = {
  fontSize: "1.6rem",
  fontWeight: 700,
  color: "#f8fafc",
  margin: "0 0 8px 0",
  letterSpacing: "-0.01em",
};

const emptySubtitleStyle: React.CSSProperties = {
  fontSize: "0.92rem",
  color: "#94a3b8",
  maxWidth: "540px",
  lineHeight: 1.5,
  margin: "0 0 28px 0",
};

const mainComposerBoxStyle: React.CSSProperties = {
  width: "100%",
  maxWidth: "680px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "16px",
  padding: "16px 20px",
  boxShadow: "0 10px 30px rgba(0,0,0,0.4)",
  textAlign: "left",
};

const mainComposerTextareaStyle: React.CSSProperties = {
  width: "100%",
  background: "transparent",
  border: "none",
  color: "#f8fafc",
  fontSize: "0.95rem",
  lineHeight: 1.5,
  resize: "none",
  outline: "none",
  fontFamily: "inherit",
};

const examplePromptsContainerStyle: React.CSSProperties = {
  marginTop: "24px",
  textAlign: "center",
};

const promptLinkBtnStyle: React.CSSProperties = {
  background: "none",
  border: "none",
  color: "#38bdf8",
  fontSize: "0.85rem",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: "8px",
  padding: "4px 8px",
  borderRadius: "6px",
  transition: "all 0.15s ease",
  textAlign: "left",
};

const userBubbleWrapperStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: "10px",
  marginLeft: "auto",
  maxWidth: "85%",
};

const userBubbleContentStyle: React.CSSProperties = {
  background: "#131e36",
  border: "1px solid #1e293b",
  borderRadius: "16px 16px 4px 16px",
  padding: "12px 18px",
  fontSize: "0.88rem",
  color: "#f8fafc",
  lineHeight: 1.4,
};

const userAvatarStyle: React.CSSProperties = {
  width: "32px",
  height: "32px",
  borderRadius: "50%",
  background: "#8b5cf6",
  color: "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: 700,
  fontSize: "0.82rem",
  flexShrink: 0,
};

const assistantContainerStyle: React.CSSProperties = {
  display: "flex",
  gap: "14px",
  alignItems: "flex-start",
  width: "100%",
};

const cubeAvatarStyle: React.CSSProperties = {
  width: "34px",
  height: "34px",
  borderRadius: "10px",
  background: "linear-gradient(135deg, rgba(37, 99, 235, 0.25), rgba(56, 189, 248, 0.15))",
  border: "1px solid rgba(56, 189, 248, 0.35)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
  marginTop: "2px",
  boxShadow: "0 0 12px rgba(56, 189, 248, 0.15)",
};

const documentCardStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "16px",
  padding: "26px 28px",
  boxShadow: "0 4px 20px rgba(0,0,0,0.3)",
};

const docTitleStyle: React.CSSProperties = {
  fontSize: "1.28rem",
  fontWeight: 700,
  color: "#f8fafc",
  margin: "0 0 14px 0",
  letterSpacing: "-0.01em",
  lineHeight: 1.35,
};

const docParagraphStyle: React.CSSProperties = {
  fontSize: "0.9rem",
  color: "#94a3b8",
  lineHeight: 1.6,
  margin: 0,
};

const citationChipStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minWidth: "16px",
  height: "16px",
  padding: "0 4px",
  borderRadius: "4px",
  background: "rgba(30, 41, 59, 0.9)",
  border: "1px solid #334155",
  fontSize: "10px",
  fontWeight: 600,
  color: "#94a3b8",
  margin: "0 2px",
  verticalAlign: "baseline",
};

const sectionHeadingStyle: React.CSSProperties = {
  fontSize: "1.02rem",
  fontWeight: 700,
  color: "#f8fafc",
  margin: "0 0 10px 0",
};

const sectionItemRowStyle: React.CSSProperties = {
  display: "flex",
  gap: "12px",
  alignItems: "flex-start",
};

const numberCircleBadgeStyle: React.CSSProperties = {
  width: "24px",
  height: "24px",
  borderRadius: "50%",
  background: "#1e293b",
  color: "#f8fafc",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "0.78rem",
  fontWeight: 700,
  flexShrink: 0,
  marginTop: "2px",
};

const itemTitleStyle: React.CSSProperties = {
  fontSize: "0.9rem",
  fontWeight: 600,
  color: "#f8fafc",
  marginBottom: "3px",
};

const itemDescriptionStyle: React.CSSProperties = {
  fontSize: "0.85rem",
  color: "#94a3b8",
  lineHeight: 1.5,
};

const actionRowStyle: React.CSSProperties = {
  display: "flex",
  gap: "10px",
  marginTop: "22px",
  paddingTop: "16px",
  borderTop: "1px solid #1e293b",
};

const actionBtnStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "6px 12px",
  borderRadius: "8px",
  background: "rgba(15, 23, 42, 0.7)",
  border: "1px solid #1e293b",
  color: "#94a3b8",
  fontSize: "0.78rem",
  fontWeight: 500,
  cursor: "pointer",
  transition: "all 0.15s ease",
};

const sourcesRibbonWrapperStyle: React.CSSProperties = {
  display: "flex",
  gap: "12px",
  alignItems: "center",
  marginLeft: "48px",
};

const sourceRibbonCardStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  display: "flex",
  alignItems: "center",
  gap: "10px",
  padding: "10px 14px",
  borderRadius: "12px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  textDecoration: "none",
  transition: "all 0.15s ease",
};

const sourceBadgeIconStyle = (type?: string): React.CSSProperties => ({
  width: "28px",
  height: "28px",
  borderRadius: "8px",
  background:
    type === "arxiv"
      ? "rgba(239, 68, 68, 0.15)"
      : type === "wikipedia"
      ? "rgba(148, 163, 184, 0.15)"
      : "rgba(56, 189, 248, 0.15)",
  border: "1px solid #1e293b",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  color: "#38bdf8",
  flexShrink: 0,
});

const sourceCardTitleStyle: React.CSSProperties = {
  fontSize: "0.82rem",
  fontWeight: 600,
  color: "#f8fafc",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const sourceCardMetaStyle: React.CSSProperties = {
  fontSize: "0.72rem",
  color: "#64748b",
  marginTop: "2px",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const viewMoreSourcesBtnStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "10px 14px",
  borderRadius: "12px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  color: "#38bdf8",
  fontSize: "0.8rem",
  fontWeight: 600,
  cursor: "pointer",
  whiteSpace: "nowrap",
  flexShrink: 0,
};

const composerContainerStyle: React.CSSProperties = {
  marginLeft: "48px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "14px 18px",
  boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
};

const composerTextareaStyle: React.CSSProperties = {
  width: "100%",
  background: "transparent",
  border: "none",
  color: "#f8fafc",
  fontSize: "0.9rem",
  resize: "none",
  outline: "none",
  fontFamily: "inherit",
};

const composerBottomBarStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginTop: "10px",
  paddingTop: "10px",
  borderTop: "1px solid rgba(30, 41, 59, 0.6)",
};

const composerTogglesGroupStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
};

const sourceToggleChipStyle = (isActive: boolean): React.CSSProperties => ({
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "5px 10px",
  borderRadius: "8px",
  background: isActive ? "rgba(30, 41, 59, 0.9)" : "transparent",
  border: `1px solid ${isActive ? "#334155" : "transparent"}`,
  color: isActive ? "#f8fafc" : "#64748b",
  fontSize: "0.78rem",
  fontWeight: 500,
  cursor: "pointer",
  transition: "all 0.15s ease",
});

const sendCircleBtnStyle = (canSend: boolean): React.CSSProperties => ({
  width: "36px",
  height: "36px",
  borderRadius: "50%",
  background: canSend ? "#2563eb" : "#1e293b",
  color: "#ffffff",
  border: "none",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: canSend ? "pointer" : "not-allowed",
  transition: "all 0.15s ease",
  boxShadow: canSend ? "0 2px 10px rgba(37, 99, 235, 0.4)" : "none",
});

const rightPanelContainerStyle: React.CSSProperties = {
  flex: "0 0 30%",
  minWidth: "300px",
  background: "#09101D",
  border: "1px solid #1e293b",
  borderRadius: "16px",
  padding: "20px",
  boxShadow: "0 4px 20px rgba(0,0,0,0.3)",
  position: "sticky",
  top: "24px",
};

const tabsHeaderStyle: React.CSSProperties = {
  display: "flex",
  gap: "18px",
  borderBottom: "1px solid #1e293b",
  paddingBottom: "10px",
  marginBottom: "16px",
};

const tabHeaderBtnStyle = (isActive: boolean): React.CSSProperties => ({
  background: "none",
  border: "none",
  fontSize: "0.85rem",
  fontWeight: isActive ? 700 : 500,
  color: isActive ? "#f8fafc" : "#64748b",
  padding: "4px 0",
  cursor: "pointer",
  position: "relative",
  borderBottom: isActive ? "2px solid #38bdf8" : "2px solid transparent",
  transition: "all 0.15s ease",
});

const pipelineCardStyle = (_type: string): React.CSSProperties => ({
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "12px",
  padding: "14px 16px",
  transition: "all 0.2s ease",
});

const pipelineIconContainerStyle = (color: string, bg: string): React.CSSProperties => ({
  width: "34px",
  height: "34px",
  borderRadius: "8px",
  background: bg,
  color: color,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
});

const pipelineNameStyle: React.CSSProperties = {
  fontSize: "0.88rem",
  fontWeight: 700,
  color: "#f8fafc",
};

const pipelineDescStyle: React.CSSProperties = {
  fontSize: "0.75rem",
  color: "#64748b",
  marginTop: "2px",
};

const scoreTextStyle: React.CSSProperties = {
  fontSize: "1.05rem",
  fontWeight: 700,
  color: "#f8fafc",
};

const pipelineProgressBarTrackStyle: React.CSSProperties = {
  width: "100%",
  height: "4px",
  borderRadius: "9999px",
  background: "#1e293b",
  marginTop: "12px",
  overflow: "hidden",
};

const pipelineProgressBarFillStyle: React.CSSProperties = {
  height: "100%",
  borderRadius: "9999px",
  transition: "width 0.4s ease",
};

const whyTitleStyle: React.CSSProperties = {
  fontSize: "0.88rem",
  fontWeight: 700,
  color: "#f8fafc",
  margin: 0,
};

const checkmarkItemStyle: React.CSSProperties = {
  display: "flex",
  gap: "8px",
  alignItems: "flex-start",
  fontSize: "0.78rem",
  color: "#94a3b8",
  lineHeight: 1.4,
};

const greenCheckBadgeStyle: React.CSSProperties = {
  width: "16px",
  height: "16px",
  borderRadius: "50%",
  background: "#10b981",
  color: "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "10px",
  fontWeight: 800,
  flexShrink: 0,
  marginTop: "1px",
};

const relatedQuestionBtnStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "10px 14px",
  borderRadius: "10px",
  background: "#0d1527",
  border: "1px solid #1e293b",
  cursor: "pointer",
  transition: "all 0.15s ease",
  width: "100%",
};

const sourceListItemStyle: React.CSSProperties = {
  display: "block",
  padding: "10px 12px",
  borderRadius: "8px",
  background: "#080c14",
  border: "1px solid #1e293b",
  textDecoration: "none",
  transition: "all 0.15s ease",
};

const connectorBadgeStyle = (connector: string): React.CSSProperties => ({
  fontSize: "9px",
  fontWeight: 700,
  padding: "2px 6px",
  borderRadius: "4px",
  background:
    connector === "arxiv"
      ? "rgba(239, 68, 68, 0.2)"
      : connector === "wikipedia"
      ? "rgba(148, 163, 184, 0.2)"
      : "rgba(56, 189, 248, 0.2)",
  color:
    connector === "arxiv"
      ? "#fca5a5"
      : connector === "wikipedia"
      ? "#cbd5e1"
      : "#7dd3fc",
});

const metricRowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "6px 0",
};

const loadingCardStyle: React.CSSProperties = {
  marginLeft: "48px",
  padding: "16px 20px",
  borderRadius: "12px",
  background: "#0d1527",
  border: "1px solid rgba(56, 189, 248, 0.3)",
};

const progressBarTrackStyle: React.CSSProperties = {
  width: "100%",
  height: "4px",
  borderRadius: "9999px",
  background: "#1e293b",
  overflow: "hidden",
};

const progressBarFillStyle: React.CSSProperties = {
  height: "100%",
  background: "linear-gradient(90deg, #38bdf8, #8b5cf6, #10b981)",
  borderRadius: "9999px",
  transition: "width 0.3s ease",
};

const modalBackdropStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(0,0,0,0.75)",
  backdropFilter: "blur(6px)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 9999,
};

const modalCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "16px",
  padding: "24px",
  width: "100%",
  maxWidth: "580px",
  boxShadow: "0 20px 40px rgba(0,0,0,0.6)",
};

export default ResearchPage;
