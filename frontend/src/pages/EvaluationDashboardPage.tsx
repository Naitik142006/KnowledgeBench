import React, { useState } from "react";

export const EvaluationDashboardPage: React.FC = () => {
  const [timeFilter, setTimeFilter] = useState("Last 30 days");
  const [isRunning, setIsRunning] = useState(false);

  const handleRunBenchmark = () => {
    setIsRunning(true);
    setTimeout(() => {
      setIsRunning(false);
    }, 1500);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Top Controls Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "12px" }}>
        <select
          value={timeFilter}
          onChange={(e) => setTimeFilter(e.target.value)}
          style={selectStyle}
        >
          <option value="Last 7 days">Last 7 days</option>
          <option value="Last 30 days">Last 30 days</option>
          <option value="Last 90 days">Last 90 days</option>
          <option value="All time">All time</option>
        </select>

        <button
          onClick={handleRunBenchmark}
          style={runBenchmarkBtnStyle}
          disabled={isRunning}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="5 3 19 12 5 21 5 3"></polygon>
          </svg>
          <span>{isRunning ? "Running Benchmark..." : "Run Benchmark"}</span>
        </button>
      </div>

      {/* 4 Stat Cards Row */}
      <div style={statsGridStyle}>
        <StatCard title="Total Questions" value="120" delta="+ 12%" isPositive={true} />
        <StatCard title="Avg. Best Answer Score" value="87 / 100" delta="+ 5%" isPositive={true} />
        <StatCard title="Total API Cost" value="$8.42" delta="- 18%" isPositive={true} />
        <StatCard title="Total Runs" value="530" delta="+ 24%" isPositive={true} />
      </div>

      {/* 3 Visualizations Row */}
      <div style={chartsGridStyle}>
        {/* Chart 1: Average Answer Score Trend */}
        <div style={chartCardStyle}>
          <div style={chartHeaderStyle}>
            <div style={chartTitleStyle}>Average Answer Score Trend</div>
            <div style={legendRowStyle}>
              <LegendDot color="#38bdf8" label="RAG" />
              <LegendDot color="#a855f7" label="OKF" />
              <LegendDot color="#10b981" label="Hybrid" />
            </div>
          </div>

          <div style={{ position: "relative", width: "100%", height: "200px" }}>
            <svg width="100%" height="100%" viewBox="0 0 360 180" preserveAspectRatio="none">
              {/* Grid lines */}
              <line x1="30" y1="30" x2="350" y2="30" stroke="#1e293b" strokeDasharray="2,2" />
              <text x="5" y="34" fill="#64748b" fontSize="10">100</text>

              <line x1="30" y1="75" x2="350" y2="75" stroke="#1e293b" strokeDasharray="2,2" />
              <text x="10" y="79" fill="#64748b" fontSize="10">80</text>

              <line x1="30" y1="120" x2="350" y2="120" stroke="#1e293b" strokeDasharray="2,2" />
              <text x="10" y="124" fill="#64748b" fontSize="10">60</text>

              {/* RAG Line (Blue) */}
              <polyline
                points="40,110 110,95 180,105 250,88 320,80"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.5"
              />
              {[ [40,110], [110,95], [180,105], [250,88], [320,80] ].map(([cx, cy], i) => (
                <circle key={`rag-${i}`} cx={cx} cy={cy} r="3.5" fill="#38bdf8" />
              ))}

              {/* OKF Line (Purple) */}
              <polyline
                points="40,95 110,85 180,82 250,75 320,68"
                fill="none"
                stroke="#a855f7"
                strokeWidth="2.5"
              />
              {[ [40,95], [110,85], [180,82], [250,75], [320,68] ].map(([cx, cy], i) => (
                <circle key={`okf-${i}`} cx={cx} cy={cy} r="3.5" fill="#a855f7" />
              ))}

              {/* Hybrid Line (Emerald) */}
              <polyline
                points="40,80 110,65 180,55 250,48 320,40"
                fill="none"
                stroke="#10b981"
                strokeWidth="2.5"
              />
              {[ [40,80], [110,65], [180,55], [250,48], [320,40] ].map(([cx, cy], i) => (
                <circle key={`hyb-${i}`} cx={cx} cy={cy} r="3.5" fill="#10b981" />
              ))}

              {/* X Axis Labels */}
              <text x="35" y="155" fill="#64748b" fontSize="9">Apr 1</text>
              <text x="105" y="155" fill="#64748b" fontSize="9">Apr 8</text>
              <text x="175" y="155" fill="#64748b" fontSize="9">Apr 15</text>
              <text x="245" y="155" fill="#64748b" fontSize="9">Apr 22</text>
              <text x="315" y="155" fill="#64748b" fontSize="9">Apr 30</text>
            </svg>
          </div>
        </div>

        {/* Chart 2: Pipeline Win Rate (Donut Chart) */}
        <div style={chartCardStyle}>
          <div style={chartHeaderStyle}>
            <div style={chartTitleStyle}>Pipeline Win Rate</div>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: "200px" }}>
            <div style={{ position: "relative", width: "140px", height: "140px", flexShrink: 0 }}>
              <svg width="140" height="140" viewBox="0 0 100 100" style={{ transform: "rotate(-90deg)" }}>
                {/* 58% Hybrid (Emerald) = circumference 2*pi*38 ~ 238.76. 58% is ~138.5 */}
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="15"
                  strokeDasharray="138.5 238.76"
                  strokeDashoffset="0"
                />
                {/* 27% OKF (Purple) = 64.4 offset by 138.5 */}
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#a855f7"
                  strokeWidth="15"
                  strokeDasharray="64.4 238.76"
                  strokeDashoffset="-138.5"
                />
                {/* 15% RAG (Blue) = 35.8 offset by 202.9 */}
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="15"
                  strokeDasharray="35.8 238.76"
                  strokeDashoffset="-202.9"
                />
              </svg>

              <div style={donutCenterTextStyle}>
                <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#f8fafc" }}>120</div>
                <div style={{ fontSize: "0.6rem", color: "#64748b" }}>Questions</div>
              </div>
            </div>

            {/* Win percentages */}
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "110px" }}>
              <div style={winRowStyle}>
                <span style={{ width: "8px", height: "8px", borderRadius: "2px", background: "#10b981" }}></span>
                <span style={{ fontSize: "0.8rem", color: "#cbd5e1" }}>Hybrid</span>
                <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#10b981", marginLeft: "auto" }}>58%</span>
              </div>
              <div style={winRowStyle}>
                <span style={{ width: "8px", height: "8px", borderRadius: "2px", background: "#a855f7" }}></span>
                <span style={{ fontSize: "0.8rem", color: "#cbd5e1" }}>OKF</span>
                <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#a855f7", marginLeft: "auto" }}>27%</span>
              </div>
              <div style={winRowStyle}>
                <span style={{ width: "8px", height: "8px", borderRadius: "2px", background: "#38bdf8" }}></span>
                <span style={{ fontSize: "0.8rem", color: "#cbd5e1" }}>RAG</span>
                <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#38bdf8", marginLeft: "auto" }}>15%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Chart 3: Category Performance */}
        <div style={chartCardStyle}>
          <div style={chartHeaderStyle}>
            <div style={chartTitleStyle}>Category Performance</div>
            <div style={legendRowStyle}>
              <LegendDot color="#10b981" label="Hybrid" />
              <LegendDot color="#a855f7" label="OKF" />
              <LegendDot color="#38bdf8" label="RAG" />
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "14px", marginTop: "12px" }}>
            <BarCategoryRow
              label="Factual Correctness"
              hybrid={92}
              okf={84}
              rag={78}
            />
            <BarCategoryRow
              label="Citation Support"
              hybrid={90}
              okf={86}
              rag={80}
            />
            <BarCategoryRow
              label="Completeness"
              hybrid={89}
              okf={83}
              rag={75}
            />
            <BarCategoryRow
              label="Freshness"
              hybrid={88}
              okf={70}
              rag={75}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

