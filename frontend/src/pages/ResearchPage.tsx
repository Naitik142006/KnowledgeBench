import React, { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { askResearch, fetchSessionDetail, fetchSuggestions } from "../api/research";
import type {
  CitationItem,
  ChatMessage,
  ResearchAskResponse,
  SuggestionItem,
  SuggestionMode,
} from "../api/research";
import { fetchCollections } from "../api/library";
import type { CollectionItem } from "../api/library";
import { useAuthStore } from "../store/useAuthStore";
import { useToast } from "../components/ui/ToastProvider";

export const ResearchPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { showToast } = useToast();

  // Scope & Filter States
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>("");
  const [enableWebDiscovery, setEnableWebDiscovery] = useState<boolean>(true);

  // Conversation & Session States
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [lastAskResponse, setLastAskResponse] = useState<ResearchAskResponse | null>(null);
  const [conversationSummary, setConversationSummary] = useState<string | null>(null);
  const [isSummaryExpanded, setIsSummaryExpanded] = useState<boolean>(false);

  // Right Drawer States
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(true);
  const [drawerTab, setDrawerTab] = useState<"sources" | "connections">("sources");
  const [activeCitationHighlight, setActiveCitationHighlight] = useState<number | null>(null);
  const [activeDrawerMessageId, setActiveDrawerMessageId] = useState<string | null>(null);

  // Dynamic suggested questions state
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [suggestionMode, setSuggestionMode] = useState<SuggestionMode>("auto");
  const [activeSuggestionSource, setActiveSuggestionSource] = useState<"library" | "trending" | "unavailable" | null>(null);
  const [hasLibrarySuggestions, setHasLibrarySuggestions] = useState<boolean>(false);
  const [loadingSuggestions, setLoadingSuggestions] = useState<boolean>(false);
  const suggestionsGenRef = useRef<number>(0);

  // Thread generation counter invalidates stale in-flight fetches/submissions on New Thread or session switch
  const threadGenRef = useRef<number>(0);

  // Composer focus state
  const [isComposerFocused, setIsComposerFocused] = useState<boolean>(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const resetThread = (clearUrl = false) => {
    threadGenRef.current += 1;
    setSessionId(null);
    setMessages([]);
    setLastAskResponse(null);
    setConversationSummary(null);
    setIsSummaryExpanded(false);
    setActiveDrawerMessageId(null);
    setActiveCitationHighlight(null);
    setDrawerTab("sources");
    setIsSubmitting(false);
    if (clearUrl && searchParams.get("session_id")) {
      navigate("/", { replace: true });
    }
  };

  const loadSuggestions = (mode: SuggestionMode, refresh = false) => {
    const reqGen = ++suggestionsGenRef.current;
    setLoadingSuggestions(true);
    fetchSuggestions({
      collectionId: isAuthenticated && selectedCollectionId ? selectedCollectionId : undefined,
      mode: isAuthenticated ? mode : "trending",
      refresh,
    })
      .then((resp) => {
        if (reqGen !== suggestionsGenRef.current) return;
        setSuggestions(resp.items || []);
        setActiveSuggestionSource(resp.mode);
        setHasLibrarySuggestions(resp.has_library_suggestions);
      })
      .catch((err) => {
        if (reqGen !== suggestionsGenRef.current) return;
        console.error("Failed to load research suggestions", err);
        setSuggestions([]);
        setActiveSuggestionSource("unavailable");
      })
      .finally(() => {
        if (reqGen === suggestionsGenRef.current) {
          setLoadingSuggestions(false);
        }
      });
  };

  useEffect(() => {
    loadSuggestions(suggestionMode, false);
    return () => {
      suggestionsGenRef.current += 1;
    };
  }, [isAuthenticated, selectedCollectionId, suggestionMode]);

  // Load collections only when signed in (avoids signed-out 401 console errors)
  useEffect(() => {
    if (!isAuthenticated) {
      setCollections([]);
      setSelectedCollectionId("");
      resetThread(false);
      return;
    }
    fetchCollections()
      .then((data) => setCollections(data))
      .catch((err) => console.error("Failed to load collections", err));
  }, [isAuthenticated]);

  // Check if session_id is passed in URL query param
  useEffect(() => {
    const sessionParam = searchParams.get("session_id");
    const reqGen = ++threadGenRef.current;
    if (sessionParam) {
      setSessionId(sessionParam);
      setIsSubmitting(false);
      fetchSessionDetail(sessionParam)
        .then((detail) => {
          if (reqGen !== threadGenRef.current) return;
          const loaded = detail.messages || [];
          setMessages(loaded);
          const lastAsst = [...loaded].reverse().find((m) => m.role === "assistant");
          setActiveDrawerMessageId(lastAsst?.id ?? null);
          setLastAskResponse(null);
          setConversationSummary(detail.conversation_summary || null);
          setIsSummaryExpanded(false);
          if (detail.collection_id) setSelectedCollectionId(detail.collection_id);
        })
        .catch((err) => {
          if (reqGen !== threadGenRef.current) return;
          console.error("Failed to load session detail", err);
          showToast({ type: "error", title: "Error", message: "Failed to load past research session" });
        });
    }
    return () => {
      threadGenRef.current += 1;
    };
  }, [searchParams]);

  // Scroll to bottom when messages update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSubmitting]);

  // Handle Question Submission
  const handleSubmit = async (overridePrompt?: string, forceWebDiscovery?: boolean) => {
    const q = (overridePrompt || question).trim();
    if (!q || isSubmitting) return;

    const userMessage: ChatMessage = {
      id: "user-" + Date.now(),
      role: "user",
      content: q,
      created_at: new Date().toISOString(),
    };

    const reqGen = threadGenRef.current;
    const useWebDiscovery = forceWebDiscovery ?? enableWebDiscovery;
    setMessages((prev) => [...prev, userMessage]);
    setQuestion("");
    setIsSubmitting(true);

    try {
      const resp = await askResearch(
        q,
        selectedCollectionId || undefined,
        sessionId || undefined,
        useWebDiscovery
      );
      if (reqGen !== threadGenRef.current) return;

      setSessionId(resp.session_id);
      setLastAskResponse(resp);
      setActiveDrawerMessageId(resp.message_id);
      if (resp.conversation_summary) {
        setConversationSummary(resp.conversation_summary);
      }

      const assistantMessage: ChatMessage = {
        id: resp.message_id,
        role: "assistant",
        content: resp.answer,
        citations: resp.citations,
        retrieval_metadata: {
          knowledge_enrichment: resp.knowledge_enrichment,
          diagnostics: resp.diagnostics,
        },
        created_at: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err: any) {
      if (reqGen !== threadGenRef.current) return;
      console.error("Research ask failed:", err);
      showToast({ type: "error", title: "Query Failed", message: err?.response?.data?.detail || "Research query failed. Check server logs." });
    } finally {
      if (reqGen === threadGenRef.current) {
        setIsSubmitting(false);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCitationClick = (citationNumber: number, messageId?: string) => {
    if (messageId) {
      setActiveDrawerMessageId(messageId);
    }
    setActiveCitationHighlight(citationNumber);
    setIsDrawerOpen(true);
    setDrawerTab("sources");
    window.setTimeout(() => {
      const el = document.getElementById(`citation-card-${citationNumber}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 50);
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    showToast({ type: "success", title: "Copied", message: "Answer copied to clipboard!" });
  };

  const handleExportMarkdown = (msg: ChatMessage) => {
    let md = `# Research Synthesis\n\n${msg.content}\n\n`;
    if (msg.citations && msg.citations.length > 0) {
      md += `## Sources & Citations\n`;
      msg.citations.forEach((c) => {
        md += `- **[${c.number}]** *${c.document_title}*, ${c.authors} (p. ${c.page_number})\n`;
        md += `  > "${c.passage}"\n\n`;
      });
    }
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `research-synthesis-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast({ type: "success", title: "Exported", message: "Exported as Markdown document" });
  };

  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === "assistant") || null;
  const activeDrawerMessage =
    (activeDrawerMessageId
      ? messages.find((m) => m.id === activeDrawerMessageId && m.role === "assistant")
      : null) || lastAssistantMsg;

  const isShowingLastAsk =
    Boolean(lastAskResponse) && activeDrawerMessage?.id === lastAskResponse?.message_id;

  const activeCitations: CitationItem[] =
    (isShowingLastAsk ? lastAskResponse?.citations : activeDrawerMessage?.citations) || [];

  const activeKnowledge =
    (isShowingLastAsk
      ? lastAskResponse?.knowledge_enrichment
      : activeDrawerMessage?.retrieval_metadata?.knowledge_enrichment) || null;

  // Safe inline renderer: handles **bold**, *italic*, `code`, simple $X$ math, and clickable [1] / [1, 2] citation pills
  const renderInlineWithCitations = (line: string, messageId: string, keyPrefix: string) => {
    const tokens = line.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\$[A-Za-z0-9_^{}\\]+\$|\[\d+(?:\s*,\s*\d+)*\])/g);
    return tokens.map((tok, idx) => {
      if (tok.startsWith("$") && tok.endsWith("$") && tok.length > 2) {
        return (
          <em key={`${keyPrefix}-m-${idx}`} style={{ color: "#e2e8f0", fontStyle: "italic", fontFamily: "Georgia, serif" }}>
            {tok.slice(1, -1)}
          </em>
        );
      }
      if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
        return (
          <strong key={`${keyPrefix}-b-${idx}`} style={{ color: "#ffffff", fontWeight: 700 }}>
            {renderInlineWithCitations(tok.slice(2, -2), messageId, `${keyPrefix}-bi-${idx}`)}
          </strong>
        );
      }
      if (tok.startsWith("*") && tok.endsWith("*") && !tok.startsWith("**") && tok.length > 2) {
        return (
          <em key={`${keyPrefix}-i-${idx}`} style={{ color: "#e2e8f0", fontStyle: "italic" }}>
            {renderInlineWithCitations(tok.slice(1, -1), messageId, `${keyPrefix}-ii-${idx}`)}
          </em>
        );
      }
      if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
        return (
          <code
            key={`${keyPrefix}-c-${idx}`}
            style={{
              background: "#1e293b",
              color: "#7dd3fc",
              padding: "1px 5px",
              borderRadius: "4px",
              fontSize: "0.84em",
              fontFamily: "monospace",
            }}
          >
            {tok.slice(1, -1)}
          </code>
        );
      }
      const citMatch = tok.match(/^\[(\d+(?:\s*,\s*\d+)*)\]$/);
      if (citMatch) {
        const nums = citMatch[1].split(",").map((n) => parseInt(n.trim(), 10)).filter((n) => !Number.isNaN(n));
        return (
          <React.Fragment key={`${keyPrefix}-cit-${idx}`}>
            {nums.map((num) => (
              <button
                key={`${keyPrefix}-${idx}-${num}`}
                onClick={() => handleCitationClick(num, messageId)}
                title={`View Source [${num}]`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background:
                    activeDrawerMessage?.id === messageId && activeCitationHighlight === num
                      ? "rgba(56, 189, 248, 0.35)"
                      : "rgba(56, 189, 248, 0.15)",
                  color: "#38bdf8",
                  border: "1px solid rgba(56, 189, 248, 0.4)",
                  borderRadius: "4px",
                  padding: "1px 6px",
                  margin: "0 2px",
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                [{num}]
              </button>
            ))}
          </React.Fragment>
        );
      }
      return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{tok}</React.Fragment>;
    });
  };

  // Safe block Markdown renderer: ## / ### headings, bullet/numbered lists, paragraphs
  const renderTextWithCitations = (text: string, messageId: string) => {
    const lines = (text || "").split(/\r?\n/);
    const nodes: React.ReactNode[] = [];
    let bulletItems: React.ReactNode[] = [];
    let orderedItems: React.ReactNode[] = [];

    const flushLists = (keyIdx: number) => {
      if (bulletItems.length > 0) {
        nodes.push(
          <ul key={`ul-${keyIdx}`} style={{ margin: "6px 0 12px", paddingLeft: "20px", display: "flex", flexDirection: "column", gap: "6px" }}>
            {bulletItems}
          </ul>
        );
        bulletItems = [];
      }
      if (orderedItems.length > 0) {
        nodes.push(
          <ol key={`ol-${keyIdx}`} style={{ margin: "6px 0 12px", paddingLeft: "20px", display: "flex", flexDirection: "column", gap: "6px" }}>
            {orderedItems}
          </ol>
        );
        orderedItems = [];
      }
    };

    lines.forEach((rawLine, i) => {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        flushLists(i);
        return;
      }
      const cleanedHeading = trimmed.replace(/^\*\*(\s*#{1,4}\s+.*)\*\*$/, "$1");
      const headingMatch = cleanedHeading.match(/^(#{1,4})\s+(.*)$/);
      if (headingMatch) {
        flushLists(i);
        nodes.push(
          <h3
            key={`h-${i}`}
            style={{
              fontSize: headingMatch[1].length <= 2 ? "1.02rem" : "0.94rem",
              fontWeight: 700,
              color: "#e2e8f0",
              margin: "16px 0 6px",
            }}
          >
            {renderInlineWithCitations(headingMatch[2], messageId, `h-${i}`)}
          </h3>
        );
        return;
      }
      const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
      if (bulletMatch) {
        if (orderedItems.length > 0) flushLists(i);
        bulletItems.push(
          <li key={`li-${i}`} style={{ lineHeight: "1.65" }}>
            {renderInlineWithCitations(bulletMatch[1], messageId, `li-${i}`)}
          </li>
        );
        return;
      }
      const orderedMatch = trimmed.match(/^\d+\.\s+(.*)$/);
      if (orderedMatch) {
        if (bulletItems.length > 0) flushLists(i);
        orderedItems.push(
          <li key={`oli-${i}`} style={{ lineHeight: "1.65" }}>
            {renderInlineWithCitations(orderedMatch[1], messageId, `oli-${i}`)}
          </li>
        );
        return;
      }
      flushLists(i);
      nodes.push(
        <p key={`p-${i}`} style={{ margin: "0 0 10px", lineHeight: "1.7" }}>
          {renderInlineWithCitations(trimmed, messageId, `p-${i}`)}
        </p>
      );
    });
    flushLists(lines.length);
    return nodes;
  };

  return (
    <div style={containerStyle}>
      {/* Main Research Workspace */}
      <div style={workspaceStyle}>
        {/* Top Scope Bar */}
        <div style={scopeBarStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.8rem", color: "#94a3b8", fontWeight: 600 }}>Scope:</span>
            <select
              id="research-scope-select"
              name="researchScope"
              value={selectedCollectionId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedCollectionId(nextId);
                if (sessionId || messages.length > 0) {
                  resetThread(true);
                  showToast({
                    type: "info",
                    title: "Scope Updated",
                    message: "Started a new chat for the selected collection.",
                  });
                }
              }}
              style={selectStyle}
            >
              <option value="">📚 All Library Documents</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  📁 {c.name} ({c.document_count} {c.document_count === 1 ? "paper" : "papers"})
                </option>
              ))}
            </select>

            <label style={toggleLabelStyle}>
              <input
                id="research-arxiv-toggle"
                name="enableWebDiscovery"
                type="checkbox"
                checked={enableWebDiscovery}
                onChange={(e) => setEnableWebDiscovery(e.target.checked)}
                style={{ accentColor: "#38bdf8", cursor: "pointer" }}
              />
              <span style={{ fontSize: "0.78rem", color: "#cbd5e1" }}>
                Search arXiv if library lacks answers
              </span>
            </label>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              onClick={() => resetThread(true)}
              disabled={!sessionId && messages.length === 0}
              style={{
                ...resetSessionBtnStyle,
                opacity: !sessionId && messages.length === 0 ? 0.45 : 1,
                cursor: !sessionId && messages.length === 0 ? "default" : "pointer",
              }}
              title="Start a new chat"
            >
              + New Chat
            </button>

            <button
              onClick={() => setIsDrawerOpen(!isDrawerOpen)}
              style={{
                ...drawerToggleBtnStyle,
                background: isDrawerOpen ? "rgba(56, 189, 248, 0.15)" : "#0d1527",
                borderColor: isDrawerOpen ? "#38bdf8" : "#1e293b",
                color: isDrawerOpen ? "#38bdf8" : "#94a3b8",
              }}
              title="Toggle Sources & Knowledge Drawer"
            >
              <span>{isDrawerOpen ? "Hide Context" : "Show Context"}</span>
              <span style={{ fontSize: "0.7rem", padding: "1px 6px", background: "#1e293b", borderRadius: "10px" }}>
                {activeCitations.length} cited
              </span>
            </button>
          </div>
        </div>

        {/* Message Stream */}
        <div style={conversationContainerStyle}>
          {messages.length === 0 ? (
            <div style={welcomeHeroStyle}>
              <div style={iconBadgeStyle}>
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path>
                  <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>
                </svg>
              </div>
              <h2 style={{ fontSize: "1.45rem", fontWeight: 700, color: "#f8fafc", margin: "12px 0 6px" }}>
                Research Knowledge Intelligence
              </h2>
              <p style={{ fontSize: "0.88rem", color: "#94a3b8", maxWidth: "600px", lineHeight: "1.55", margin: "0 auto 20px" }}>
                Ask questions across your research library and get clear answers backed by exact
                passages, page citations, and connected concepts from your papers.
              </p>

              <div style={{ width: "100%", maxWidth: "700px", textAlign: "left" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    marginBottom: "12px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        color: "#64748b",
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                      }}
                    >
                      {activeSuggestionSource === "library"
                        ? "Suggested From Your Library"
                        : "Trending on arXiv"}
                    </span>
                    {isAuthenticated && hasLibrarySuggestions && (
                      <div style={suggestionToggleGroupStyle}>
                        <button
                          type="button"
                          onClick={() => setSuggestionMode("library")}
                          style={{
                            ...suggestionToggleBtnStyle,
                            background:
                              activeSuggestionSource === "library"
                                ? "rgba(56, 189, 248, 0.16)"
                                : "transparent",
                            color: activeSuggestionSource === "library" ? "#38bdf8" : "#94a3b8",
                          }}
                        >
                          Your Library
                        </button>
                        <button
                          type="button"
                          onClick={() => setSuggestionMode("trending")}
                          style={{
                            ...suggestionToggleBtnStyle,
                            background:
                              activeSuggestionSource === "trending" ||
                              suggestionMode === "trending"
                                ? "rgba(168, 85, 247, 0.18)"
                                : "transparent",
                            color:
                              activeSuggestionSource === "trending" ||
                              suggestionMode === "trending"
                                ? "#c084fc"
                                : "#94a3b8",
                          }}
                        >
                          Trending
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      loadSuggestions(
                        activeSuggestionSource === "library" ? "library" : "trending",
                        true
                      )
                    }
                    disabled={loadingSuggestions}
                    style={{
                      ...suggestionRefreshBtnStyle,
                      opacity: loadingSuggestions ? 0.55 : 1,
                      cursor: loadingSuggestions ? "default" : "pointer",
                    }}
                    title="Show different suggested questions"
                  >
                    ↻ {loadingSuggestions ? "Loading..." : "Refresh"}
                  </button>
                </div>

                {loadingSuggestions && suggestions.length === 0 ? (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    {[0, 1, 2, 3].map((i) => (
                      <div
                        key={i}
                        style={{
                          ...suggestedCardStyle,
                          height: "84px",
                          background: "rgba(13, 21, 39, 0.7)",
                          color: "#475569",
                          display: "flex",
                          alignItems: "center",
                          cursor: "default",
                        }}
                      >
                        Loading suggestions...
                      </div>
                    ))}
                  </div>
                ) : suggestions.length > 0 ? (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    {suggestions.map((item, idx) => (
                      <button
                        key={`${item.source}-${idx}-${item.question}`}
                        type="button"
                        onClick={() =>
                          handleSubmit(item.question, item.source === "trending_arxiv" ? true : undefined)
                        }
                        title={item.paper_title || item.question}
                        style={suggestedCardStyle}
                      >
                        <div style={{ display: "flex", alignItems: "flex-start", gap: "6px" }}>
                          <span
                            style={{
                              color: item.source === "trending_arxiv" ? "#c084fc" : "#38bdf8",
                              flexShrink: 0,
                              marginTop: "1px",
                            }}
                          >
                            {item.source === "trending_arxiv" ? "↗" : "✦"}
                          </span>
                          <span>{item.question}</span>
                        </div>
                        <div style={suggestionTagStyle}>{item.tag}</div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div
                    style={{
                      ...suggestedCardStyle,
                      textAlign: "center",
                      color: "#94a3b8",
                      cursor: "default",
                      padding: "18px 16px",
                    }}
                  >
                    Live trending topics are temporarily unavailable. Try refreshing or ask any question below.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
              {conversationSummary && (
                <div style={summaryCardStyle}>
                  <button
                    type="button"
                    onClick={() => setIsSummaryExpanded((v) => !v)}
                    style={summaryToggleBtnStyle}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ color: "#38bdf8" }}>📝</span>
                      <span>Earlier Conversation Summary</span>
                    </span>
                    <span style={{ fontSize: "0.72rem", color: "#94a3b8" }}>
                      {isSummaryExpanded ? "Hide ▲" : "Show ▼"}
                    </span>
                  </button>
                  {isSummaryExpanded && (
                    <div style={summaryBodyStyle}>
                      {renderTextWithCitations(conversationSummary, "conversation-summary")}
                    </div>
                  )}
                </div>
              )}
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: msg.role === "user" ? "flex-end" : "flex-start",
                  }}
                >
                  {msg.role === "user" ? (
                    <div style={userBubbleStyle}>
                      <div style={{ fontSize: "0.75rem", color: "#94a3b8", marginBottom: "4px" }}>
                        Research Query
                      </div>
                      <div style={{ fontSize: "0.95rem", color: "#f8fafc", lineHeight: "1.5" }}>
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div style={assistantCardStyle}>
                      {/* Related Concepts Tag */}
                      {msg.retrieval_metadata?.knowledge_enrichment?.is_enriched && (
                        <div style={knowledgeBannerStyle}>
                          <span style={{ color: "#a855f7", fontWeight: 700, fontSize: "0.75rem" }}>
                            ✦ Related concepts:
                          </span>
                          <span style={{ fontSize: "0.75rem", color: "#cbd5e1" }}>
                            {msg.retrieval_metadata.knowledge_enrichment.activated_concepts
                              ?.map((c: any) => c.name)
                              .join(", ")}
                          </span>
                        </div>
                      )}

                      {/* Unified Answer Content */}
                      <div style={answerContentStyle}>
                        {renderTextWithCitations(msg.content, msg.id)}
                      </div>

                      {/* Action Bar */}
                      <div style={actionBarContainerStyle}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <button
                            onClick={() => handleCopy(msg.content)}
                            style={actionBtnStyle}
                            title="Copy answer"
                          >
                            📋 Copy
                          </button>
                          <button
                            onClick={() => handleExportMarkdown(msg)}
                            style={actionBtnStyle}
                            title="Export as Markdown"
                          >
                            📥 Export Markdown
                          </button>
                          <button
                            onClick={() => navigate("/explorer")}
                            style={{ ...actionBtnStyle, color: "#a855f7" }}
                            title="Open Knowledge Explorer"
                          >
                            🕸 Explore Connections
                          </button>
                        </div>

                        {msg.citations && msg.citations.length > 0 && (
                          <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                            {msg.citations.length} {msg.citations.length === 1 ? "source" : "sources"} cited
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {isSubmitting && (
                <div style={assistantCardStyle}>
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", color: "#38bdf8" }}>
                    <div style={spinnerStyle} />
                    <span style={{ fontSize: "0.85rem", fontWeight: 500 }}>
                      Searching your library and preparing a cited answer...
                    </span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Question Composer */}
        <div style={composerContainerStyle}>
          <div
            style={{
              ...composerBoxStyle,
              borderColor: isComposerFocused ? "#38bdf8" : "#1e293b",
              boxShadow: isComposerFocused ? "0 0 16px rgba(56, 189, 248, 0.2)" : "none",
            }}
          >
            <textarea
              id="research-question-input"
              name="researchQuestion"
              ref={textareaRef}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
              onFocus={() => setIsComposerFocused(true)}
              onBlur={() => setIsComposerFocused(false)}
              placeholder="Ask a question across your research library..."
              rows={2}
              style={textareaStyle}
            />
            <div style={composerFooterStyle}>
              <span style={{ fontSize: "0.72rem", color: "#64748b" }}>
                Press <kbd style={kbdStyle}>Enter</kbd> to ask, <kbd style={kbdStyle}>Shift + Enter</kbd> for newline
              </span>
              <button
                onClick={() => handleSubmit()}
                disabled={!question.trim() || isSubmitting}
                style={{
                  ...submitBtnStyle,
                  opacity: !question.trim() || isSubmitting ? 0.5 : 1,
                  cursor: !question.trim() || isSubmitting ? "not-allowed" : "pointer",
                }}
              >
                {isSubmitting ? "Synthesizing..." : "Ask Question ➔"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Right Contextual Drawer */}
      <AnimatePresence>
        {isDrawerOpen && (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 380, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            style={drawerStyle}
          >
            <div style={drawerHeaderStyle}>
              <div style={tabGroupStyle}>
                <button
                  onClick={() => setDrawerTab("sources")}
                  style={{
                    ...tabBtnStyle,
                    color: drawerTab === "sources" ? "#38bdf8" : "#94a3b8",
                    borderBottomColor: drawerTab === "sources" ? "#38bdf8" : "transparent",
                  }}
                >
                  Sources ({activeCitations.length})
                </button>
                <button
                  onClick={() => setDrawerTab("connections")}
                  style={{
                    ...tabBtnStyle,
                    color: drawerTab === "connections" ? "#a855f7" : "#94a3b8",
                    borderBottomColor: drawerTab === "connections" ? "#a855f7" : "transparent",
                  }}
                >
                  Connections
                </button>
              </div>
              <button
                onClick={() => setIsDrawerOpen(false)}
                style={closeBtnStyle}
                title="Close Drawer"
              >
                ✕
              </button>
            </div>

            <div style={drawerBodyStyle}>
              {/* TAB 1: SOURCES */}
              {drawerTab === "sources" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  {activeCitations.length === 0 ? (
                    <div style={emptyDrawerStyle}>
                      No citations cited in current conversation. Ask a research question to retrieve evidence passages.
                    </div>
                  ) : (
                    activeCitations.map((c) => {
                      const isHighlighted = activeCitationHighlight === c.number;
                      return (
                        <div
                          key={c.number}
                          id={`citation-card-${c.number}`}
                          style={{
                            ...citationCardStyle,
                            borderColor: isHighlighted ? "#38bdf8" : "#1e293b",
                            background: isHighlighted ? "rgba(56, 189, 248, 0.08)" : "#0d1527",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "6px" }}>
                            <span style={citationBadgeStyle}>[{c.number}]</span>
                            <span style={{ fontSize: "0.72rem", color: "#64748b" }}>
                              Page {c.page_number}
                            </span>
                          </div>
                          <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "#f8fafc", marginBottom: "2px" }}>
                            {c.document_title}
                          </div>
                          <div style={{ fontSize: "0.72rem", color: "#94a3b8", marginBottom: "8px" }}>
                            {c.authors || "Academic Source"}
                          </div>
                          <blockquote style={excerptBlockquoteStyle}>
                            "{c.passage}"
                          </blockquote>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* TAB 2: RELATED CONCEPTS & CONNECTIONS */}
              {drawerTab === "connections" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <div style={{ fontSize: "0.78rem", color: "#94a3b8", lineHeight: "1.5" }}>
                    Related concepts and links discovered across your research library for this answer.
                  </div>

                  {activeKnowledge?.activated_concepts && activeKnowledge.activated_concepts.length > 0 ? (
                    activeKnowledge.activated_concepts.map((concept: any, idx: number) => (
                      <div key={idx} style={conceptCardStyle}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                          <span style={{ fontSize: "0.82rem", fontWeight: 600, color: "#a855f7" }}>
                            {concept.name}
                          </span>
                          <span style={conceptTypePillStyle}>
                            {concept.type || "Concept"}
                          </span>
                        </div>
                        <p style={{ fontSize: "0.74rem", color: "#cbd5e1", margin: 0, lineHeight: "1.4" }}>
                          {concept.description}
                        </p>
                      </div>
                    ))
                  ) : (
                    <div style={emptyDrawerStyle}>
                      No cross-paper concept links were needed for this question.
                    </div>
                  )}

                  {activeKnowledge?.relations && activeKnowledge.relations.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
                        Links ({activeKnowledge.relations.length})
                      </div>
                      {activeKnowledge.relations.map((rel: any, idx: number) => {
                        const fmt = (s: string) =>
                          (s || "").replace(/[-_]+/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
                        return (
                          <div key={idx} style={conceptCardStyle}>
                            <div style={{ fontSize: "0.75rem", color: "#f8fafc", fontWeight: 600 }}>
                              {fmt(rel.source)} →{" "}
                              <span style={{ color: "#38bdf8" }}>{(rel.relation_type || "").replace(/_/g, " ")}</span> →{" "}
                              {fmt(rel.target)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <button
                    onClick={() => navigate("/explorer")}
                    style={openExplorerBtnStyle}
                  >
                    Open Knowledge Explorer ➔
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// Styles
const containerStyle: React.CSSProperties = {
  display: "flex",
  height: "100%",
  background: "#080c14",
  overflow: "hidden",
};

const workspaceStyle: React.CSSProperties = {
  flex: 1,
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
  borderRight: "1px solid #1e293b",
};

const scopeBarStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "12px 24px",
  background: "#0a0f1d",
  borderBottom: "1px solid #1e293b",
};

const selectStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  color: "#f8fafc",
  fontSize: "0.8rem",
  padding: "6px 12px",
  outline: "none",
  cursor: "pointer",
};

const toggleLabelStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  cursor: "pointer",
};

const resetSessionBtnStyle: React.CSSProperties = {
  background: "rgba(255, 255, 255, 0.05)",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  color: "#94a3b8",
  fontSize: "0.78rem",
  padding: "6px 10px",
  cursor: "pointer",
};

const drawerToggleBtnStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  border: "1px solid",
  borderRadius: "6px",
  fontSize: "0.78rem",
  padding: "6px 12px",
  cursor: "pointer",
  transition: "all 0.15s ease",
};

const conversationContainerStyle: React.CSSProperties = {
  flex: 1,
  overflowY: "auto",
  padding: "24px 32px",
};

const welcomeHeroStyle: React.CSSProperties = {
  textAlign: "center",
  padding: "16px 16px 8px",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
};

const iconBadgeStyle: React.CSSProperties = {
  width: "60px",
  height: "60px",
  borderRadius: "16px",
  background: "rgba(56, 189, 248, 0.1)",
  border: "1px solid rgba(56, 189, 248, 0.25)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const suggestedCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "12px 14px",
  color: "#cbd5e1",
  fontSize: "0.8rem",
  textAlign: "left",
  cursor: "pointer",
  lineHeight: "1.45",
  transition: "all 0.15s ease",
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  gap: "8px",
};

const suggestionToggleGroupStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  padding: "2px",
  gap: "2px",
};

const suggestionToggleBtnStyle: React.CSSProperties = {
  border: "none",
  borderRadius: "4px",
  padding: "3px 8px",
  fontSize: "0.72rem",
  fontWeight: 600,
  cursor: "pointer",
  transition: "all 0.15s ease",
};

const suggestionRefreshBtnStyle: React.CSSProperties = {
  background: "rgba(255, 255, 255, 0.04)",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  color: "#94a3b8",
  fontSize: "0.72rem",
  fontWeight: 600,
  padding: "4px 10px",
  transition: "all 0.15s ease",
};

const suggestionTagStyle: React.CSSProperties = {
  fontSize: "0.68rem",
  color: "#64748b",
  fontWeight: 600,
  paddingLeft: "18px",
};

const userBubbleStyle: React.CSSProperties = {
  maxWidth: "70%",
  background: "rgba(2, 132, 199, 0.15)",
  border: "1px solid rgba(56, 189, 248, 0.3)",
  borderRadius: "12px",
  padding: "12px 16px",
};

const summaryCardStyle: React.CSSProperties = {
  background: "rgba(13, 21, 39, 0.85)",
  border: "1px solid rgba(56, 189, 248, 0.22)",
  borderRadius: "10px",
  overflow: "hidden",
};

const summaryToggleBtnStyle: React.CSSProperties = {
  width: "100%",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "10px 14px",
  background: "transparent",
  border: "none",
  color: "#cbd5e1",
  fontSize: "0.78rem",
  fontWeight: 600,
  cursor: "pointer",
};

const summaryBodyStyle: React.CSSProperties = {
  padding: "0 14px 12px",
  fontSize: "0.8rem",
  color: "#94a3b8",
  lineHeight: "1.6",
  whiteSpace: "pre-wrap",
  borderTop: "1px solid rgba(30, 41, 59, 0.7)",
  paddingTop: "10px",
};

const assistantCardStyle: React.CSSProperties = {
  width: "100%",
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "12px",
  padding: "20px 24px",
  boxShadow: "0 4px 20px rgba(0, 0, 0, 0.25)",
};

const knowledgeBannerStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: "8px",
  background: "rgba(168, 85, 247, 0.1)",
  border: "1px solid rgba(168, 85, 247, 0.25)",
  borderRadius: "6px",
  padding: "6px 12px",
  marginBottom: "14px",
};

const answerContentStyle: React.CSSProperties = {
  fontSize: "0.92rem",
  color: "#f8fafc",
  lineHeight: "1.7",
};

const actionBarContainerStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginTop: "18px",
  paddingTop: "12px",
  borderTop: "1px solid #1e293b",
};

const actionBtnStyle: React.CSSProperties = {
  background: "rgba(255, 255, 255, 0.04)",
  border: "1px solid #1e293b",
  borderRadius: "6px",
  color: "#94a3b8",
  fontSize: "0.75rem",
  padding: "5px 10px",
  cursor: "pointer",
};

const composerContainerStyle: React.CSSProperties = {
  padding: "16px 24px 20px",
  background: "#080c14",
  borderTop: "1px solid #1e293b",
};

const composerBoxStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid",
  borderRadius: "10px",
  padding: "12px 16px",
  transition: "all 0.2s ease",
};

const textareaStyle: React.CSSProperties = {
  width: "100%",
  background: "transparent",
  border: "none",
  outline: "none",
  color: "#f8fafc",
  fontSize: "0.9rem",
  resize: "none",
  fontFamily: "inherit",
};

const composerFooterStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginTop: "8px",
};

const kbdStyle: React.CSSProperties = {
  background: "#1e293b",
  padding: "2px 5px",
  borderRadius: "4px",
  fontSize: "0.7rem",
  color: "#94a3b8",
};

const submitBtnStyle: React.CSSProperties = {
  background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
  border: "1px solid rgba(56, 189, 248, 0.4)",
  borderRadius: "6px",
  color: "#ffffff",
  fontSize: "0.82rem",
  fontWeight: 600,
  padding: "8px 16px",
  boxShadow: "0 2px 8px rgba(2, 132, 199, 0.3)",
};

const drawerStyle: React.CSSProperties = {
  width: "380px",
  background: "#0a0f1d",
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
};

const drawerHeaderStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  borderBottom: "1px solid #1e293b",
  padding: "0 12px 0 16px",
};

const tabGroupStyle: React.CSSProperties = {
  display: "flex",
  gap: "12px",
};

const tabBtnStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  borderBottom: "2px solid",
  padding: "14px 4px",
  fontSize: "0.8rem",
  fontWeight: 600,
  cursor: "pointer",
};

const closeBtnStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  color: "#64748b",
  fontSize: "1rem",
  cursor: "pointer",
  padding: "4px 8px",
};

const drawerBodyStyle: React.CSSProperties = {
  flex: 1,
  overflowY: "auto",
  padding: "16px",
};

const citationCardStyle: React.CSSProperties = {
  border: "1px solid",
  borderRadius: "8px",
  padding: "12px",
  transition: "all 0.2s ease",
};

const citationBadgeStyle: React.CSSProperties = {
  color: "#38bdf8",
  fontWeight: 700,
  fontSize: "0.78rem",
};

const excerptBlockquoteStyle: React.CSSProperties = {
  margin: 0,
  padding: "6px 8px",
  background: "rgba(0, 0, 0, 0.2)",
  borderLeft: "2px solid #38bdf8",
  fontSize: "0.75rem",
  color: "#cbd5e1",
  fontStyle: "italic",
  lineHeight: "1.4",
};

const conceptCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "12px",
};

const conceptTypePillStyle: React.CSSProperties = {
  fontSize: "0.68rem",
  background: "rgba(168, 85, 247, 0.15)",
  color: "#c084fc",
  padding: "2px 6px",
  borderRadius: "4px",
  border: "1px solid rgba(168, 85, 247, 0.3)",
};

const openExplorerBtnStyle: React.CSSProperties = {
  background: "rgba(168, 85, 247, 0.12)",
  border: "1px solid rgba(168, 85, 247, 0.3)",
  borderRadius: "6px",
  color: "#c084fc",
  fontSize: "0.8rem",
  fontWeight: 600,
  padding: "8px 12px",
  cursor: "pointer",
  marginTop: "12px",
  textAlign: "center",
};

const emptyDrawerStyle: React.CSSProperties = {
  fontSize: "0.8rem",
  color: "#64748b",
  textAlign: "center",
  padding: "32px 16px",
  lineHeight: "1.5",
};

const spinnerStyle: React.CSSProperties = {
  width: "18px",
  height: "18px",
  borderRadius: "50%",
  border: "2px solid rgba(56, 189, 248, 0.2)",
  borderTopColor: "#38bdf8",
  animation: "spin 0.8s linear infinite",
};

export default ResearchPage;
