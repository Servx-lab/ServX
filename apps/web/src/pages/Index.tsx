import { Link } from "react-router-dom";
import { Cable, Database, Server, Siren } from "lucide-react";
import FlowVisualization, { FlowList } from "@/components/FlowVisualization";
import MetricCards from "@/components/MetricCards";
import { PageLayout } from "@/components/layout/PageLayout";
import { EmptySheet, Panel, Status, toneFor } from "@/components/drawing";
import { Button } from "@/components/ui/button";
import { useConnections } from "@/features/databases/hooks";
import { useGlobalFailures } from "@/features/hosting/hooks";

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

function ConnectedSystems() {
  const { connections, loading } = useConnections();
  return (
    <Panel
      title="Connected systems"
      description={loading ? "Loading…" : `${connections.length} connected`}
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
                {c.status && <Status tone={toneFor(c.status)}>{c.status}</Status>}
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

const Index = () => (
  <PageLayout
    title="Dashboard"
    subtitle="Your exposure, connected systems and recent incidents on one sheet."
    fullWidth
  >
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Panel
        title="Exposure"
        description="Each scan category feeds the open findings, split by severity. Dashed categories were not checked by your scans."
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
