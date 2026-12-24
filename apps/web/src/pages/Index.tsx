import { Link } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { ArrowRight, Cable, Database, Server, Siren } from "lucide-react";
import FlowVisualization, { FlowList } from "@/components/FlowVisualization";
import MetricCards from "@/components/MetricCards";
import { PageLayout } from "@/components/layout/PageLayout";
import { EmptySheet, Panel, Status, toneFor } from "@/components/drawing";
import { Button } from "@/components/ui/button";
import { useExposureSummary } from "@/features/exposure/hooks";
import { cn } from "@/lib/utils";
import { useConnections } from "@/features/databases/hooks";
import { useGlobalFailures } from "@/features/hosting/hooks";
import { getHostingStatus } from "@/features/hosting/api";

const HOSTING = new Set(["render", "vercel", "railway", "fly", "flyio", "fly.io", "digitalocean", "aws", "coolify"]);

type Incident = {
  id: string;
  timestamp: string;
  method?: string;
  path?: string | null;
  error_message?: string | null;
  severity?: string;
};

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** Connected accounts and databases, with the state of each */
function useSystems() {
  const { connections, loading, error } = useConnections();
  // Hosting rows carry no status of their own: ask each provider, as the hosting page does (same cache key)
  const providers = [...new Set(connections.map((c) => c.provider?.toLowerCase()).filter((p) => HOSTING.has(p)))];
  const statuses = useQueries({
    queries: providers.map((p) => ({ queryKey: ["hosting", "status", p], queryFn: () => getHostingStatus(p), staleTime: 30_000 })),
  });
  const hostError = new Map<string, string | null>();
  statuses.forEach((q) => {
    if (q.data?.connected) q.data.accounts.forEach((a) => hostError.set(a.connectionId, a.error ?? null));
  });
  const rowStatus = (c: (typeof connections)[number]) =>
    HOSTING.has(c.provider?.toLowerCase())
      ? hostError.has(c._id) ? (hostError.get(c._id) ? "API error" : "Connected") : null
      : c.status || null;
  const failing = connections.filter((c) => {
    const s = rowStatus(c);
    return s !== null && toneFor(s) === "redline";
  }).length;
  return { connections, loading, error, rowStatus, failing };
}

