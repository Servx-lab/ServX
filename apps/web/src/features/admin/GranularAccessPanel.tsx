import React, { useEffect, useState, useMemo } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Github, Database, Loader2, Globe, Box, Shield, Save, X, Activity, Lock } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Status } from "@/components/drawing";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import apiClient from "@/lib/apiClient";
import { getPermissions, updatePermissions, getAdminResources } from "./api";
import type { AccessPermissions, AdminResource, GranularAllow, GlobalPermissions } from "./types";

/** Every resource the panel shows: what a missing list stands for once the owner starts changing it. */
function allResources(resources: AdminResource): GranularAllow {
  return {
    repoKeys: resources.repos.map((r) => r.full_name),
    serverIds: [
      ...resources.repos.flatMap((r) => r.deployments.map((d) => d.id)),
      ...resources.standaloneDeployments.map((d) => d.id),
    ],
    databaseIds: resources.databases.map((d) => d.id),
    maintenancePins: [],
  };
}

/** A titled, ruled list: the way every group of switches in this panel is drawn. */
function Group({
  icon: Icon,
  title,
  children,
  className,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      <h4 className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
        <Icon className="h-4 w-4 text-muted-foreground" /> {title}
      </h4>
      {children}
    </section>
  );
}

/** One switch row: name, optional mono detail, the control on the right. */
function SwitchRow({
  label,
  detail,
  children,
  className,
}: {
  label: React.ReactNode;
  detail?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3 border-b px-3 py-2.5 last:border-b-0", className)}>
      <div className="min-w-0">
        <span className="block truncate text-sm font-medium">{label}</span>
        {detail && <span className="block truncate font-mono text-[11px] text-muted-foreground">{detail}</span>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

/** Dashed frame: nothing here yet. */
function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-md border border-dashed border-line-strong px-4 py-5 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

interface GranularAccessPanelProps {
  userUid: string;
  userEmail: string;
  onClose: () => void;
}

const GranularAccessPanel: React.FC<GranularAccessPanelProps> = ({
  userUid,
  userEmail,
  onClose,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [permissions, setPermissions] = useState<AccessPermissions | null>(null);
  const [resources, setResources] = useState<AdminResource | null>(null);
  const [registeredRepos, setRegisteredRepos] = useState<any[]>([]);
  const [ga, setGa] = useState<GranularAllow | null>(null);
  
  // Local UI state to track if "Deployment Access" master toggle is on for a repo
  const [deploymentsEnabledMap, setDeploymentsEnabledMap] = useState<Record<string, boolean>>({});

  const containerRef = React.useRef<HTMLDivElement>(null);

  // Immediately scroll into view when expanded
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, []);

  // Smooth scroll into view when finished loading and height increases
  useEffect(() => {
    if (!loading && containerRef.current) {
      const timer = setTimeout(() => {
        containerRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [loading]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [permRes, resData, reposRes] = await Promise.all([
          getPermissions(userUid),
          getAdminResources(),
          apiClient.get('/repositories').catch(() => ({ data: { repositories: [] } })),
        ]);
        if (cancelled) return;
        
        const perm = permRes.permissions;
        setPermissions(perm);
        setResources(resData);
        setRegisteredRepos(reposRes.data?.repositories || []);
        
        // A missing list means no limit, so it stays missing until the owner changes a switch in it
        const initial: GranularAllow = { ...perm.granularAllow };
        setGa(initial);

        // Initialize deploymentsEnabledMap based on if any deployment for a repo is already allowed
        const initialMap: Record<string, boolean> = {};
        resData.repos.forEach(repo => {
          initialMap[repo.full_name] = !initial.serverIds || repo.deployments.some(d => initial.serverIds!.includes(d.id));
        });
        setDeploymentsEnabledMap(initialMap);

      } catch {
        toast.error("Failed to load access settings");
        onClose();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userUid]); // Stable dependency array to prevent unwanted reloading on parent re-renders!

  const all = useMemo(() => (resources ? allResources(resources) : {}), [resources]);

  const setAllowed = (list: keyof GranularAllow, ids: string[], on: boolean) => {
    setGa((prev) => {
      if (!prev) return prev;
      const next = new Set(prev[list] ?? all[list]);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return { ...prev, [list]: Array.from(next) };
    });
  };

  const handleSave = async () => {
    if (!permissions || !ga) return;
    setSaving(true);
    try {
      // A pin can be granted only after its repository passed 3/3 verification tests
      const maintenancePins = ga.maintenancePins?.filter((pin) => {
        const repo = registeredRepos.find(r => r.servx_pin === pin);
        return !repo || repo.verification_status === 'VERIFIED';
      });

      const granularAllow: GranularAllow = { ...ga, maintenancePins };
      const next: AccessPermissions = {
        ...permissions,
        granularAllow: Object.values(granularAllow).some(Boolean) ? granularAllow : null,
      };
      await updatePermissions({ userId: userUid, permissions: next });
      toast.success("Access updated successfully");
      onClose();
    } catch {
      toast.error("Failed to save access settings");
    } finally {
      setSaving(false);
    }
  };

  const isAllowed = (list: keyof GranularAllow, id: string) => (ga?.[list] ?? all[list] ?? []).includes(id);

  const toggleGlobalArea = (area: keyof Pick<GlobalPermissions, 'canAccessHosting' | 'canAccessGithub' | 'canAccessDatabases'>, on: boolean) => {
    setPermissions(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        global: {
          ...prev.global,
          [area]: on
        }
      };
    });
  };

  if (loading || !resources || !ga) {
    return (
      <div ref={containerRef} className="flex scroll-mt-28 items-center justify-center gap-3 border-t border-line-strong bg-background px-4 py-10 text-muted-foreground">
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
        <span className="min-w-0 break-words text-sm">Loading granular permissions for {userEmail}…</span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="scroll-mt-28 animate-sheet-in border-t border-line-strong bg-background">
      {/* Panel Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold">
            <Shield className="h-4 w-4 text-muted-foreground" /> Granular Access Panel
          </h3>
          <p className="mt-1 break-words text-[13px] text-muted-foreground">
            Configure target visibility and workspace module permissions for{" "}
            <span className="font-mono text-[12px] text-foreground">{userEmail}</span>
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" /> Collapse
          </Button>
          <Button type="button" size="sm" disabled={saving} onClick={() => void handleSave()}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Changes
          </Button>
        </div>
      </div>

      <div className="space-y-5 p-4">
        {/* Global Module Controls */}
        <Group icon={Shield} title="Global Permissions">
          <p className="-mt-1 mb-2 text-[13px] text-muted-foreground">Toggle general access to high-level system modules.</p>
          <div className="grid rounded-md border bg-card sm:grid-cols-3">
            <SwitchRow label="GitHub Portal" detail="Repositories & Commits" className="sm:border-b-0 sm:border-r sm:last:border-r-0">
              <Switch
                aria-label="GitHub Portal"
                checked={permissions?.global.canAccessGithub ?? false}
                onCheckedChange={(c) => toggleGlobalArea('canAccessGithub', c)}
              />
            </SwitchRow>
            <SwitchRow label="Hosting & Servers" detail="Deployments & Hosting" className="sm:border-b-0 sm:border-r sm:last:border-r-0">
              <Switch
                aria-label="Hosting & Servers"
                checked={permissions?.global.canAccessHosting ?? false}
                onCheckedChange={(c) => toggleGlobalArea('canAccessHosting', c)}
              />
            </SwitchRow>
            <SwitchRow label="Databases" detail="Databases & S3 Backups" className="sm:border-b-0 sm:border-r sm:last:border-r-0">
              <Switch
                aria-label="Databases"
                checked={permissions?.global.canAccessDatabases ?? false}
                onCheckedChange={(c) => toggleGlobalArea('canAccessDatabases', c)}
              />
            </SwitchRow>
          </div>
        </Group>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
          {/* Left column: repositories and the deployments under them */}
          <Group icon={Box} title="Infrastructure & Apps">
            {resources.repos.length === 0 ? (
              <EmptyNote>No repositories loaded. Check that your GitHub account is connected.</EmptyNote>
            ) : (
              <div className="max-h-[32rem] overflow-y-auto rounded-md border bg-card">
                <Accordion type="multiple">
                  {resources.repos.map((repo) => (
                    <AccordionItem key={repo.full_name} value={repo.full_name} className="border-b last:border-b-0">
                      <AccordionTrigger className="px-3 py-2.5 text-left hover:bg-accent/60 hover:no-underline data-[state=open]:bg-accent/60">
                        <span className="flex min-w-0 items-center gap-3">
                          <Github className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="truncate text-sm font-medium">{repo.name}</span>
                          <span className="hidden truncate font-mono text-[11px] text-muted-foreground sm:inline">{repo.full_name}</span>
                        </span>
                      </AccordionTrigger>
                      <AccordionContent className="border-t bg-background p-0">
                        {/* Repo master toggles */}
                        <div className="border-b bg-card">
                          <SwitchRow label="GH Graph Access">
                            <Switch
                              aria-label={`GH Graph Access for ${repo.full_name}`}
                              checked={isAllowed('repoKeys', repo.full_name)}
                              onCheckedChange={(c) => setAllowed('repoKeys', [repo.full_name], c)}
                              disabled={!permissions?.global.canAccessGithub}
                            />
                          </SwitchRow>
                          <SwitchRow label="Deployment Access">
                            <Switch
                              aria-label={`Deployment Access for ${repo.full_name}`}
                              checked={deploymentsEnabledMap[repo.full_name] ?? false}
                              onCheckedChange={(c) => {
                                setDeploymentsEnabledMap(prev => ({ ...prev, [repo.full_name]: c }));
                                if (!c) setAllowed('serverIds', repo.deployments.map(d => d.id), false);
                              }}
                              disabled={!permissions?.global.canAccessHosting}
                            />
                          </SwitchRow>
                        </div>

                        {/* Nested Deployments */}
                        {repo.deployments.length > 0 && (
                          <div className={cn(!deploymentsEnabledMap[repo.full_name] && 'pointer-events-none opacity-50')}>
                            <p className="label-caps px-3 py-2 text-muted-foreground">Available Deployments</p>
                            <div className="border-t bg-card">
                              {repo.deployments.map((depl) => (
                                <SwitchRow key={depl.id} label={depl.name} detail={depl.provider}>
                                  <Switch
                                    aria-label={`${depl.name} access`}
                                    checked={isAllowed('serverIds', depl.id)}
                                    onCheckedChange={(c) => setAllowed('serverIds', [depl.id], c)}
                                  />
                                </SwitchRow>
                              ))}
                            </div>
                          </div>
                        )}
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </div>
            )}
          </Group>

          {/* Right column: standalone deployments, databases, maintenance */}
          <div className="min-w-0 space-y-5">
            {resources.standaloneDeployments.length > 0 && (
              <Group icon={Globe} title="Standalone Deployments">
                <div className="max-h-64 overflow-y-auto rounded-md border bg-card">
                  {resources.standaloneDeployments.map((depl) => (
                    <SwitchRow key={depl.id} label={depl.name} detail={depl.provider}>
                      <Switch
                        aria-label={`${depl.name} access`}
                        checked={isAllowed('serverIds', depl.id)}
                        onCheckedChange={(c) => setAllowed('serverIds', [depl.id], c)}
                        disabled={!permissions?.global.canAccessHosting}
                      />
                    </SwitchRow>
                  ))}
                </div>
              </Group>
            )}

            <Group icon={Database} title="Databases">
              {resources.databases.length === 0 ? (
                <EmptyNote>No databases connected.</EmptyNote>
              ) : (
                <div className="max-h-64 overflow-y-auto rounded-md border bg-card">
                  {resources.databases.map((db) => (
                    <SwitchRow key={db.id} label={db.name} detail={db.provider}>
                      <Switch
                        aria-label={`${db.name} access`}
                        checked={isAllowed('databaseIds', db.id)}
                        onCheckedChange={(c) => setAllowed('databaseIds', [db.id], c)}
                        disabled={!permissions?.global.canAccessDatabases}
                      />
                    </SwitchRow>
                  ))}
                </div>
              )}
            </Group>

            <Group icon={Activity} title="Global Operations & Maintenance">
              <p className="-mt-1 mb-2 text-[13px] leading-snug text-muted-foreground">
                Grant permission to control and impersonate maintenance status for repositories that have been set up in Supabase.
              </p>
              {registeredRepos.length === 0 ? (
                <EmptyNote>No registered repositories found in Supabase.</EmptyNote>
              ) : (
                <div className="max-h-64 overflow-y-auto rounded-md border bg-card">
                  {registeredRepos.map((repo) => {
                    const isVerified = repo.verification_status === 'VERIFIED';
                    const passedTests = repo.verification_status === 'VERIFIED' ? 3 : repo.verification_status === 'ENV_OK' ? 2 : repo.verification_status === 'AUTH_OK' ? 1 : 0;

                    return (
                      <SwitchRow
                        key={repo.servx_pin}
                        label={
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate">{repo.github_repo_full_name}</span>
                            <Status
                              tone={passedTests === 3 ? 'approved' : passedTests === 2 ? 'hold' : 'redline'}
                              dot={false}
                              className="shrink-0"
                            >
                              {passedTests}/3 Tests
                            </Status>
                          </span>
                        }
                        detail={repo.servx_pin}
                        className={cn(!isVerified && 'opacity-70')}
                      >
                        {!isVerified ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                aria-label="Why this cannot be assigned yet"
                                className="grid h-6 w-6 cursor-not-allowed place-items-center rounded-sm border bg-secondary text-muted-foreground"
                              >
                                <Lock className="h-3 w-3" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="left" className="max-w-[200px] leading-normal">
                              Requires all 3 E2E test cases to pass (CLI Auth, Env Scan, and Persistent Link) before it can be assigned to simulated teammates.
                            </TooltipContent>
                          </Tooltip>
                        ) : null}
                        <Switch
                          aria-label={`Maintenance control for ${repo.github_repo_full_name}`}
                          checked={isAllowed('maintenancePins', repo.servx_pin)}
                          onCheckedChange={(c) => setAllowed('maintenancePins', [repo.servx_pin], c)}
                          disabled={!isVerified}
                        />
                      </SwitchRow>
                    );
                  })}
                </div>
              )}
            </Group>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GranularAccessPanel;
