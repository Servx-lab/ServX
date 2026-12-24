import React, { useEffect, useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Github,
  GitCommit,
  Box,
  ExternalLink,
  Search,
  Code,
  Activity,
  Rocket,
  Shield,
  Users,
  Loader2,
  Unplug,
} from "lucide-react";
import { format } from "date-fns";
import { useAuth } from "@/features/auth/AuthContext";

import type { RepoSummary } from "@servx/types";
import type { RepoDetails, Deployment, Language } from "./types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { EmptySheet, Figure, Panel, Status, toneFor, Caps } from "@/components/drawing";
import { cn } from "@/lib/utils";
import { useIntegrationRepos, useRepoDetails } from "./hooks";
import { RepositoryAccess } from "./RepositoryAccess";
import { ActivityHeatmap } from "@/components/vendor/arc/activity-heatmap";
import { HoldToConfirm } from "@/components/vendor/arc/hold-to-confirm";

const HEATMAP_WEEKS = 16;
const DAY_MS = 86_400_000;
const COMMIT_UNIT = { one: "commit", other: "commits" };

const GitHubIntegration = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, linkGitHub, signInWithGitHub, isGitHubLinked, refreshGitHubConnection, githubTokenValid, disconnectGitHub } = useAuth();
  const isAuthenticated = !!user;
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRepoId, setSelectedRepoId] = useState<number | null>(null);
  const [isAccessPanelOpen, setIsAccessPanelOpen] = useState(false);

  const { repos, setRepos, error: reposError, setError: setReposError, refetch: refetchRepos, isRefreshing } = useIntegrationRepos(isAuthenticated, githubTokenValid);
  const {
    repoDetails,
    setRepoDetails,
    loadingDetails,
    error: detailsError,
    setError: setDetailsError,
  } = useRepoDetails(selectedRepoId, repos);

  // Combine errors into a single display value; repos error takes precedence.
  const error = reposError ?? detailsError;

  useEffect(() => {
    if (searchParams.get("token") || searchParams.get("success")) {
      setSearchParams({});
    }
  }, [searchParams, setSearchParams]);

  // Auto-select the first repo once the list loads.
  useEffect(() => {
    if (repos.length > 0 && selectedRepoId === null) {
      setSelectedRepoId(repos[0].id);
    }
    }, [repos]);

  // Close the access panel whenever a new details fetch starts.
  useEffect(() => {
    if (loadingDetails) setIsAccessPanelOpen(false);
  }, [loadingDetails]);

  // Derived filtered list — useMemo replaces the previous useEffect+state pattern.
  const filteredRepos = useMemo(
    () => repos.filter((repo) => repo.name.toLowerCase().includes(searchQuery.toLowerCase())),
    [searchQuery, repos],
  );

  // Data preparation for charts
  // Every day of the last 16 weeks (UTC, as GitHub dates are), so quiet days show as empty squares.
  const commitDays = useMemo(() => {
    const counts = new Map<string, number>();
    repoDetails?.commits?.forEach((c) => {
      const day = new Date(c.date).toISOString().slice(0, 10);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    });
    const now = new Date();
    const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (HEATMAP_WEEKS * 7 - 1) * DAY_MS;
    return Array.from({ length: HEATMAP_WEEKS * 7 }, (_, i) => {
      const date = new Date(start + i * DAY_MS).toISOString().slice(0, 10);
      return { date, count: counts.get(date) ?? 0 };
    });
  }, [repoDetails]);

  const languageData = useMemo(() => {
    if (!repoDetails?.languages) return [];
    return repoDetails.languages.slice(0, 6);
  }, [repoDetails]);

  const contributorData = useMemo(() => {
    if (!repoDetails?.contributors) return [];
    return repoDetails.contributors.slice(0, 10).map(c => ({
      name: c.login,
      contributions: c.contributions
    }));
  }, [repoDetails]);

  const maxContributions = contributorData[0]?.contributions ?? 0;

  const [isConnecting, setIsConnecting] = useState(false);

  const handleConnectGitHub = async () => {
    setIsConnecting(true);
    try {
      if (isGitHubLinked) {
        await refreshGitHubConnection();
      } else {
        await linkGitHub();
      }
      
      setReposError(null);
      setDetailsError(null);
      setSelectedRepoId(null);
      await refetchRepos({ forceRefresh: true });
    } catch (err: any) {
      console.error('Failed to connect GitHub:', err);
      setReposError("Failed to initiate GitHub connection. Please try again.");
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnectGitHub = async () => {
    try {
      await disconnectGitHub();
      setRepos([]);
      setRepoDetails(null);
      setSelectedRepoId(null);
      setReposError(null);
      setDetailsError(null);
    } catch (err: any) {
      console.error('Failed to disconnect GitHub:', err);
      setReposError("Failed to disconnect. Please try again.");
    }
  };


  // Shown when GitHub cannot be reached or is not connected: what happened, then the way out.
  const needsReconnect = error ? /not connected|expired|unauthorized/i.test(error) : false;
  const notConnected = error ? /not connected|^unauthorized$/i.test(error) : false;
  const errorPane = error ? (
    <div className="p-5 md:p-8">
      <EmptySheet
        icon={needsReconnect ? Github : Activity}
        title={needsReconnect ? "GitHub is not connected" : "Could not load this repository"}
        action={
          <>
            {needsReconnect ? (
              <Button onClick={handleConnectGitHub} disabled={isConnecting}>
                {isConnecting ? "Connecting..." : notConnected ? "Connect GitHub" : "Reconnect GitHub"}
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  setReposError(null);
                  setDetailsError(null);
                  refetchRepos({ forceRefresh: true });
                }}
              >
                Retry
              </Button>
            )}
            <HoldToConfirm
              label="Hold to reset connection"
              confirmedLabel="Resetting"
              tone="danger"
              icon={<Unplug strokeWidth={1.75} />}
              onConfirm={() => void handleDisconnectGitHub()}
            />
          </>
        }
      >
        {/^unauthorized$/i.test(error) ? "GitHub not connected. Please connect your account." : error}
      </EmptySheet>
    </div>
  ) : null;

  if (!isAuthenticated) {
    return (
      <div className="p-5 md:p-8">
        <EmptySheet
          icon={Github}
          title="Connect GitHub to view Analytics"
          action={
            <Button onClick={handleConnectGitHub} disabled={isConnecting}>
              {isConnecting ? "Connecting..." : "Connect GitHub"}
            </Button>
          }
        >
          Repositories, commits, contributors, languages and deployments show here once GitHub is connected.
        </EmptySheet>
      </div>
    );
  }

  // Nothing to list and GitHub said why: show the reason on the whole sheet, not beside an empty list.
  if (repos.length === 0 && error && !loadingDetails) return errorPane;

  const totalBytes = languageData.reduce((acc, curr) => acc + curr.bytes, 0);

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

        <div className="max-h-64 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
          {isRefreshing && repos.length === 0 && !error ? (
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
                const selected = selectedRepoId === repo.id;
                return (
                  <li key={repo.id}>
                    <button
                      type="button"
                      aria-current={selected ? "true" : undefined}
                      onClick={() => {
                        if (selected) return;
                        setIsAccessPanelOpen(false);
                        setSelectedRepoId(repo.id);
                      }}
                      className={cn(
                        "flex w-full items-center gap-3 border-b border-l-2 px-3 py-2.5 text-left transition-colors duration-150",
                        selected ? "border-l-foreground bg-accent" : "border-l-transparent hover:bg-accent/60",
                      )}
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background text-muted-foreground">
                        <Github className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{repo.name}</span>
                        <span className="block truncate font-mono text-[11px] text-muted-foreground">
                          {repo.owner ? `${repo.owner.login} · ` : ""}
                          updated {format(new Date(repo.updated_at), "MMM dd")}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {/* Account-level action at the foot of the list: held, so a stray click cannot drop the connection */}
        <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
          <span className="label-caps text-[10px] text-muted-foreground">GitHub access</span>
          <HoldToConfirm
            label="Hold to disconnect"
            confirmedLabel="Disconnecting"
            tone="danger"
            icon={<Unplug strokeWidth={1.75} />}
            onConfirm={() => void handleDisconnectGitHub()}
            className="shrink-0"
          />
        </div>
      </aside>

      {/* Selected repository */}
      <section className="min-w-0 lg:flex-1 lg:overflow-y-auto">
        {loadingDetails || (isRefreshing && repos.length === 0 && !error) ? (
          <div role="status" className="flex items-center justify-center gap-3 p-16 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Fetching repositories...
          </div>
        ) : repoDetails ? (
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
                {repoDetails.isOwner !== false && (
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
              <dl className="grid grid-cols-2 gap-px bg-border md:grid-cols-4 [&>div]:bg-card [&>div]:p-4">
                <div>
                  <dt><Caps>Stars</Caps></dt>
                  <dd className="mt-1 font-mono text-xl font-semibold"><Figure value={repoDetails.stars} /></dd>
                </div>
                <div>
                  <dt><Caps>Forks</Caps></dt>
                  <dd className="mt-1 font-mono text-xl font-semibold"><Figure value={repoDetails.forks} /></dd>
                </div>
                <div>
                  <dt><Caps>Open Issues</Caps></dt>
                  <dd className="mt-1 font-mono text-xl font-semibold"><Figure value={repoDetails.open_issues} /></dd>
                </div>
                <div>
                  <dt><Caps>Created</Caps></dt>
                  <dd className="mt-1 font-mono text-xl font-semibold">
                    {format(new Date(repoDetails.created_at || new Date()), "MMM yyyy")}
                  </dd>
                </div>
              </dl>
            </Panel>

            <div className="grid gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
              <Panel
                title={<span className="flex items-center gap-2"><GitCommit className="h-4 w-4 text-muted-foreground" /> Commit Activity</span>}
                description={repoDetails.commits?.length ? `From the latest ${repoDetails.commits.length} commits` : undefined}
              >
                {repoDetails.commits?.length ? (
                  <ActivityHeatmap
                    days={commitDays}
                    label={`Commits to ${repoDetails.name} by day`}
                    period="the last 16 weeks"
                    unit={COMMIT_UNIT}
                  />
                ) : (
                  <p className="py-12 text-center text-sm text-muted-foreground">No commit data available</p>
                )}
              </Panel>

              <Panel title={<span className="flex items-center gap-2"><Users className="h-4 w-4 text-muted-foreground" /> Contributor Activity</span>}>
                {contributorData.length > 0 ? (
                  // A ranked list, not an area: contributors are categories, so each gets its own labelled bar.
                  <ol className="space-y-2.5" aria-label="Contributions by person">
                    {contributorData.map((c, i) => (
                      <li key={c.name} className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_3.5rem] items-center gap-3 text-[13px]">
                        <span className="truncate font-mono" title={c.name}>{c.name}</span>
                        <span className="h-3 min-w-0">
                          <span
                            className={cn(
                              "block h-full rounded-[1px] border border-foreground",
                              i === 0 ? "bg-foreground" : "hatch text-foreground/70",
                            )}
                            style={{ width: `${Math.max(2, (c.contributions / (maxContributions || 1)) * 100)}%` }}
                          />
                        </span>
                        <span className="text-right font-mono tabular-nums text-muted-foreground">{c.contributions.toLocaleString()}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="py-12 text-center text-sm text-muted-foreground">No contributor data</p>
                )}
              </Panel>
            </div>

            <div className="grid gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
              <Panel
                title={<span className="flex items-center gap-2"><Code className="h-4 w-4 text-muted-foreground" /> Language Distribution</span>}
                description={languageData.length > 0 ? `Main language: ${languageData[0].name}` : undefined}
              >
                {languageData.length > 0 ? (
                  <ul className="space-y-3">
                    {languageData.map((entry, index) => {
                      const percentage = ((entry.bytes / totalBytes) * 100).toFixed(1);
                      return (
                        <li key={entry.name}>
                          <div className="mb-1 flex items-baseline justify-between gap-3">
                            <span className="truncate text-sm font-medium">{entry.name}</span>
                            <span className="font-mono text-[12px] text-muted-foreground">{percentage}%</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-sm border bg-secondary">
                            <div
                              className={cn("h-full", index === 0 ? "bg-foreground" : "hatch text-foreground/70")}
                              style={{ width: `${percentage}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="py-8 text-center text-sm text-muted-foreground">No language data</p>
                )}
              </Panel>

              <Panel
                title={<span className="flex items-center gap-2"><Rocket className="h-4 w-4 text-muted-foreground" /> Recent Deployments</span>}
                bodyClassName="p-0"
              >
                {repoDetails.deployments && repoDetails.deployments.length > 0 ? (
                  <ul className="max-h-80 overflow-y-auto">
                    {repoDetails.deployments.map((dep) => (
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
                            {format(new Date(dep.created_at), "MMM dd")} · {dep.creator || "bot"}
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
                    <EmptySheet icon={Rocket} title="No deployments" className="py-6">
                      Deployments that GitHub records for this repository appear here.
                    </EmptySheet>
                  </div>
                )}
              </Panel>
            </div>
          </div>
        ) : error ? (
          errorPane
        ) : (
          <div className="p-5 md:p-8">
            <EmptySheet icon={Search} title="Pick a repository">
              Choose one from the list to see its languages, commits and people.
            </EmptySheet>
          </div>
        )}
      </section>

      {/* Who has access: a sheet that slides in from the right */}
      <Sheet open={isAccessPanelOpen && Boolean(repoDetails)} onOpenChange={setIsAccessPanelOpen}>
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