function ConnectedSystems() {
  const { connections, loading, rowStatus, failing } = useSystems();
  return (
    <Panel
      title="Connected systems"
      description={
        loading ? "Loading…" : `${connections.length - failing} connected${failing ? ` · ${failing} failing` : ""}`
      }
      actions={
        <Button asChild variant="outline" size="sm">
          <Link to="/hosting/render">Connect</Link>
        </Button>
      }
      bodyClassName="p-0"
    >
      {!loading && connections.length === 0 ? (
        <div className="p-4">
          <EmptySheet icon={Cable} title="Nothing connected yet">
            Connect a hosting account or a database to see it here.
          </EmptySheet>
        </div>
      ) : (
        <ul>
          {connections.map((c) => {
            const hosting = HOSTING.has(c.provider?.toLowerCase());
            const Icon = hosting ? Server : Database;
            return (
              <li key={c._id} className="flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background text-muted-foreground">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.alias || c.name}</span>
                  <span className="block font-mono text-[11px] text-muted-foreground">
                    {c.provider} · {hosting ? "hosting" : "database"}
                  </span>
                </span>
                {rowStatus(c) && <Status tone={toneFor(rowStatus(c)!)}>{rowStatus(c)}</Status>}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function RecentIncidents() {
  const { data, isLoading, isError } = useGlobalFailures();
  const incidents = ((data?.history ?? []) as Incident[]).slice(0, 6);
  return (
    <Panel
      title="Recent incidents"
      description={isError ? "Could not load incidents." : isLoading ? "Loading…" : "Failed deployments and errors from your hosting accounts"}
      bodyClassName="p-0"
    >
      {!isLoading && !isError && incidents.length === 0 ? (
        <div className="p-4">
          <EmptySheet icon={Siren} title="No incidents">
            Failed deployments from your connected hosting accounts appear here.
          </EmptySheet>
        </div>
      ) : (
        <ul>
          {incidents.map((i) => (
            <li key={i.id} className="grid grid-cols-[auto_1fr_auto] items-start gap-3 border-b px-4 py-2.5 last:border-b-0">
              <Status tone={toneFor(i.severity)} className="mt-0.5">{i.severity ?? "error"}</Status>
              <span className="min-w-0">
                <span className="line-clamp-2 break-words text-sm" title={i.error_message || undefined}>{i.error_message || "Unknown error"}</span>
                <span className="block truncate font-mono text-[11px] text-muted-foreground">
                  {[i.method, i.path].filter(Boolean).join(" ")}
                </span>
              </span>
              <time className="whitespace-nowrap font-mono text-[11px] text-muted-foreground" dateTime={i.timestamp}>
                {when(i.timestamp)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const DAY_MS = 86_400_000;

/** One thing that may need the reader now: a number, what it counts, and the page that deals with it */
function Alert({ label, count, text, to }: { label: string; count?: number; text: string; to: string }) {
  return (
    <Link to={to} className="group flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-accent">
      <span className={cn("min-w-[1.5ch] font-display text-[32px] font-extrabold leading-none tracking-[-0.03em]", count ? "text-redline" : "text-muted-foreground")}>
        {count ?? "–"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-[13px] leading-snug text-muted-foreground">{text}</span>
      </span>
      <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5" />
    </Link>
  );
}

/** What needs attention, before anything else on the page. A number is only shown once it is known. */
function Attention() {
  const exposure = useExposureSummary();
  const failures = useGlobalFailures();
  const systems = useSystems();

  const scanned = Boolean(exposure.data?.checkedCategories.length);
  const { CRITICAL = 0, HIGH = 0 } = exposure.data?.openFindings.bySeverity ?? {};
  const failed = ((failures.data?.history ?? []) as Incident[]).filter((i) => Date.now() - +new Date(i.timestamp) < DAY_MS).length;
  const total = systems.connections.length;

  return (
    <section aria-label="Needs attention" className="mb-5 grid shrink-0 divide-y overflow-hidden rounded-lg border bg-card lg:grid-cols-3 lg:divide-x lg:divide-y-0">
      <Alert
        to="/exposure"
        label="Serious findings"
        count={scanned ? CRITICAL + HIGH : undefined}
        text={
          exposure.isError ? "Could not load your findings"
          : exposure.isLoading ? "Loading…"
          : scanned ? `${CRITICAL} critical, ${HIGH} high`
          : "Nothing scanned yet. Run a first scan"
        }
      />
      <Alert
        to="/hosting/render"
        label="Failed deployments"
        count={failures.data ? failed : undefined}
        text={failures.isError ? "Could not load deployments" : failures.isLoading ? "Loading…" : "In the last 24 hours"}
      />
      <Alert
        to={total ? "/hosting/render" : "/databases"}
        label="Systems with a problem"
        count={systems.loading || systems.error || !total ? undefined : systems.failing}
        text={
          systems.error ? "Could not load your systems"
          : systems.loading ? "Loading…"
          : total ? `Of ${total} connected`
          : "Nothing connected yet. Add a database or host"
        }
      />
    </section>
  );
}

const Index = () => (
  <PageLayout
    title="Dashboard"
    subtitle="What needs you now, and the state of everything you connected."
    fullWidth
  >
    <Attention />
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Panel
        title="Exposure"
        description="Where your open findings come from, and how serious they are. Dashed ones have not been checked."
        bodyClassName="p-3 md:p-5"
      >
        <div className="hidden aspect-[1000/430] w-full md:block">
          <FlowVisualization />
        </div>
        <FlowList className="md:hidden" />
      </Panel>
      <MetricCards />
    </div>

    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <ConnectedSystems />
      <RecentIncidents />
    </div>
  </PageLayout>
);

export default Index;
