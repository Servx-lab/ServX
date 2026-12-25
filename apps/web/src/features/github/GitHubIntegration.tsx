import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Github,
  GitCommit,
  Box,
  ExternalLink,
  Search,
  Code,
  Activity,
  History,
  Rocket,
  Shield,
  Users,
  Loader2,
  Unplug,
} from "lucide-react";
import { format } from "date-fns";
import { useAuth } from "@/features/auth/AuthContext";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { EmptySheet, Figure, Panel, Status, toneFor, Caps } from "@/components/drawing";
import { cn } from "@/lib/utils";
import { githubProblem } from "./api";
import { ACTIVITY_WEEKS, everyDay, languageShares } from "./figures";
import { useGitHubStatus, useRepoDetails, useRepos } from "./hooks";
import { RepositoryAccess } from "./RepositoryAccess";
import { ActivityHeatmap } from "@/components/vendor/arc/activity-heatmap";
import { HoldToConfirm } from "@/components/vendor/arc/hold-to-confirm";

const COMMIT_UNIT = { one: "commit", other: "commits" };

/** Stands in for a part of the page: why GitHub kept it back, or that there is nothing. */
const Nothing = ({ refused, children }: { refused?: string; children: string }) => (
  <p className="px-4 py-12 text-center text-sm text-muted-foreground">{refused ?? children}</p>
);

