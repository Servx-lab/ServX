import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { EmptyState, FieldLabel, Figure, Panel, Status } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useExposureSummary } from "./hooks";

export const SEVERITIES = [
  { key: "CRITICAL", label: "Critical", mark: "bg-redline" },
  { key: "HIGH", label: "High", mark: "bg-high" },
  { key: "MEDIUM", label: "Medium", mark: "bg-hold-mark" },
  { key: "LOW", label: "Low", mark: "bg-note" },
  { key: "INFO", label: "Info", mark: "bg-line-strong" },
] as const;

// Categories the exposure scanner reports (ExposureCategory in the API)
const CATEGORIES = [
  { key: "network", label: "Network" },
  { key: "web_headers", label: "Web security headers" },
  { key: "dns", label: "DNS and email" },
  { key: "cloud_storage", label: "Cloud storage" },
  { key: "iam", label: "Identity and access" },
  { key: "codebase", label: "Code and secrets" },
];

/** Open findings as one bar split by severity. Every part is named and counted under it, so colour is never alone. */
export function SeverityBar({ counts }: { counts: Partial<Record<(typeof SEVERITIES)[number]["key"], number>> }) {
  const total = SEVERITIES.reduce((sum, s) => sum + (counts[s.key] ?? 0), 0);
  return (
    <div>
      <div aria-hidden className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {total === 0 && <span className="flex-1 bg-muted" />}
        {SEVERITIES.map((s) => (counts[s.key] ? <span key={s.key} className={cn("min-w-1.5", s.mark)} style={{ flexGrow: counts[s.key] }} /> : null))}
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-x-4 gap-y-4 sm:grid-cols-5">
        {SEVERITIES.map((s) => (
          <div key={s.key}>
            <dt className="flex items-center gap-2">
              <span aria-hidden className={cn("h-2 w-2 rounded-full", s.mark)} />
              <FieldLabel>{s.label}</FieldLabel>
            </dt>
            <dd className={cn("figure mt-2 text-2xl", !counts[s.key] && "text-muted-foreground")}>
              <Figure value={counts[s.key] ?? 0} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The dashboard's view of the exposure scans: how much is open, how bad, and where. */
export function ExposurePanel({ className }: { className?: string }) {
  const { data, isLoading } = useExposureSummary();
  // An account can have findings from a repository without watching any address
  const scanned = Boolean(data?.checkedCategories.length);
  const addresses = data?.assets.total ?? 0;
  const resolved = data?.resolvedFindings ?? 0;
  const byCategory = data?.openFindings.byCategory ?? {};
  const most = Math.max(1, ...Object.values(byCategory));

  return (
    <Panel
      className={className}
      title="Exposure"
      description={scanned ? `${addresses} ${addresses === 1 ? "address" : "addresses"} watched, ${resolved} ${resolved === 1 ? "finding" : "findings"} resolved so far.` : undefined}
      actions={
        scanned && (
          <Button asChild variant="outline" size="sm">
            <Link to="/exposure">See findings</Link>
          </Button>
        )
      }
    >
      {isLoading ? (
        <Skeleton className="h-64" />
      ) : !data ? (
        <EmptyState icon={ShieldCheck} title="Could not load your findings">Your scans are safe. Reload the page to try again.</EmptyState>
      ) : !scanned ? (
        <EmptyState
          icon={ShieldCheck}
          title="Nothing scanned yet"
          action={
            <Button asChild>
              <Link to="/exposure">Scan a domain</Link>
            </Button>
          }
        >
          Give ServX a domain you own and it lists what strangers can reach.
        </EmptyState>
      ) : (
        <>
          <div className="flex items-end gap-4">
            <p className="figure text-6xl md:text-7xl">
              <Figure value={data.openFindings.total} />
            </p>
            <div className="pb-1">
              <p className="font-semibold">open findings</p>
              <Status tone={data.score.score >= 80 ? "approved" : data.score.score >= 50 ? "hold" : "redline"} className="mt-1.5">
                {`Grade ${data.score.grade}, ${data.score.score} of 100`}
              </Status>
            </div>
          </div>
          <div className="mt-7">
            <SeverityBar counts={data.openFindings.bySeverity} />
          </div>
          <ul aria-label="Open findings by category" className="mt-7 space-y-3 border-t pt-6">
            {CATEGORIES.map((c) => {
              const checked = data.checkedCategories.includes(c.key);
              const count = byCategory[c.key] ?? 0;
              return (
                <li key={c.key} className="grid grid-cols-[minmax(0,10.5rem)_minmax(0,1fr)_auto] items-center gap-4 text-sm">
                  <span className={cn("truncate", !checked && "text-muted-foreground")}>{c.label}</span>
                  <span aria-hidden className="h-2 rounded-full bg-muted">
                    {checked && count > 0 && <span className="block h-full rounded-full bg-brand" style={{ width: `${(count / most) * 100}%` }} />}
                  </span>
                  <span className={cn("min-w-6 text-right tabular-nums", checked ? "font-semibold" : "text-muted-foreground")}>{checked ? count : "Not checked"}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Panel>
  );
}
