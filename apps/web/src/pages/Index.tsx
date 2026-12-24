import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { Plus, Radar, ServerCrash, Siren } from "lucide-react";
import { PageScroll } from "@/components/layout/PageLayout";
import { SystemRack, type System } from "@/components/SystemRack";
import { EmptyState, IconTile, Panel, Status, toneFor } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DatabaseLogo } from "@/features/databases/DatabaseLogo";
import { useConnections } from "@/features/databases/hooks";
import { ExposurePanel } from "@/features/exposure/ExposurePanel";
import { useExposureSummary } from "@/features/exposure/hooks";
import { PROVIDER_CONFIGS } from "@/features/hosting/constants/providerConfigs";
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

const hostingConfig = (provider: string) =>
  Object.values(PROVIDER_CONFIGS).find((c) => [c.key, c.label].some((n) => n.toLowerCase() === provider.toLowerCase()));

/** Every connection with the last thing its provider said about it, failing ones first */
function useSystems() {
  const { connections, loading, failed } = useConnections();
  // Hosting rows carry no status of their own: ask each provider, as the hosting page does (same cache key)
  const providers = [...new Set(connections.map((c) => c.provider?.toLowerCase()).filter((p) => HOSTING.has(p)))];
  const { errors: said, checking } = useQueries({
    queries: providers.map((p) => ({ queryKey: ["hosting", "status", p], queryFn: () => getHostingStatus(p), staleTime: 30_000 })),
    combine: (results) => {
      const errors: Record<string, string | null> = {};
      results.forEach((q) => {
        if (q.data?.connected) q.data.accounts.forEach((a) => (errors[a.connectionId] = a.error ?? null));
      });
      return { errors, checking: results.some((q) => q.isPending) };
    },
  });

  const systems = useMemo(() => {
    const list = connections.map((c): System & { hosting: boolean } => {
      const provider = c.provider ?? "";
      const hosting = HOSTING.has(provider.toLowerCase());
      const status = hosting ? (c._id in said ? (said[c._id] ? "API error" : "Connected") : null) : c.status || null;
      return {
        id: c._id,
        name: c.alias || c.name,
        provider,
        to: hosting ? `/hosting/${hostingConfig(provider)?.key ?? "render"}/${c._id}` : "/databases",
        status,
        tone: status ? toneFor(status) : "neutral",
        hosting,
      };
    });
    return list.sort((a, b) => Number(b.tone === "redline") - Number(a.tone === "redline"));
  }, [connections, said]);

  return { systems, loading, failed, checking };
}

/** The headline is the answer to "do I need to do anything?" */
function headline(systems: System[], checking: boolean) {
  const failing = systems.filter((s) => s.tone === "redline").length;
  const n = systems.length;
  if (!n) return "Nothing is plugged in yet.";
  if (failing) return failing === n ? (n === 1 ? "Your system needs a look." : `All ${n} systems need a look.`) : `${failing} of ${n} systems ${failing === 1 ? "needs" : "need"} a look.`;
  if (checking) return n === 1 ? "Checking your system." : `Checking ${n} systems.`;
  // Say "answering" only when every provider actually said so
  if (systems.every((s) => s.tone === "approved")) return n === 1 ? "Your system is answering." : `All ${n} systems are answering.`;
  return n === 1 ? "One system connected." : `${n} systems connected.`;
}

function useSubline() {
  const { data: exposure } = useExposureSummary();
  const { data: failures } = useGlobalFailures();
  const parts: string[] = [];
  if (exposure?.checkedCategories.length) {
    const { total, bySeverity } = exposure.openFindings;
    parts.push(total ? `${total} open ${total === 1 ? "finding" : "findings"}${bySeverity.CRITICAL ? `, ${bySeverity.CRITICAL} critical` : ""}.` : "No open findings.");
  }
  if (failures) {
    const n = failures.history.length;
    parts.push(n ? `${n} recorded ${n === 1 ? "incident" : "incidents"}.` : "No incidents recorded.");
  }
  return parts.join(" ");
}

