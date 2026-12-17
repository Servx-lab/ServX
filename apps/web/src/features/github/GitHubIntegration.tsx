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
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
} from "recharts";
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

/** Chart styling: ink and markup tokens, one hairline grid, mono 11px axis text. */
const AXIS_TICK = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };
const TOOLTIP_STYLE = {
  backgroundColor: "hsl(var(--popover))",
  border: "1px solid hsl(var(--line-strong))",
  borderRadius: 2,
  fontSize: 12,
  color: "hsl(var(--popover-foreground))",
};

/** 45-degree hatch fill in a series colour, for bars and areas. */
const Hatch = ({ id, color }: { id: string; color: string }) => (
  <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="6" stroke={color} strokeWidth="1.5" />
  </pattern>
);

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
  const commitData = useMemo(() => {
    if (!repoDetails?.commits) return [];
    const counts: Record<string, number> = {};
    repoDetails.commits.forEach((c) => {
      const date = format(new Date(c.date), 'MMM dd');
      counts[date] = (counts[date] || 0) + 1;
    });
    return Object.entries(counts).map(([date, count]) => ({ date, count })).reverse();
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

  const maxCommitCount = useMemo(() => {
    if (!commitData.length) return 0;
    return Math.max(...commitData.map(d => d.count));
  }, [commitData]);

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
    if (!window.confirm("Are you sure you want to disconnect GitHub? This will clear your analytics access.")) return;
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
        title={needsReconnect ? "GitHub is not connected" : "Error Loading Analysis"}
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
            <Button variant="outline" onClick={handleDisconnectGitHub} className="text-redline">
              Reset Connection
            </Button>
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
            <Button variant="ghost" size="sm" onClick={handleDisconnectGitHub} className="h-7 px-2 text-redline hover:text-redline">
              Disconnect
            </Button>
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
              <Panel title={<span className="flex items-center gap-2"><GitCommit className="h-4 w-4 text-muted-foreground" /> Commit Activity</span>}>
                {commitData.length > 0 ? (
                  <div className="h-60 w-full font-mono sm:h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={commitData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                        <defs>
                          <Hatch id="hatch-commits" color="hsl(var(--note))" />
                        </defs>
                        <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                        <XAxis dataKey="date" minTickGap={16} tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: "hsl(var(--line-strong))" }} />
                        <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} allowDecimals={false} />
                        <Tooltip cursor={{ fill: "hsl(var(--accent))" }} contentStyle={TOOLTIP_STYLE} itemStyle={{ color: "hsl(var(--popover-foreground))" }} />
                        <Bar dataKey="count" stroke="hsl(var(--note))" strokeWidth={1.5} maxBarSize={32}>
                          {commitData.map((entry, index) => (
                            <Cell
                              key={`cell-${index}`}
                              fill={entry.count === maxCommitCount ? "hsl(var(--note))" : "url(#hatch-commits)"}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="py-12 text-center text-sm text-muted-foreground">No commit data available</p>
                )}
              </Panel>

              <Panel title={<span className="flex items-center gap-2"><Users className="h-4 w-4 text-muted-foreground" /> Contributor Activity</span>}>
                {contributorData.length > 0 ? (
                  <div className="h-60 w-full font-mono sm:h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={contributorData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                        <defs>
                          <Hatch id="hatch-contributors" color="hsl(var(--foreground))" />
                        </defs>
                        <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                        <XAxis dataKey="name" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: "hsl(var(--line-strong))" }} />
                        <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} allowDecimals={false} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} itemStyle={{ color: "hsl(var(--popover-foreground))" }} />
                        <Area
                          type="stepAfter"
                          dataKey="contributions"
                          stroke="hsl(var(--foreground))"
                          strokeWidth={1.5}
                          fillOpacity={1}
                          fill="url(#hatch-contributors)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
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
                            <Status tone={toneFor(dep.state)}>{dep.state}</Status>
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
                    <EmptySheet icon={Rocket} title="No deployments" className="py-6" />
                  </div>
                )}
              </Panel>
            </div>
          </div>
        ) : error ? (
          errorPane
        ) : (
          <div className="p-5 md:p-8">
            <EmptySheet icon={Search} title="Select a repository to view analytics" />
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
