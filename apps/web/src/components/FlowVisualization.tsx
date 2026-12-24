import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useExposureSummary } from "@/features/exposure/hooks";
import { cn } from "@/lib/utils";

// Categories the exposure scanner reports (ExposureCategory in the API)
const allSources = [
  { key: "network", name: "Network exposure" },
  { key: "web_headers", name: "Web security headers" },
  { key: "dns", name: "DNS & email" },
  { key: "cloud_storage", name: "Cloud storage" },
  { key: "iam", name: "Identity & access" },
];

const severities = [
  { key: "CRITICAL", label: "Critical", color: "var(--redline)" },
  { key: "HIGH", label: "High", color: "var(--redline)" },
  { key: "MEDIUM", label: "Medium", color: "var(--hold-mark)" },
  { key: "LOW", label: "Low", color: "var(--note)" },
  { key: "INFO", label: "Info", color: "var(--line-strong)" },
] as const;

const W = 1000;
const H = 430;
const CX = 500;
const CY = H / 2;
const ink = "hsl(var(--foreground))";
const muted = "hsl(var(--muted-foreground))";
const line = "hsl(var(--line-strong))";

/**
 * Exposure drawn as a single-line diagram: every scan category is a terminal on the left,
 * routed orthogonally into the findings junction, which feeds one bus per severity on the right.
 * Categories a scan never looked at stay dashed and say so, instead of reading as zero.
 */