function RecentIncidents() {
  const { data, isLoading, isError } = useGlobalFailures();
  const incidents = ((data?.history ?? []) as Incident[]).slice(0, 5);
  return (
    <Panel title="Recent incidents" description="Failed deploys and errors from your hosting accounts." flush>
      {isLoading ? (
        <div className="space-y-2 px-5 pb-5 md:px-6 md:pb-6">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : isError || !incidents.length ? (
        <div className="px-5 pb-5 md:px-6 md:pb-6">
          <EmptyState icon={isError ? ServerCrash : Siren} title={isError ? "Could not load incidents" : "No incidents"}>
            {isError ? "Reload the page to try again." : "When a deploy fails on a connected hosting account, it shows here."}
          </EmptyState>
        </div>
      ) : (
        <ul className="px-2 pb-3 md:px-3">
          {incidents.map((i) => (
            <li key={i.id} className="rounded-2xl px-3 py-3 transition-colors hover:bg-secondary/60">
              <div className="flex items-center justify-between gap-3">
                <Status tone={toneFor(i.severity)}>{i.severity ?? "Error"}</Status>
                <time className="whitespace-nowrap text-[13px] text-muted-foreground" dateTime={i.timestamp}>
                  {when(i.timestamp)}
                </time>
              </div>
              <p className="mt-2 line-clamp-2 break-words text-[15px] font-medium leading-snug" title={i.error_message || undefined}>
                {i.error_message || "Unknown error"}
              </p>
              {i.path && <p className="mt-1 truncate text-[13px] text-muted-foreground">{i.path}</p>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function AllSystems({ systems }: { systems: (System & { hosting: boolean })[] }) {
  return (
    <Panel
      title="All systems"
      actions={
        <Button asChild variant="outline" size="sm">
          <Link to="/databases">Open databases</Link>
        </Button>
      }
    >
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {systems.map((s) => (
          <li key={s.id}>
            <Link to={s.to} className="flex h-full items-center gap-3 rounded-2xl bg-secondary/50 p-3 transition-colors hover:bg-secondary">
              <IconTile className="bg-card text-foreground">
                {s.hosting ? hostingConfig(s.provider)?.logoSmall : <DatabaseLogo type={s.provider} className="h-[18px] w-[18px]" />}
              </IconTile>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{s.name}</span>
                <span className="block truncate text-[13px] text-muted-foreground">
                  {s.provider}, {s.hosting ? "hosting" : "database"}
                </span>
              </span>
              {s.status && <Status tone={s.tone}>{s.status}</Status>}
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const Index = () => {
  const { systems, loading, failed, checking } = useSystems();
  const subline = useSubline();
  const first = loading && !systems.length;

  return (
    <PageScroll>
      <section className="grid items-center gap-x-6 gap-y-8 lg:min-h-[460px] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="relative z-10">
          <h1 className="display text-[clamp(2.25rem,4.2vw,4rem)]">
            {first ? "Asking your systems." : failed && !systems.length ? "Your systems could not be loaded." : headline(systems, checking)}
          </h1>
          <p className="mt-5 max-w-[44ch] text-base leading-relaxed text-muted-foreground md:text-[17px]">
            {failed && !systems.length
              ? "ServX could not reach its own server. Reload the page to try again."
              : !first && !systems.length
                ? "Connect a hosting account or a database and it takes a place in this rack, with its real state."
                : subline}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/hosting/render">
                <Plus /> Connect hosting
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to={systems.length ? "/exposure" : "/databases"}>
                {systems.length ? (
                  <>
                    <Radar /> Run a scan
                  </>
                ) : (
                  "Connect a database"
                )}
              </Link>
            </Button>
          </div>
        </div>
        <div className="hidden lg:block">
          <SystemRack systems={systems} />
        </div>
      </section>

      <div className="relative z-10 mt-10 grid items-start gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <ExposurePanel />
        <RecentIncidents />
      </div>

      {systems.length > 0 && (
        <div className="relative z-10 mt-5">
          <AllSystems systems={systems} />
        </div>
      )}
    </PageScroll>
  );
};

export default Index;
