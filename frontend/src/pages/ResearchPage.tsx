import React, { useState } from "react";
import CircularScore from "../components/Common/CircularScore";

export const ResearchPage: React.FC = () => {
  const [question, setQuestion] = useState(
    "What are the latest developments in AI agents and what are the major limitations?"
  );
  const [useBrave, setUseBrave] = useState(true);
  const [useArxiv, setUseArxiv] = useState(true);
  const [useWiki, setUseWiki] = useState(true);
  const [timeRange, setTimeRange] = useState("Last 1 year");
  const [isResearching, setIsResearching] = useState(false);
  const [showFinalAnswer, setShowFinalAnswer] = useState(true);

  const handleResearch = () => {
    setIsResearching(true);
    setTimeout(() => {
      setIsResearching(false);
      setShowFinalAnswer(true);
    }, 1200);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "28px" }}>
      {/* 1. Research Query Card */}
      <div style={queryCardStyle}>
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
            style={researchBtnStyle}
            disabled={isResearching}
          >
            <span>{isResearching ? "Analyzing..." : "Research & Compare"}</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="5" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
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
              <span>Web (Brave)</span>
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
      </div>

      {/* 2. Three Visible Pipeline Cards */}
      <div style={pipelineGridStyle}>
        {/* RAG Pipeline Card */}
        <div style={{ ...pipelineCardStyle, border: "1px solid rgba(56, 189, 248, 0.3)" }}>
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
                <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>Answer</div>
              </div>
            </div>
            <CircularScore score={78} color="#38bdf8" />
          </div>

          <p style={cardDescStyle}>Finds relevant passages from source material.</p>

          <div style={cardFooterStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#10b981" }}></span>
              <span style={{ fontSize: "0.75rem", color: "#10b981", fontWeight: 500 }}>Ready</span>
            </div>
            <span style={{ fontSize: "0.75rem", color: "#64748b" }}>~ 12.3s</span>
          </div>
        </div>

        {/* OKF-Based Pipeline Card */}
        <div style={{ ...pipelineCardStyle, border: "1px solid rgba(168, 85, 247, 0.3)" }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <div style={{ ...iconWrapperStyle, background: "rgba(168, 85, 247, 0.15)", color: "#a855f7" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                  <polyline points="2 17 12 22 22 17"></polyline>
                  <polyline points="2 12 12 17 22 12"></polyline>
                </svg>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: "1rem", color: "#f8fafc" }}>OKF-Based</div>
                <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>Answer</div>
              </div>
            </div>
            <CircularScore score={84} color="#a855f7" />
          </div>

          <p style={cardDescStyle}>Uses structured, linked knowledge concepts.</p>

          <div style={cardFooterStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#10b981" }}></span>
              <span style={{ fontSize: "0.75rem", color: "#10b981", fontWeight: 500 }}>Ready</span>
            </div>
            <span style={{ fontSize: "0.75rem", color: "#64748b" }}>~ 14.1s</span>
          </div>
        </div>

        {/* Hybrid Pipeline Card */}
        <div style={{ ...pipelineCardStyle, border: "1px solid rgba(16, 185, 129, 0.4)", boxShadow: "0 0 20px rgba(16, 185, 129, 0.08)" }}>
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
                <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>Answer</div>
              </div>
            </div>
            <CircularScore score={92} color="#10b981" />
          </div>

          <p style={cardDescStyle}>Combines structured knowledge and source retrieval.</p>

          <div style={cardFooterStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#10b981" }}></span>
              <span style={{ fontSize: "0.75rem", color: "#10b981", fontWeight: 500 }}>Ready</span>
            </div>
            <span style={{ fontSize: "0.75rem", color: "#64748b" }}>~ 16.8s</span>
          </div>
        </div>
      </div>

      {/* 3. Progress Stepper Bar */}
      <div style={stepperContainerStyle}>
        {/* Step 1 */}
        <div style={stepItemStyle}>
          <div style={stepCircleDoneStyle}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </div>
          <span style={stepLabelDoneStyle}>1 Collecting Sources</span>
        </div>

        <div style={stepLineDoneStyle}></div>

        {/* Step 2 */}
        <div style={stepItemStyle}>
          <div style={stepCircleDoneStyle}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </div>
          <span style={stepLabelDoneStyle}>2 Running 3 Pipelines</span>
        </div>

        <div style={stepLineActiveStyle}></div>

        {/* Step 3 */}
        <div style={stepItemStyle}>
          <div style={stepCircleActiveStyle}>3</div>
          <span style={stepLabelActiveStyle}>3 Evaluating Answers</span>
        </div>

        <div style={stepLineInactiveStyle}></div>

        {/* Step 4 */}
        <div style={stepItemStyle}>
          <div style={stepCircleInactiveStyle}>4</div>
          <span style={stepLabelInactiveStyle}>4 Selecting Best Answer</span>
        </div>
      </div>

      {/* 4. Final Answer / Detailed View Section */}
      {showFinalAnswer && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <h2 style={{ fontSize: "1.2rem", fontWeight: 700, color: "#f8fafc" }}>
                3. Final Answer / Detailed View
              </h2>
              <p style={{ fontSize: "0.8rem", color: "#94a3b8" }}>
                View the best-supported answer with sources and reasoning
              </p>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button style={actionIconBtnStyle} title="Copy Answer">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                </svg>
              </button>
              <button style={actionIconBtnStyle} title="Bookmark">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
                </svg>
              </button>
              <button style={actionIconBtnStyle} title="Share">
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
            <div style={answerMainCol}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
                <span style={winnerBadgeStyle}>
                  Winner Final Answer (from Hybrid Pipeline)
                </span>
              </div>

              <h3 style={{ fontSize: "1.25rem", fontWeight: 700, color: "#ffffff", marginBottom: "14px" }}>
                Latest Developments in AI Agents and Their Limitations
              </h3>

              <div style={answerParagraphStyle}>
                AI agents have made significant progress in 2024, with advancements in reasoning, tool use,
                memory, and multi-agent collaboration. Frameworks such as OpenAI's Agent capabilities,
                AutoGen, and LangChain are enabling more capable agents that can plan, use external tools,<sup>[1]</sup>
                and work in teams. Recent research also shows improvements in long-term memory and real-world
                applications across coding, research, and automation.<sup>[2][3]</sup>
              </div>

              <div style={answerParagraphStyle}>
                However, important limitations remain, including reliability, factual accuracy, safety, high<sup>[4]</sup>
                computational cost, and challenges in complex real-world environments. Current agents can still
                make errors, struggle with long-term planning, and may generate biased or unsafe outputs.<sup>[5]</sup>
              </div>

              {/* Tags */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", margin: "16px 0 24px" }}>
                {["Latest developments", "Key frameworks", "Major limitations", "Real-world applications"].map((tag) => (
                  <span key={tag} style={tagStyle}>
                    {tag}
                  </span>
                ))}
              </div>

              {/* Key Sources List */}
              <div style={{ borderTop: "1px solid #1e293b", paddingTop: "18px" }}>
                <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#f8fafc", marginBottom: "12px" }}>
                  Key Sources (5 of 12)
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  <SourceCard
                    num="1"
                    title="OpenAI introduces new agent capabilities"
                    url="openai.com"
                    date="May 15, 2024"
                    icon="🌐"
                  />
                  <SourceCard
                    num="2"
                    title="AutoGen: Enabling Next-Gen LLM Agents"
                    url="arxiv.org"
                    date="Apr 25, 2024"
                    icon="📄"
                  />
                  <SourceCard
                    num="3"
                    title="A Survey of LLM-based Agents"
                    url="arxiv.org"
                    date="Mar 10, 2024"
                    icon="📄"
                  />
                  <SourceCard
                    num="4"
                    title="AI Agent Limitations - Wikipedia"
                    url="wikipedia.org"
                    date="May 1, 2024"
                    icon="📖"
                  />
                  <SourceCard
                    num="5"
                    title="Recent advances in multi-agent systems"
                    url="nature.com"
                    date="Apr 22, 2024"
                    icon="🔬"
                  />
                </div>
              </div>
            </div>

            {/* Right Col: Why this answer? */}
            <div style={whyAnswerCol}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
                <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#f8fafc" }}>Why this answer?</div>
                <CircularScore score={92} size={68} color="#10b981" />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <ReasonItem text="Highest factual correctness (92 vs 78 vs 84)" />
                <ReasonItem text="Most complete coverage" />
                <ReasonItem text="Uses recent and diverse sources" />
                <ReasonItem text="Better handling of contradictions" />
                <ReasonItem text="Provides balanced view with clear limitations" />
              </div>

              <button style={viewAllSourcesBtnStyle}>
                <span>View all sources</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const SourceCard: React.FC<{ num: string; title: string; url: string; date: string; icon: string }> = ({
  num,
  title,
  url,
  date,
  icon,
}) => (
  <div style={sourceCardStyle}>
    <div style={sourceNumStyle}>{num}</div>
    <span style={{ fontSize: "1rem" }}>{icon}</span>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={sourceTitleStyle}>{title}</div>
      <div style={sourceMetaStyle}>
        {url} • {date}
      </div>
    </div>
  </div>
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
  padding: "14px 140px 14px 16px",
  color: "#f8fafc",
  fontSize: "0.92rem",
  lineHeight: 1.5,
  resize: "vertical",
  outline: "none",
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

const answerParagraphStyle: React.CSSProperties = {
  fontSize: "0.88rem",
  color: "#cbd5e1",
  lineHeight: 1.65,
  marginBottom: "14px",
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

export default ResearchPage;