const StatCard: React.FC<{ title: string; value: string; delta: string; isPositive: boolean }> = ({
  title,
  value,
  delta,
  isPositive,
}) => (
  <div style={statCardStyle}>
    <div style={{ fontSize: "0.78rem", color: "#94a3b8", marginBottom: "6px" }}>{title}</div>
    <div style={{ fontSize: "1.45rem", fontWeight: 700, color: "#ffffff", letterSpacing: "-0.02em" }}>{value}</div>
    <div style={{ display: "flex", alignItems: "center", gap: "4px", marginTop: "6px" }}>
      <span style={{ fontSize: "0.75rem", color: isPositive ? "#10b981" : "#ef4444", fontWeight: 600 }}>
        {delta}
      </span>
    </div>
  </div>
);

const LegendDot: React.FC<{ color: string; label: string }> = ({ color, label }) => (
  <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
    <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: color }}></span>
    <span style={{ fontSize: "0.7rem", color: "#94a3b8" }}>{label}</span>
  </div>
);

const BarCategoryRow: React.FC<{ label: string; hybrid: number; okf: number; rag: number }> = ({
  label,
  hybrid,
  okf,
  rag,
}) => (
  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.74rem" }}>
      <span style={{ color: "#cbd5e1", fontWeight: 500 }}>{label}</span>
      <span style={{ color: "#64748b" }}>{hybrid} / {okf} / {rag}</span>
    </div>
    <div style={{ display: "flex", height: "6px", borderRadius: "3px", overflow: "hidden", background: "#1e293b", gap: "2px" }}>
      <div style={{ width: `${hybrid * 0.35}%`, background: "#10b981" }}></div>
      <div style={{ width: `${okf * 0.35}%`, background: "#a855f7" }}></div>
      <div style={{ width: `${rag * 0.35}%`, background: "#38bdf8" }}></div>
    </div>
  </div>
);

/* Styles */
const selectStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "8px",
  padding: "7px 14px",
  color: "#cbd5e1",
  fontSize: "0.82rem",
  outline: "none",
};

const runBenchmarkBtnStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  background: "#2563eb",
  color: "#ffffff",
  border: "none",
  borderRadius: "8px",
  padding: "8px 16px",
  fontSize: "0.82rem",
  fontWeight: 600,
  cursor: "pointer",
  boxShadow: "0 2px 8px rgba(37, 99, 235, 0.4)",
};

const statsGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(4, 1fr)",
  gap: "16px",
};

const statCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "12px",
  padding: "16px 20px",
};

const chartsGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(3, 1fr)",
  gap: "18px",
};

const chartCardStyle: React.CSSProperties = {
  background: "#0d1527",
  border: "1px solid #1e293b",
  borderRadius: "14px",
  padding: "20px",
  minHeight: "260px",
};

const chartHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  marginBottom: "16px",
};

const chartTitleStyle: React.CSSProperties = {
  fontSize: "0.88rem",
  fontWeight: 700,
  color: "#f8fafc",
};

const legendRowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
};

const donutCenterTextStyle: React.CSSProperties = {
  position: "absolute",
  top: "50%",
  left: "50%",
  transform: "translate(-50%, -50%)",
  textAlign: "center",
};

const winRowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
};

export default EvaluationDashboardPage;
