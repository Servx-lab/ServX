import { useState } from "react";
import { motion } from "framer-motion";
import { useExposureSummary } from "@/features/exposure/hooks";

// Categories the exposure scanner reports (ExposureCategory in the API)
const allSources = [
  { key: "network", name: "Network Exposure" },
  { key: "web_headers", name: "Web Security Headers" },
  { key: "dns", name: "DNS & Email" },
  { key: "cloud_storage", name: "Cloud Storage" },
  { key: "iam", name: "Identity & Access" },
];

const severities = [
  { key: "CRITICAL", color: "Red" },
  { key: "HIGH", color: "Orange" },
  { key: "MEDIUM", color: "Yellow" },
  { key: "LOW", color: "Green" },
  { key: "INFO", color: "Blue" },
] as const;

const FlowVisualization = () => {
  const [hoveredSource, setHoveredSource] = useState<number | null>(null);
  const { data } = useExposureSummary();
  const open = data?.assets.total ? data.openFindings : undefined;
  // Only what a scan really looks at: a category nobody checked must not read as 0 findings
  const sources = allSources.filter(({ key }) => data?.checkedCategories.includes(key));

  const centerX = 700;
  const centerY = 300;
  const sourceStartX = 60;
  const sourceSpacing = 100;
  const startY = centerY - ((sources.length - 1) * sourceSpacing) / 2;

  const getSourceY = (i: number) => startY + i * sourceSpacing;

  const generatePath = (index: number) => {
    const sy = getSourceY(index);
    const dotX = 240;
    const cp1x = dotX + 80;
    const cp2x = centerX - 100;
    return `M ${dotX} ${sy} C ${cp1x} ${sy}, ${cp2x} ${centerY}, ${centerX} ${centerY}`;
  };

  // Right-side output paths
  const generateOutputPath = (endY: number) => {
    const startX = centerX;
    const endX = 1400;
    const cp1x = centerX + 100;
    const cp2x = endX - 80;
    return `M ${startX} ${centerY} C ${cp1x} ${centerY}, ${cp2x} ${endY}, ${endX} ${endY}`;
  };

  // One line per severity that has open findings, as wide as its share of them
  const outputPaths = severities.flatMap(({ key, color }, i) => {
    const count = open?.bySeverity[key];
    return count ? [{ color, endY: 100 + i * 100, width: 3 + 12 * (count / open.total) }] : [];
  });

  return (
    <div className="relative w-full h-full">
      <svg
        viewBox="0 0 1400 600"
        className="w-full h-full overflow-visible"
        style={{}}
        shapeRendering="geometricPrecision"
      >
        <defs>
          <radialGradient id="centerGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.15" />
            <stop offset="70%" stopColor="#3B82F6" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="centerRing" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="transparent" />
            <stop offset="85%" stopColor="transparent" />
            <stop offset="90%" stopColor="#3B82F6" stopOpacity="0.4" />
            <stop offset="95%" stopColor="#3B82F6" stopOpacity="0.1" />
            <stop offset="100%" stopColor="transparent" />
          </radialGradient>
          <filter id="glowBlue" filterUnits="userSpaceOnUse" x="0" y="0" width="1400" height="600">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="glowRed">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          {/* userSpaceOnUse: the line at centre height is flat, and SVG does not draw bounding-box gradients on those */}
          <linearGradient id="lineGradBlue" gradientUnits="userSpaceOnUse" x1="240" y1="0" x2="700" y2="0">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="outputRed" gradientUnits="userSpaceOnUse" x1="700" y1="0" x2="1400" y2="0">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.3" />
            <stop offset="40%" stopColor="#EF4444" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#EF4444" stopOpacity="0.8" />
          </linearGradient>
          <linearGradient id="outputOrange" gradientUnits="userSpaceOnUse" x1="700" y1="0" x2="1400" y2="0">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.3" />
            <stop offset="40%" stopColor="#F97316" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#F97316" stopOpacity="0.8" />
          </linearGradient>
          <linearGradient id="outputBlue" gradientUnits="userSpaceOnUse" x1="700" y1="0" x2="1400" y2="0">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.3" />
            <stop offset="40%" stopColor="#60A5FA" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#60A5FA" stopOpacity="0.8" />
          </linearGradient>
          <linearGradient id="outputGreen" gradientUnits="userSpaceOnUse" x1="700" y1="0" x2="1400" y2="0">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.3" />
            <stop offset="40%" stopColor="#10B981" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.8" />
          </linearGradient>
          <linearGradient id="outputYellow" gradientUnits="userSpaceOnUse" x1="700" y1="0" x2="1400" y2="0">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.3" />
            <stop offset="40%" stopColor="#F59E0B" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.8" />
          </linearGradient>
        </defs>

        {/* Center glow */}
        <circle cx={centerX} cy={centerY} r="160" fill="url(#centerGlow)" />
        <circle cx={centerX} cy={centerY} r="120" fill="url(#centerRing)" />

        {/* Orbit rings */}
        {[100, 130, 155].map((r, i) => (
          <circle
            key={i}
            cx={centerX}
            cy={centerY}
            r={r}
            fill="none"
            stroke="#3B82F6"
            strokeOpacity={0.08 + i * 0.03}
            strokeWidth="1"
          />
        ))}

        {/* Source lines */}
        {sources.map((_, i) => {
          const isHovered = hoveredSource === i;
          return (
            <g key={i}>
              <motion.path
                d={generatePath(i)}
                fill="none"
                stroke="url(#lineGradBlue)"
                strokeWidth={isHovered ? 3 : 1.5}
                strokeOpacity={isHovered ? 1 : 0.5}
                filter={isHovered ? "url(#glowBlue)" : undefined}
                initial={false}
                animate={{ strokeOpacity: isHovered ? 1 : 0.5 }}
                transition={{ duration: 0.3 }}
              />
              {/* Animated dash overlay */}
              <motion.path
                d={generatePath(i)}
                fill="none"
                stroke="#60A5FA"
                strokeWidth={1}
                strokeOpacity={isHovered ? 0.8 : 0.15}
                strokeDasharray="4 16"
                className="animate-flow-dash"
              />
            </g>
          );
        })}

        {/* Output flow paths */}
        {outputPaths.map((op, i) => (
          <g key={`out-${i}`}>
            <motion.path
              d={generateOutputPath(op.endY)}
              fill="none"
              stroke={`url(#output${op.color})`}
              strokeWidth={op.width}
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 1.5, delay: 0.5 + i * 0.1, ease: "easeOut" }}
            />
          </g>
        ))}

        {/* Source labels and dots */}
        {sources.map(({ key, name }, i) => {
          const y = getSourceY(i);
          const isHovered = hoveredSource === i;
          return (
            <g
              key={key}
              onMouseEnter={() => setHoveredSource(i)}
              onMouseLeave={() => setHoveredSource(null)}
              className="cursor-pointer"
            >
              <text
                x={sourceStartX}
                y={y + 5}
                fill={isHovered ? "#60A5FA" : "#94A3B8"}
                fontSize="12"
                fontFamily="Inter, sans-serif"
                textAnchor="start"
                className="transition-colors"
              >
                {name} ({open ? open.byCategory[key] ?? 0 : "–"})
              </text>
              {/* Glowing dot */}
              <circle
                cx={240}
                cy={y}
                r={isHovered ? 6 : 4}
                fill="#3B82F6"
                opacity={isHovered ? 1 : 0.7}
                filter="url(#glowBlue)"
                className="transition-all duration-300"
              />
              <circle
                cx={240}
                cy={y}
                r={2}
                fill="#60A5FA"
              />
              {/* Hover area */}
              <rect
                x={sourceStartX - 10}
                y={y - 15}
                width={270}
                height={30}
                fill="transparent"
              />
            </g>
          );
        })}

        {/* Center metric text */}
        <text
          x={centerX}
          y={centerY - 10}
          textAnchor="middle"
          fill="#000000"
          fontSize="52"
          fontFamily="Geist Mono, monospace"
          fontWeight="700"
        >
          {open ? open.total : "–"}
        </text>
        <text
          x={centerX}
          y={centerY + 20}
          textAnchor="middle"
          fill="#64748B"
          fontSize="13"
          fontFamily="Inter, sans-serif"
        >
          Open Findings
        </text>
      </svg>
    </div>
  );
};

export default FlowVisualization;
