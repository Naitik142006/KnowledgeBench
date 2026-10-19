import React from "react";

interface CircularScoreProps {
  score?: number | null;
  maxScore?: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  sublabel?: string;
}

export const CircularScore: React.FC<CircularScoreProps> = ({
  score,
  maxScore = 100,
  size = 56,
  strokeWidth = 4,
  color = "#3b82f6",
  sublabel = "/100",
}) => {
  const isUnset = score === null || score === undefined;
  const numScore = isUnset ? 0 : score;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(Math.max(numScore / maxScore, 0), 1);
  const strokeDashoffset = isUnset ? circumference : circumference - progress * circumference;

  return (
    <div style={{ position: "relative", width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        {/* Background track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="rgba(255, 255, 255, 0.08)"
          strokeWidth={strokeWidth}
          fill="none"
        />
        {/* Progress stroke */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 0.6s ease" }}
        />
      </svg>
      {/* Central label */}
      <div style={{ position: "absolute", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: size > 70 ? "1.25rem" : "0.92rem", fontWeight: 700, color: "#f8fafc", lineHeight: 1 }}>
          {isUnset ? "–" : score}
        </span>
        {sublabel && (
          <span style={{ fontSize: size > 70 ? "0.68rem" : "0.6rem", color: "#64748b", marginTop: "1px" }}>
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
};

export default CircularScore;
