import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { useExposureSummary } from "@/features/exposure/hooks";
import { Figure, Panel } from "@/components/drawing";
import { cn } from "@/lib/utils";

const SEVERITIES = [
  { key: "CRITICAL", label: "Critical", mark: "bg-redline" },
  { key: "HIGH", label: "High", mark: "bg-redline/70" },
  { key: "MEDIUM", label: "Medium", mark: "bg-hold-mark" },
  { key: "LOW", label: "Low", mark: "bg-note" },
  { key: "INFO", label: "Info", mark: "bg-line-strong" },
] as const;

/** Findings schedule: one ruled row per severity, read like a drawing's door schedule. */
const MetricCards = () => {
  const { data: summary, isError, isLoading } = useExposureSummary();
  const notScanned = summary?.checkedCategories.length === 0;
  const data = notScanned ? undefined : summary;

  return (
    <Panel
      title="Findings schedule"
      description={
        isError
          ? "Could not load your findings."
          : isLoading
            ? "Loading findings…"
            : notScanned
              ? "Nothing scanned yet. Add a domain in Exposure Analysis."
              : data?.openFindings.total === 0
                ? "No open findings."
                : `Grade ${data?.score.grade ?? "–"} · ${data?.assets.total ?? 0} assets watched`
      }
      bodyClassName="p-0"
    >
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line-strong">
            <th className="label-caps px-4 py-2 text-left font-medium text-muted-foreground">Severity</th>
            <th className="label-caps px-4 py-2 text-right font-medium text-muted-foreground">Open</th>
          </tr>
        </thead>
        <tbody>
          {SEVERITIES.map(({ key, label, mark }) => {
            const n = data ? data.openFindings.bySeverity[key] ?? 0 : null;
            return (
              <tr key={key} className="border-b last:border-b-0">
                <td className="px-4 py-2.5">
                  <span className="flex items-center gap-2.5">
                    <span aria-hidden className={cn("h-2.5 w-2.5", mark)} />
                    {label}
                  </span>
                </td>
                <td className={cn("px-4 py-2.5 text-right font-mono text-[15px] font-semibold", n ? "text-foreground" : "text-muted-foreground")}>
                  <Figure value={n} />
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t border-line-strong bg-secondary/60">
            <td className="px-4 py-2.5 font-medium">Resolved</td>
            <td className="px-4 py-2.5 text-right font-mono text-[15px] font-semibold">
              <Figure value={data ? data.resolvedFindings : null} />
            </td>
          </tr>
        </tfoot>
      </table>
      <div className="border-t px-4 py-3">
        <Link to="/exposure" className="group inline-flex items-center gap-1.5 text-sm font-medium underline decoration-line-strong underline-offset-4 hover:decoration-foreground">
          Open Exposure Analysis
          <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
        </Link>
      </div>
    </Panel>
  );
};

export default MetricCards;