const GitHubIntegration = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { linkGitHub, isGitHubLinked, isGitHubReady, refreshGitHubConnection, disconnectGitHub } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [isAccessPanelOpen, setIsAccessPanelOpen] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: status } = useGitHubStatus(isGitHubReady);
  const { data: repos = [], error: reposError, isPending, refetch: refetchRepos } = useRepos(isGitHubReady);
  const wanted = searchParams.get("repo");
  const selected = repos.find((repo) => repo.full_name === wanted) ?? repos[0];
  const { data: overview, error: detailsError, isPending: loadingDetails, refetch: refetchDetails } = useRepoDetails(isGitHubReady ? selected?.full_name : undefined);

  const filteredRepos = useMemo(
    () => repos.filter((repo) => repo.full_name.toLowerCase().includes(searchQuery.trim().toLowerCase())),
    [searchQuery, repos],
  );
  const commitDays = useMemo(() => (overview ? everyDay(overview.activity) : []), [overview]);

  const handleConnectGitHub = async () => {
    setIsConnecting(true);
    setActionError(null);
    try {
      // Leaves for GitHub
      await (isGitHubLinked ? refreshGitHubConnection() : linkGitHub());
    } catch {
      setActionError("GitHub could not be opened. Please try again.");
      setIsConnecting(false);
    }
  };

  const handleDisconnectGitHub = async () => {
    setActionError(null);
    try {
      await disconnectGitHub();
    } catch {
      setActionError("GitHub could not be disconnected. Please try again.");
    }
  };

  // Shown when GitHub cannot be reached or is not connected: what happened, then the way out.
  const errorPane = (error: unknown, retry: () => unknown) => {
    const { message, needsConnection } = githubProblem(error);
    return (
      <div className="p-5 md:p-8">
        <EmptySheet
          icon={needsConnection ? Github : Activity}
          title={needsConnection ? "GitHub is not connected" : "This could not be loaded"}
          action={
            needsConnection ? (
              <Button onClick={handleConnectGitHub} disabled={isConnecting}>
                {isConnecting ? "Connecting..." : "Connect GitHub"}
              </Button>
            ) : (
              <Button variant="outline" onClick={() => void retry()}>
                Retry
              </Button>
            )
          }
        >
          {actionError ?? (needsConnection ? `${message} Repositories, commits, contributors, languages and deployments show here once it is.` : message)}
        </EmptySheet>
      </div>
    );
  };

  // Nothing to list and the server said why: show the reason on the whole sheet, not beside an empty list.
  if (reposError && (repos.length === 0 || githubProblem(reposError).needsConnection)) return errorPane(reposError, refetchRepos);

  const repoDetails = overview?.details;
  const languages = overview ? languageShares(overview.languages) : [];
  const contributors = overview?.contributors ?? [];
  const chooseUrl = status?.app?.url;

  return (
    <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row">
      {/* Repository list */}
      <aside className="flex shrink-0 flex-col border-b lg:min-h-0 lg:w-80 lg:border-b-0 lg:border-r">
        <div className="space-y-3 border-b px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold">
              <Box className="h-4 w-4 text-muted-foreground" /> Repositories
              <span className="font-mono text-[11px] font-normal text-muted-foreground">{repos.length}</span>
            </h2>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              aria-label="Search repositories"
              placeholder="Search repositories..."
              className="pl-9"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="no-scrollbar max-h-64 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
          {isPending ? (
            <div className="space-y-4 p-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-8 w-8 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3 w-3/4" />
                    <Skeleton className="h-2 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredRepos.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">
              {repos.length === 0 ? "No repositories found." : "No repository matches your search."}
            </p>
          ) : (
            <ul>
              {filteredRepos.map((repo) => {
                const current = repo === selected;
                return (
                  <li key={repo.id}>
                    <button
                      type="button"
                      aria-current={current ? "true" : undefined}
                      onClick={() => {
                        setIsAccessPanelOpen(false);
                        setSearchParams({ repo: repo.full_name }, { replace: true });
                      }}
                      className={cn(
                        "flex w-full items-center gap-3 border-b border-l-2 px-3 py-2.5 text-left transition-colors duration-150",
                        current ? "border-l-foreground bg-accent" : "border-l-transparent hover:bg-accent/60",
                      )}
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background text-muted-foreground">
                        <Github className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{repo.name}</span>
                        <span className="block truncate font-mono text-[11px] text-muted-foreground">
                          {repo.owner.login} · {repo.shared ? "shared with you" : `updated ${format(new Date(repo.updated_at), "MMM d")}`}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {(reposError || actionError) && (
          <p role="alert" className="border-t px-4 py-2.5 text-[13px] text-redline">
            {actionError ?? `Not up to date. ${githubProblem(reposError).message}`}
          </p>
        )}
        {status?.app && (
          <p className="border-t px-4 py-2.5 text-[13px] text-muted-foreground">
            {status.app.installed ? "A repository is missing?" : "ServX can only read your public repositories."}{" "}
            <a
              href={chooseUrl ?? "https://github.com/settings/installations"}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-foreground underline decoration-line-strong underline-offset-4 hover:decoration-foreground"
            >
              Choose repositories on GitHub
            </a>
          </p>
        )}
        {/* Account-level action at the foot of the list: held, so a stray click cannot drop the connection */}
        {status?.connected && (
          <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
            <span className="min-w-0 truncate font-mono text-[12px] text-muted-foreground" title={status.login}>{status.login}</span>
            <HoldToConfirm
              label="Hold to disconnect"
              confirmedLabel="Disconnecting"
              tone="danger"
              icon={<Unplug strokeWidth={1.75} />}
              onConfirm={() => void handleDisconnectGitHub()}
              className="shrink-0"
            />
          </div>
        )}
      </aside>

      {/* Selected repository */}
      <section className="min-w-0 no-scrollbar lg:flex-1 lg:overflow-y-auto">
        {isPending || (selected && loadingDetails) ? (
          <div role="status" className="flex items-center justify-center gap-3 p-16 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading from GitHub...
          </div>
        ) : overview && repoDetails ? (
          <div className="space-y-5 p-5 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="flex flex-wrap items-center gap-3 text-xl font-semibold tracking-[-0.01em]">
                  <span className="break-all">{repoDetails.name}</span>
                  <Status tone="neutral" dot={false}>{repoDetails.private ? "Private" : "Public"}</Status>
                </h2>
                <p className="mt-1.5 max-w-[70ch] text-sm text-muted-foreground">
                  {repoDetails.description || "No description provided."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {repoDetails.canSeeAccess && (
                  <Button variant="outline" size="sm" onClick={() => setIsAccessPanelOpen(true)}>
                    <Shield className="h-4 w-4" /> View Access
                  </Button>
                )}
                <Button asChild variant="outline" size="sm">
                  <a href={repoDetails.html_url} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" /> View on GitHub
                  </a>
                </Button>
              </div>
            </div>

            {/* Figures */}
            <Panel as="div" bodyClassName="p-0">
              <dl className={cn("grid grid-cols-2 gap-px bg-border [&>div]:bg-card [&>div]:p-4", repoDetails.open_pulls === null ? "md:grid-cols-4" : "md:grid-cols-5")}>
                <div>
                  <dt><Caps>Stars</Caps></dt>
                  <dd className="mt-1 font-mono text-xl font-semibold"><Figure value={repoDetails.stars} /></dd>
                </div>
                <div>
                  <dt><Caps>Forks</Caps></dt>
                  <dd className="mt-1 font-mono text-xl font-semibold"><Figure value={repoDetails.forks} /></dd>
                </div>
                <div>
                  <dt><Caps>{repoDetails.open_pulls === null ? "Issues + pull requests" : "Open Issues"}</Caps></dt>
                  <dd className="mt-1 font-mono text-xl font-semibold"><Figure value={repoDetails.open_issues} /></dd>
                </div>
                {repoDetails.open_pulls !== null && (
                  <div>
                    <dt><Caps>Pull Requests</Caps></dt>
                    <dd className="mt-1 font-mono text-xl font-semibold"><Figure value={repoDetails.open_pulls} /></dd>
                  </div>
                )}
                <div className={repoDetails.open_pulls === null ? undefined : "col-span-2 md:col-span-1"}>
                  <dt><Caps>Created</Caps></dt>
                  <dd className="mt-1 font-mono text-xl font-semibold">
                    {format(new Date(repoDetails.created_at), "MMM yyyy")}
                  </dd>
                </div>
              </dl>
            </Panel>

            <div className="grid gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
              <Panel
                title={<span className="flex items-center gap-2"><GitCommit className="h-4 w-4 text-muted-foreground" /> Commit Activity</span>}
                description={overview.activity.more ? `Only the latest ${overview.activity.total.toLocaleString()} commits are counted` : undefined}
              >
                {overview.activity.total ? (
                  <ActivityHeatmap
                    days={commitDays}
                    label={`Commits to ${repoDetails.name} by day`}
                    period={`the last ${ACTIVITY_WEEKS} weeks`}
                    unit={COMMIT_UNIT}
                  />
                ) : (
                  <Nothing refused={overview.refused.commits}>{`No commits in the last ${ACTIVITY_WEEKS} weeks`}</Nothing>
                )}
              </Panel>

              <Panel title={<span className="flex items-center gap-2"><Users className="h-4 w-4 text-muted-foreground" /> Contributor Activity</span>}>
                {contributors.length > 0 ? (
                  // A ranked list, not an area: contributors are categories, so each gets its own labelled bar.
                  <ol className="space-y-2.5" aria-label="Contributions by person">
                    {contributors.map((c, i) => (
                      <li key={c.login} className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_3.5rem] items-center gap-3 text-[13px]">
                        <span className="truncate font-mono" title={c.login}>{c.login}</span>
                        <span className="h-3 min-w-0">
                          <span
                            className={cn(
                              "block h-full rounded-[1px] border border-foreground",
                              i === 0 ? "bg-foreground" : "hatch text-foreground/70",
                            )}
                            style={{ width: `${Math.max(2, (c.contributions / contributors[0].contributions) * 100)}%` }}
                          />
                        </span>
                        <span className="text-right font-mono tabular-nums text-muted-foreground">{c.contributions.toLocaleString()}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <Nothing refused={overview.refused.contributors}>No contributors yet</Nothing>
                )}
              </Panel>
            </div>

            {overview.commits.length > 0 && (
              <Panel title={<span className="flex items-center gap-2"><History className="h-4 w-4 text-muted-foreground" /> Latest Commits</span>} bodyClassName="p-0">
                <ul>
                  {overview.commits.map((commit) => (
                    <li key={commit.sha} className="flex items-baseline gap-4 border-b px-4 py-2.5 last:border-b-0">
                      <a
                        href={commit.url}
                        target="_blank"
                        rel="noreferrer"
                        title={commit.message}
                        className="min-w-0 flex-1 truncate text-sm font-medium underline decoration-transparent underline-offset-4 hover:decoration-foreground"
                      >
                        {commit.message}
                      </a>
                      <span className="max-w-[45%] shrink-0 truncate font-mono text-[11px] text-muted-foreground">
                        {commit.author} · {format(new Date(commit.date), "MMM d")}
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            <div className="grid gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
              <Panel
                title={<span className="flex items-center gap-2"><Code className="h-4 w-4 text-muted-foreground" /> Language Distribution</span>}
                description={languages.length > 0 ? `Main language: ${languages[0].name}` : undefined}
              >
                {languages.length > 0 ? (
                  <ul className="space-y-3">
                    {languages.map((entry, index) => (
                        <li key={entry.name}>
                          <div className="mb-1 flex items-baseline justify-between gap-3">
                            <span className="truncate text-sm font-medium">{entry.name}</span>
                            <span className="font-mono text-[12px] text-muted-foreground">{entry.share}%</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-sm border bg-secondary">
                            <div
                              className={cn("h-full", index === 0 ? "bg-foreground" : "hatch text-foreground/70")}
                              style={{ width: `${entry.share}%` }}
                            />
                          </div>
                        </li>
                    ))}
                  </ul>
                ) : (
                  <Nothing refused={overview.refused.languages}>No code yet</Nothing>
                )}
              </Panel>

              <Panel
                title={<span className="flex items-center gap-2"><Rocket className="h-4 w-4 text-muted-foreground" /> Recent Deployments</span>}
                bodyClassName="p-0"
              >
                {overview.deployments.length > 0 ? (
                  <ul className="max-h-80 overflow-y-auto">
                    {overview.deployments.map((dep) => (
                      <li key={dep.id} className="flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0">
                        {dep.creator_avatar && (
                          <img
                            src={dep.creator_avatar}
                            alt={dep.creator || ""}
                            className="h-7 w-7 shrink-0 rounded-full border"
                            referrerPolicy="no-referrer"
                            loading="lazy"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-medium capitalize">
                            {dep.environment}
                            {dep.state && <Status tone={toneFor(dep.state)}>{dep.state}</Status>}
                          </p>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                            {format(new Date(dep.created_at), "MMM d")} · {dep.creator || "bot"}
                          </p>
                        </div>
                        <Button asChild variant="ghost" size="icon" className="h-8 w-8 shrink-0">
                          <a href={dep.url} target="_blank" rel="noreferrer" aria-label={`Open ${dep.environment} deployment`}>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="p-4">
                    <EmptySheet icon={Rocket} title="No deployments" className="py-6">{overview.refused.deployments}</EmptySheet>
                  </div>
                )}
              </Panel>
            </div>
          </div>
        ) : detailsError ? (
          errorPane(detailsError, refetchDetails)
        ) : (
          <div className="p-5 md:p-8">
            <EmptySheet icon={Search} title="No repositories yet" />
          </div>
        )}
      </section>

      {/* Who has access: a sheet that slides in from the right */}
      <Sheet open={isAccessPanelOpen && Boolean(repoDetails?.canSeeAccess)} onOpenChange={setIsAccessPanelOpen}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md [&>button]:hidden">
          <SheetTitle className="sr-only">Who has access</SheetTitle>
          <SheetDescription className="sr-only">People with access to {repoDetails?.full_name}</SheetDescription>
          {repoDetails && (
            <RepositoryAccess repoName={repoDetails.full_name} onClose={() => setIsAccessPanelOpen(false)} />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

export default GitHubIntegration;