const FlowVisualization = () => {
  const [hovered, setHovered] = useState<string | null>(null);
  const reduce = useReducedMotion();
  const { data, isError } = useExposureSummary();
  const noScore = data ? "Not scanned yet" : isError ? "Could not load" : "Loading";
  const scanned = Boolean(data?.assets.total);
  const open = scanned ? data!.openFindings : undefined;
  const checked = new Set(data?.checkedCategories ?? []);

  const srcY = (i: number) => 58 + i * ((H - 116) / (allSources.length - 1));
  const outY = (i: number) => 58 + i * ((H - 116) / (severities.length - 1));
  const draw = (i: number) =>
    reduce ? {} : { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { duration: 0.9, delay: 0.1 + i * 0.06, ease: [0.16, 1, 0.3, 1] as const } };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label={open ? `${open.total} open findings across scanned categories` : noScore}>
      {/* Source terminals and their routes into the junction */}
      {allSources.map((s, i) => {
        const y = srcY(i);
        const isChecked = checked.has(s.key);
        const count = open?.byCategory[s.key] ?? 0;
        const hot = hovered === s.key;
        const routeX = 300 + i * 14;
        return (
          <g key={s.key} onMouseEnter={() => setHovered(s.key)} onMouseLeave={() => setHovered(null)} className="cursor-default">
            <rect x={8} y={y - 20} width={232} height={40} fill="hsl(var(--card))" stroke={isChecked ? (hot ? ink : line) : line} strokeDasharray={isChecked ? undefined : "4 4"} />
            <text x={20} y={y + 5} fontSize={15.5} fill={isChecked ? ink : muted} fontFamily="Archivo Variable, sans-serif" fontWeight={isChecked ? 500 : 400}>
              {s.name}
            </text>
            <text x={228} y={y + 5} fontSize={13} textAnchor="end" fill={isChecked && count ? ink : muted} fontFamily="Martian Mono Variable, monospace">
              {!isChecked ? "off" : open ? count : "–"}
            </text>
            <motion.path
              d={`M 240 ${y} H ${routeX} V ${CY} H ${CX - 92}`}
              fill="none"
              stroke={isChecked ? (hot ? ink : line) : line}
              strokeWidth={hot ? 2 : 1.25}
              strokeDasharray={isChecked ? undefined : "4 5"}
              {...draw(i)}
            />
            <circle cx={240} cy={y} r={3} fill="hsl(var(--card))" stroke={isChecked ? ink : line} strokeWidth={1.25} />
          </g>
        );
      })}

      {/* Junction: double frame holding the open-findings count */}
      <rect x={CX - 92} y={CY - 62} width={184} height={124} fill="hsl(var(--card))" stroke={ink} strokeWidth={1.5} />
      <rect x={CX - 86} y={CY - 56} width={172} height={112} fill="none" stroke={line} />
      <text x={CX} y={CY + 8} textAnchor="middle" fontSize={54} fontWeight={800} fill={ink} fontFamily="Archivo Variable, sans-serif" style={{ fontStretch: "112%" }}>
        {open ? open.total : "–"}
      </text>
      <text x={CX} y={CY + 36} textAnchor="middle" fontSize={12} letterSpacing="0.08em" fill={muted} fontFamily="Martian Mono Variable, monospace">
        {open ? "OPEN FINDINGS" : noScore.toUpperCase()}
      </text>

      {/* Severity buses: line weight is the share of open findings */}
      {severities.map((sev, i) => {
        const count = open?.bySeverity[sev.key] ?? 0;
        const y = outY(i);
        const live = Boolean(open && count);
        const weight = live ? 1.5 + 9 * (count / open!.total) : 1;
        const x0 = CX + 92;
        const routeX = 690 - i * 12;
        return (
          <g key={sev.key}>
            <motion.path
              d={`M ${x0} ${CY} H ${routeX} V ${y} H 850`}
              fill="none"
              stroke={live ? `hsl(${sev.color})` : line}
              strokeWidth={weight}
              strokeDasharray={live ? undefined : "4 5"}
              strokeLinejoin="miter"
              {...draw(i + 5)}
            />
            <rect x={850} y={y - 19} width={142} height={38} fill={live ? `hsl(${sev.color} / 0.1)` : "hsl(var(--card))"} stroke={live ? `hsl(${sev.color})` : line} />
            <text x={862} y={y + 5} fontSize={15} fill={live ? ink : muted} fontFamily="Archivo Variable, sans-serif" fontWeight={500}>
              {sev.label}
            </text>
            <text x={980} y={y + 5} fontSize={14} textAnchor="end" fill={live ? ink : muted} fontFamily="Martian Mono Variable, monospace" fontWeight={600}>
              {open ? count : "–"}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

/**
 * The same exposure as rows, for phones: scaled to a phone's width the diagram's labels shrink to about 5px.
 * Unchecked categories and empty severities stay dashed, as on the drawing.
 */
export const FlowList = ({ className }: { className?: string }) => {
  const { data, isError } = useExposureSummary();
  const noScore = data ? "Not scanned yet" : isError ? "Could not load" : "Loading";
  const scanned = Boolean(data?.assets.total);
  const open = scanned ? data!.openFindings : undefined;
  const checked = new Set(data?.checkedCategories ?? []);
  const row = "flex items-center justify-between gap-3 rounded-sm border px-3 py-2 text-[13px]";

  return (
    <div className={cn("space-y-4", className)}>
      <div className="flex items-baseline gap-2 border-b pb-3">
        <span className="font-display text-3xl font-extrabold tabular-nums">{open ? open.total : "–"}</span>
        <span className="label-caps text-muted-foreground">{open ? "Open findings" : noScore}</span>
      </div>
      <section aria-label="Open findings by scan category">
        <h3 className="label-caps mb-2 text-muted-foreground">By category</h3>
        <ul className="space-y-1.5">
          {allSources.map((s) => {
            const on = checked.has(s.key);
            return (
              <li key={s.key} className={cn(row, on ? "border-line-strong" : "border-dashed text-muted-foreground")}>
                <span>{s.name}</span>
                <span className="font-mono">{!on ? "off" : open ? open.byCategory[s.key] ?? 0 : "–"}</span>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-label="Open findings by severity">
        <h3 className="label-caps mb-2 text-muted-foreground">By severity</h3>
        <ul className="space-y-1.5">
          {severities.map((sev) => {
            const count = open?.bySeverity[sev.key] ?? 0;
            const live = Boolean(open && count);
            return (
              <li key={sev.key} className={cn(row, live ? "border-line-strong" : "border-dashed text-muted-foreground")}>
                <span className="flex items-center gap-2">
                  <span aria-hidden className="h-1.5 w-1.5 shrink-0" style={{ background: live ? `hsl(${sev.color})` : "hsl(var(--line-strong))" }} />
                  {sev.label}
                </span>
                <span className="font-mono">{open ? count : "–"}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
};

export default FlowVisualization;
