import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  ShieldAlert,
  Fingerprint,
  Database,
  Trash2,
  RefreshCw,
  CheckCircle2,
  Lock,
  Activity,
  ChevronDown,
  Loader2,
  Search,
  Check,
  ShieldX,
  Power,
  Key,
  Copy,
  Circle,
  AlertTriangle,
} from 'lucide-react';
import { toast } from "sonner";
import apiClient from '@/lib/apiClient';
import { cn } from '@/lib/utils';
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Caps, EmptySheet, Panel, Status } from "@/components/drawing";
import { PageLayout } from '@/components/layout/PageLayout';
import { useAdminList } from '../admin/hooks';
import { assessTask, executeTask as runRemoteTask, logClientEvent } from './api';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// --- Shared: clipboard + code block ---
const fallbackCopy = (text: string, successMessage: string) => {
    try {
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.left = "-9999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        toast.success(successMessage);
    } catch (err) {
        toast.error("Failed to copy text automatically.");
    }
};

const handleCopyToClipboard = (text: string, successMessage: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
            .then(() => toast.success(successMessage))
            .catch(() => fallbackCopy(text, successMessage));
    } else {
        fallbackCopy(text, successMessage);
    }
};

/** A command or config line with a copy button, in the code-block style of the drawing set. */
const CodeLine = ({ label, text, message, copyLabel }: { label?: string; text: string; message: string; copyLabel: string }) => (
    <div className="min-w-0">
        {label && <Caps className="mb-1.5 block">{label}</Caps>}
        <div className="flex items-start gap-2 rounded-sm border bg-secondary p-3">
            <pre className="min-w-0 flex-1 select-all overflow-x-auto whitespace-pre font-mono text-[12px] leading-5">{text}</pre>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-m-1.5 h-8 w-8 shrink-0"
                onClick={() => handleCopyToClipboard(text, message)}
                aria-label={copyLabel}
                title={copyLabel}
            >
                <Copy className="h-3.5 w-3.5" />
            </Button>
        </div>
    </div>
);

// --- 1. Repository Control & Maintenance ---
interface RepositoryControlProps {
    impersonatingUser: { id: string; email: string; name: string } | null;
    onStopImpersonating: () => void;
}

// A handshake step is done once the status reaches one of `done`, and in progress while it equals `active`.
const VERIFY_STEPS = [
    { label: 'CLI Authenticated', done: ['AUTH_OK', 'ENV_OK', 'VERIFIED'], active: 'PENDING' },
    { label: 'Environment Scanned', done: ['ENV_OK', 'VERIFIED'], active: 'AUTH_OK' },
    { label: 'Connection Tested', done: ['VERIFIED'], active: 'ENV_OK' },
];

const RepositoryControl: React.FC<RepositoryControlProps> = ({
    impersonatingUser,
    onStopImpersonating
}) => {
    const [repos, setRepos] = useState<any[]>([]);
    const [registeredRepos, setRegisteredRepos] = useState<any[]>([]);
    const [loadFailed, setLoadFailed] = useState(false);
    const [selectedRepoFullName, setSelectedRepoFullName] = useState<string>('');
    const [loading, setLoading] = useState(true);
    const [registering, setRegistering] = useState(false);
    const [toggling, setToggling] = useState(false);
    const [impersonatedPermissions, setImpersonatedPermissions] = useState<any | null>(null);

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const [ghRes, apiRes] = await Promise.all([
                apiClient.get('/github/repos', { skipAuthErrorLog: true }).catch(() => ({ data: [] })),
                apiClient.get('/repositories')
            ]);
            setLoadFailed(false);
            setRepos(ghRes.data || []);
            setRegisteredRepos(apiRes.data?.repositories || []);

            if ((ghRes.data || []).length > 0 && !selectedRepoFullName) {
                setSelectedRepoFullName(ghRes.data[0].full_name);
            }
        } catch (err) {
            console.error(err);
            setLoadFailed(true);
            toast.error("Failed to load repository data.");
        } finally {
            setLoading(false);
        }
    }, [selectedRepoFullName]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    useEffect(() => {
        if (!impersonatingUser) {
            setImpersonatedPermissions(null);
            return;
        }

        (async () => {
            try {
                const res = await apiClient.get(`/admin/permissions/${impersonatingUser.id}`);
                setImpersonatedPermissions(res.data?.permissions || null);
            } catch (err) {
                console.error("Failed to fetch impersonated user permissions:", err);
                toast.error("Could not load this person's permissions.");
            }
        })();
    }, [impersonatingUser]);

    const filteredRegisteredRepos = useMemo(() => {
        if (!impersonatingUser) return registeredRepos;
        if (!impersonatedPermissions) return [];

        const allowedPins = impersonatedPermissions.granularAllow?.maintenancePins || [];
        return registeredRepos.filter(r => allowedPins.includes(r.servx_pin));
    }, [registeredRepos, impersonatingUser, impersonatedPermissions]);

    useEffect(() => {
        if (impersonatingUser && filteredRegisteredRepos.length > 0) {
            const hasSelected = filteredRegisteredRepos.some(r => r.github_repo_full_name === selectedRepoFullName);
            if (!hasSelected) {
                setSelectedRepoFullName(filteredRegisteredRepos[0].github_repo_full_name);
            }
        }
    }, [impersonatingUser, filteredRegisteredRepos, selectedRepoFullName]);

    const [verificationStatus, setVerificationStatus] = useState<string>('PENDING');

    useEffect(() => {
        const registeredData = filteredRegisteredRepos.find(r => r.github_repo_full_name === selectedRepoFullName);
        if (!registeredData?.servx_pin) return;

        setVerificationStatus(registeredData.verification_status || 'PENDING');

        const sseUrl = `${apiClient.defaults.baseURL}/verify/status/${registeredData.servx_pin}`;
        const eventSource = new EventSource(sseUrl);

        eventSource.onmessage = (e) => {
            try {
                const data = JSON.parse(e.data);
                if (data.status) {
                    setVerificationStatus(data.status);
                }
            } catch(err) {
                console.error("SSE parse error", err);
            }
        };

        return () => eventSource.close();
    }, [filteredRegisteredRepos, selectedRepoFullName]);

    const handleRegister = async () => {
        const repo = repos.find(r => r.full_name === selectedRepoFullName);
        if (!repo) return;

        setRegistering(true);
        try {
            const res = await apiClient.post('/repositories', {
                githubRepoId: repo.id,
                githubRepoFullName: repo.full_name
            });
            toast.success("Kill Switch Initialized Successfully");
            await fetchData();
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to register repository.");
        } finally {
            setRegistering(false);
        }
    };

    const handleToggleMaintenance = async (pin: string, currentState: boolean) => {
        setToggling(true);
        try {
            await apiClient.patch(`/repositories/${pin}/maintenance`, {
                isMaintenance: !currentState
            });
            toast.success(`Maintenance mode ${!currentState ? 'ENABLED' : 'DISABLED'}`);
            await fetchData();
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to toggle maintenance mode.");
        } finally {
            setToggling(false);
        }
    };

    const activeRepo = repos.find(r => r.full_name === selectedRepoFullName);
    const registeredData = filteredRegisteredRepos.find(r => r.github_repo_full_name === selectedRepoFullName);
    const maintenanceOn = !!registeredData?.is_maintenance;
    const locked = verificationStatus !== 'VERIFIED';

    return (
        <Panel
            title="Repository Control & Maintenance"
            description="Switch a repository's app in or out of maintenance mode through the ServX SDK."
            className="h-fit"
        >
            <div className="flex flex-col gap-5">
                {impersonatingUser && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-note/50 bg-note/10 px-3 py-2.5 text-note">
                        <div className="flex min-w-0 items-start gap-3">
                            <Fingerprint className="mt-0.5 h-4 w-4 shrink-0" />
                            <div className="min-w-0">
                                <p className="text-sm font-semibold">Previewing repositories for {impersonatingUser.name}</p>
                                <p className="text-[13px]">{filteredRegisteredRepos.length} in their maintenance list. You are still signed in as yourself.</p>
                            </div>
                        </div>
                        <Button size="sm" variant="outline" onClick={onStopImpersonating}>
                            Exit Preview
                        </Button>
                    </div>
                )}

                {/* Repository selector */}
                <div className="flex max-w-md flex-col gap-1.5">
                    <Caps>Target repository</Caps>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <button
                                type="button"
                                disabled={loading}
                                className="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-left text-sm transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {loading ? (
                                    <span className="flex items-center gap-2 text-muted-foreground">
                                        <Loader2 className="h-4 w-4 animate-spin" /> Loading...
                                    </span>
                                ) : activeRepo ? (
                                    <span className="truncate font-mono text-[12px]">{activeRepo.full_name}</span>
                                ) : (
                                    <span className="text-muted-foreground">Select a repository</span>
                                )}
                                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                            </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="max-h-[240px] w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto">
                            {(!impersonatingUser ? repos : repos.filter(r => filteredRegisteredRepos.some(fr => fr.github_repo_full_name === r.full_name))).map(r => (
                                <DropdownMenuRadioItem
                                    key={r.id}
                                    value={r.full_name}
                                    onClick={() => setSelectedRepoFullName(r.full_name)}
                                    className="cursor-pointer truncate font-mono text-[12px]"
                                >
                                    {r.full_name}
                                </DropdownMenuRadioItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>

                {/* Status and actions */}
                {loading ? (
                    <Skeleton className="h-28 w-full" />
                ) : loadFailed ? (
                    <EmptySheet icon={AlertTriangle} title="Could not load your repositories." />
                ) : !activeRepo ? (
                    <EmptySheet icon={Search} title="Please select a valid GitHub repository." />
                ) : !registeredData && impersonatingUser ? (
                    <EmptySheet icon={Lock} title={`${activeRepo.full_name} is not in this person's maintenance list.`} />
                ) : !registeredData ? (
                    <EmptySheet
                        icon={Lock}
                        title="Not Connected"
                        action={
                            <Button onClick={handleRegister} disabled={registering}>
                                {registering ? <Loader2 className="h-4 w-4 animate-spin" /> : <Key className="h-4 w-4" />}
                                Initialize Kill Switch
                            </Button>
                        }
                    >
                        This repository is not yet bound to the ServX Control Plane. Initialize the Kill Switch to securely generate a PIN and enable remote SDK maintenance controls.
                    </EmptySheet>
                ) : (
                    <>
                        {/* The signature control: calm when off, redline when on */}
                        <div
                            className={cn(
                                'relative overflow-hidden rounded-md border-2 transition-colors duration-150',
                                maintenanceOn ? 'border-redline bg-redline/10' : 'border-border bg-card',
                            )}
                        >
                            {maintenanceOn && (
                                <span aria-hidden className="hatch pointer-events-none absolute inset-x-0 top-0 h-2 text-redline/70" />
                            )}
                            <div className={cn('flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between', maintenanceOn && 'pt-5')}>
                                <div className="min-w-0" aria-live="polite">
                                    <h3 className={cn('flex items-center gap-2 text-lg font-semibold', maintenanceOn ? 'text-redline' : 'text-foreground')}>
                                        <Power className="h-5 w-5 shrink-0" />
                                        {maintenanceOn ? 'Maintenance on' : 'Maintenance off'}
                                    </h3>
                                    <p className={cn('mt-1 text-sm', maintenanceOn ? 'text-redline' : 'text-muted-foreground')}>
                                        SDK instances running on client devices will {maintenanceOn ? 'be blocked entirely' : 'run normally'}.
                                    </p>
                                </div>

                                <div className="flex shrink-0 items-center gap-3 self-start rounded-sm border bg-background px-3 py-2 sm:self-center">
                                    <div className="flex flex-col">
                                        <span className="text-sm font-medium">Master Toggle</span>
                                        <Caps className="leading-none">Kill Switch</Caps>
                                    </div>
                                    <TooltipProvider>
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <div className="inline-flex">
                                                    <Switch
                                                        aria-label="Maintenance mode"
                                                        checked={registeredData.is_maintenance}
                                                        onCheckedChange={() => handleToggleMaintenance(registeredData.servx_pin, registeredData.is_maintenance)}
                                                        disabled={toggling || locked}
                                                        className="data-[state=checked]:border-redline data-[state=checked]:bg-redline"
                                                    />
                                                </div>
                                            </TooltipTrigger>
                                            {locked && (
                                                <TooltipContent>
                                                    <p>Pending E2E Verification Handshake</p>
                                                </TooltipContent>
                                            )}
                                        </Tooltip>
                                    </TooltipProvider>
                                </div>
                            </div>
                            {locked && (
                                <p className="border-t px-4 py-2 text-[13px] text-muted-foreground">
                                    Pending E2E verification handshake. The switch unlocks once the CLI has connected this repository.
                                </p>
                            )}
                        </div>

                        {/* Connection test: the CLI handshake */}
                        <div>
                            <h3 className="mb-2 text-sm font-semibold">E2E Verification Status</h3>
                            <ul className="grid divide-y rounded-sm border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                                {VERIFY_STEPS.map((step) => {
                                    const done = step.done.includes(verificationStatus);
                                    const active = verificationStatus === step.active;
                                    return (
                                        <li key={step.label} className="flex items-center gap-2.5 px-3 py-2.5">
                                            {done ? (
                                                <CheckCircle2 className="h-4 w-4 shrink-0 text-approved" />
                                            ) : active ? (
                                                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-hold" />
                                            ) : (
                                                <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                                            )}
                                            <span className={cn('min-w-0 flex-1 text-sm', !done && !active && 'text-muted-foreground')}>{step.label}</span>
                                            <span className="font-mono text-[11px] text-muted-foreground">{done ? 'done' : active ? 'checking' : 'waiting'}</span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>

                        {/* PIN and setup snippets */}
                        <div className="flex flex-col gap-3 border-t pt-5">
                            <div className="flex flex-wrap items-center gap-2">
                                <Key className="h-4 w-4 text-muted-foreground" />
                                <Caps>PIN</Caps>
                                <code className="select-all rounded-sm border bg-secondary px-1.5 py-0.5 font-mono text-[12px] font-semibold">{registeredData.servx_pin}</code>
                            </div>
                            <CodeLine
                                label="Env Configuration"
                                text={`NEXT_PUBLIC_SERVX_PIN=${registeredData.servx_pin}\nVITE_SERVX_PIN=${registeredData.servx_pin}`}
                                message="Copied environment variables!"
                                copyLabel="Copy Env String"
                            />
                            <CodeLine
                                label="CLI Initialize"
                                text={`npx @servx/cli init --key=${registeredData.servx_pin}`}
                                message="Copied CLI command string!"
                                copyLabel="Copy CLI Command"
                            />
                            <CodeLine
                                label="React SDK Install"
                                text="npm install @servx/react"
                                message="Copied React SDK install command!"
                                copyLabel="Copy React SDK Install Command"
                            />
                        </div>
                    </>
                )}
            </div>
        </Panel>
    );
};

// --- 2. Ghost Mode (UserCRM) ---
interface UserCRMProps {
    impersonatingUser: { id: string; email: string; name: string } | null;
    onStartImpersonate: (user: { id: string; email: string; name: string }) => void;
    onStopImpersonate: () => void;
}

const formatNameFromEmail = (email: string) => {
    const parts = email.split('@')[0].split('.');
    return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
};

const UserCRM: React.FC<UserCRMProps> = ({
    impersonatingUser,
    onStartImpersonate,
    onStopImpersonate
}) => {
    const { data: admins = [], isLoading } = useAdminList();

    const handleImpersonate = (userId: string, email: string, name: string) => {
        onStartImpersonate({ id: userId, email, name });
        logClientEvent('auth', `Previewed the repositories in the maintenance list of '${name}'`).catch(() => {});
    };

    return (
        <Panel
            title="Access Preview"
            description="See which repositories are in a teammate's maintenance list"
            actions={<Status tone="note" dot={false}>Admin only</Status>}
            bodyClassName="p-0"
        >
            {isLoading ? (
                <div className="flex flex-col gap-3 p-4">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                    <p className="text-[13px] text-muted-foreground">Fetching active team list...</p>
                </div>
            ) : admins.length === 0 ? (
                <div className="p-4">
                    <EmptySheet icon={ShieldX} title="No Teammates">
                        Invite teammates under Team &amp; Access Management first.
                    </EmptySheet>
                </div>
            ) : (
                <ul>
                    {admins.map((u) => {
                        const name = formatNameFromEmail(u.email);
                        const roleDisplay = u.role.charAt(0).toUpperCase() + u.role.slice(1);
                        const isCurrentImpersonating = impersonatingUser?.id === u.id;
                        return (
                            <li
                                key={u.id}
                                className={cn(
                                    'flex items-center justify-between gap-3 border-b px-4 py-2.5 last:border-b-0',
                                    isCurrentImpersonating && 'bg-accent',
                                )}
                            >
                                <div className="flex min-w-0 items-center gap-3">
                                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background font-mono text-[11px] text-muted-foreground">
                                        {name.substring(0, 2).toUpperCase()}
                                    </span>
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-medium">{name}</p>
                                        <div className="flex items-center gap-2">
                                            <span className="truncate font-mono text-[11px] text-muted-foreground">{u.email}</span>
                                            <Status tone={u.role === 'owner' ? 'note' : 'neutral'} dot={false}>{roleDisplay}</Status>
                                        </div>
                                    </div>
                                </div>
                                <Button
                                    size="sm"
                                    variant={isCurrentImpersonating ? "default" : "outline"}
                                    onClick={() => {
                                        if (isCurrentImpersonating) {
                                            onStopImpersonate();
                                        } else {
                                            handleImpersonate(u.id, u.email, name);
                                        }
                                    }}
                                    className="shrink-0"
                                >
                                    {isCurrentImpersonating ? "Stop" : "Preview"}
                                </Button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </Panel>
    );
};

// --- 3. Remote Task Executor ---
const TargetSelect = ({ options, value, onChange, placeholder, disabled }: any) => {
    const [open, onOpenChange] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const buttonRef = useRef<HTMLButtonElement>(null);

    const filteredOptions = options.filter((o: any) => o.label.toLowerCase().includes(searchQuery.toLowerCase()));
    const selectedLabel = options.find((o: any) => o.id === value)?.label;

    const dropdownContent = open ? (
        <>
            <div className="fixed inset-0 z-[100]" onClick={() => { onOpenChange(false); setSearchQuery(''); }} />
            <div
                className="fixed z-[101] flex w-full max-w-sm origin-top flex-col overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-float animate-in fade-in zoom-in-95 duration-150"
                style={{
                    top: buttonRef.current ? buttonRef.current.getBoundingClientRect().bottom + 8 : 0,
                    left: buttonRef.current ? buttonRef.current.getBoundingClientRect().left : 0,
                    width: buttonRef.current ? buttonRef.current.getBoundingClientRect().width : 'auto',
                }}
            >
                <div className="border-b p-2">
                    <div className="relative flex items-center">
                        <Search className="absolute left-3 h-4 w-4 text-muted-foreground" />
                        <Input
                            autoFocus
                            type="text"
                            placeholder="Search targets..."
                            aria-label="Search targets"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            className="pl-9"
                        />
                    </div>
                </div>
                <div className="flex max-h-[240px] flex-col overflow-y-auto p-1">
                    {filteredOptions.length === 0 ? (
                        <div className="p-4 text-center text-sm text-muted-foreground">
                            {options.length === 0 ? 'No options available' : 'No matches found'}
                        </div>
                    ) : (
                        filteredOptions.map((opt: any, index: number) => (
                            <button
                                key={opt.id ? `${opt.id}-${index}` : index}
                                type="button"
                                onClick={() => { onChange(opt.id); onOpenChange(false); setSearchQuery(''); }}
                                className={cn(
                                    'flex w-full items-center gap-3 rounded-sm px-3 py-2 text-left text-sm transition-colors hover:bg-accent/60',
                                    value === opt.id && 'bg-accent',
                                )}
                            >
                                <span className={cn(
                                    'grid h-4 w-4 shrink-0 place-items-center rounded-[2px] border',
                                    value === opt.id ? 'border-primary bg-primary text-primary-foreground' : 'border-line-strong',
                                )}>
                                    {value === opt.id && <Check className="h-3 w-3" />}
                                </span>
                                <span className="truncate">{opt.label}</span>
                            </button>
                        ))
                    )}
                </div>
            </div>
        </>
    ) : null;

    return (
        <div className="relative w-full">
            <button
                ref={buttonRef}
                type="button"
                disabled={disabled}
                onClick={() => { onOpenChange(!open); if (!open) setSearchQuery(''); }}
                className={cn(
                    'flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-md border bg-card px-3 text-left text-sm transition-colors',
                    'hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
                    open ? 'border-foreground' : 'border-input',
                    !selectedLabel && 'text-muted-foreground',
                )}
            >
                <span className="truncate">{selectedLabel || placeholder}</span>
                <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
            </button>
            {typeof document !== 'undefined' && document.body && createPortal(dropdownContent, document.body)}
        </div>
    );
};

// Providers the API can dump with native tools (see remoteTasks.ts)
const BACKUP_PROVIDERS = ['PostgreSQL', 'AWS RDS', 'MySQL', 'MariaDB', 'MongoDB'];

const TaskExecutor = () => {
    const [tasks, setTasks] = useState([
        { id: 1, taskKey: 'backup-db', name: 'Database Backup', desc: 'Trigger full backup of selected database to S3 storage', icon: Database, running: false, done: false },
        { id: 2, taskKey: 'clear-redis', name: 'Clear Redis Cache', desc: 'Delete every key in the selected Redis database', icon: Trash2, running: false, done: false },
        { id: 3, taskKey: 'sync-github', name: 'Sync GitHub Stats', desc: 'Fetch the latest commits, contributors and deployments for a repository', icon: RefreshCw, running: false, done: false },
    ]);

    const [selections, setSelections] = useState<Record<number, string>>({ 1: '', 2: '', 3: '' });
    const [preflightStates, setPreflightStates] = useState<Record<number, 'idle' | 'assessing' | 'preflight' | 'executing' | 'done'>>({ 1: 'idle', 2: 'idle', 3: 'idle' });
    const [preflightData, setPreflightData] = useState<Record<number, any>>({ 1: null, 2: null, 3: null });

    const [dbOptions, setDbOptions] = useState<{ id: string; label: string }[]>([]);
    const [redisOptions, setRedisOptions] = useState<{ id: string; label: string }[]>([]);
    const [repoOptions, setRepoOptions] = useState<{ id: string; label: string }[]>([]);
    const [loadingOptions, setLoadingOptions] = useState(true);

    const fetchOptions = useCallback(async () => {
        setLoadingOptions(true);
        try {
            const [connRes, githubRes] = await Promise.all([
                apiClient.get('/connections').catch(() => ({ data: [] })),
                apiClient.get('/github/repos', { skipAuthErrorLog: true }).catch(() => ({ data: [] })),
            ]);

            const connections = connRes?.data || [];
            const toOption = (c: any) => ({ id: c._id, label: c.name });
            setDbOptions(connections.filter((c: any) => BACKUP_PROVIDERS.includes(c.provider)).map(toOption));
            setRedisOptions(connections.filter((c: any) => c.provider === 'Redis').map(toOption));
            setRepoOptions((githubRes?.data || []).map((r: any) => ({ id: r.full_name, label: r.full_name })));
        } catch (err) {
            console.warn("Failed to fetch task options");
        } finally {
            setLoadingOptions(false);
        }
    }, []);

    useEffect(() => {
        fetchOptions();
    }, [fetchOptions]);

    const getOptionsForTask = (taskId: number) => {
        if (taskId === 1) return dbOptions;
        if (taskId === 2) return redisOptions;
        if (taskId === 3) return repoOptions;
        return [];
    };

    const getPlaceholderForTask = (taskId: number) => {
        if (taskId === 1) return "Select Database Connection...";
        if (taskId === 2) return "Select Redis Connection...";
        if (taskId === 3) return "Select GitHub Repository...";
        return "Select Target...";
    };

    const runPreflight = async (taskId: number) => {
        const task = tasks.find(t => t.id === taskId);
        const targetId = selections[taskId];
        if (!task || !targetId) return;

        setPreflightStates(prev => ({ ...prev, [taskId]: 'assessing' }));
        try {
            const assessment = await assessTask({ task: task.taskKey, targetId });
            setPreflightData(prev => ({ ...prev, [taskId]: assessment }));
            setPreflightStates(prev => ({ ...prev, [taskId]: 'preflight' }));
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to assess blast radius. Script aborted.");
            setPreflightStates(prev => ({ ...prev, [taskId]: 'idle' }));
        }
    };

    const executeTask = async (taskId: number) => {
        const task = tasks.find(t => t.id === taskId);
        const targetId = selections[taskId];
        if (!task || !targetId) return;

        setPreflightStates(prev => ({ ...prev, [taskId]: 'executing' }));
        setTasks(prev => prev.map(t => t.id === taskId ? { ...t, running: true } : t));

        try {
            const { message } = await runRemoteTask({ task: task.taskKey, targetId });
            setTasks(prev => prev.map(t => t.id === taskId ? { ...t, running: false, done: true } : t));
            setPreflightStates(prev => ({ ...prev, [taskId]: 'done' }));
            toast.success(message);
            try {
                await logClientEvent('task', `Admin triggered production task execution for '${task.taskKey}' against target connection`);
            } catch (err) {
                console.warn('Failed to submit client event logging:', err);
            }
        } catch (err: any) {
            setTasks(prev => prev.map(t => t.id === taskId ? { ...t, running: false } : t));
            setPreflightStates(prev => ({ ...prev, [taskId]: 'preflight' }));
            toast.error(err.response?.data?.message || 'Task failed. Please try again.');
        }
    };

    return (
        <Panel
            title="Remote Tasks"
            description="Run backups, cache clears and syncs. Each task shows what it will do before it runs."
            bodyClassName="p-0"
            className="h-fit"
        >
            <ul>
                {tasks.map(task => {
                    const selected = selections[task.id];
                    const hasSelection = !!selected;
                    const options = getOptionsForTask(task.id);
                    const placeholder = getPlaceholderForTask(task.id);
                    const preflightState = preflightStates[task.id];
                    const taskPreflight = preflightData[task.id];
                    const high = taskPreflight?.impactLevel === 'high';

                    return (
                        <li key={task.id} className="flex flex-col gap-3 border-b px-4 py-4 last:border-b-0">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background text-muted-foreground">
                                        <task.icon className="h-4 w-4" />
                                    </span>
                                    <span className="text-sm font-medium">{task.name}</span>
                                </div>

                                {task.done ? (
                                    <Status tone="approved">Done</Status>
                                ) : preflightState !== 'idle' ? (
                                    <Status tone="hold">{preflightState}</Status>
                                ) : null}
                            </div>

                            <p className="text-[13px] leading-snug text-muted-foreground">{task.desc}</p>

                            <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
                                <div className="min-w-0 w-full flex-1">
                                    {loadingOptions ? (
                                        <div className="flex h-10 w-full items-center justify-center gap-2 rounded-md border border-dashed text-[13px] text-muted-foreground">
                                            <Loader2 className="h-4 w-4 animate-spin" /> Loading targets...
                                        </div>
                                    ) : (
                                        <TargetSelect
                                            options={options}
                                            value={selected}
                                            onChange={(val: string) => {
                                                setSelections(prev => ({ ...prev, [task.id]: val }));
                                                setPreflightStates(prev => ({ ...prev, [task.id]: 'idle' }));
                                                setPreflightData(prev => ({ ...prev, [task.id]: null }));
                                            }}
                                            placeholder={placeholder}
                                            disabled={task.running || task.done || preflightState === 'assessing' || preflightState === 'executing'}
                                        />
                                    )}
                                </div>
                                {!task.done && preflightState === 'idle' && (
                                    <Button
                                        onClick={() => runPreflight(task.id)}
                                        disabled={!hasSelection || task.running}
                                        className="shrink-0"
                                    >
                                        Run Task
                                    </Button>
                                )}
                            </div>

                            {preflightState === 'assessing' && (
                                <div className="flex items-center gap-2 rounded-sm border border-hold/50 bg-hold/10 p-3 text-sm text-hold">
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    Checking what this task will do...
                                </div>
                            )}

                            {preflightState === 'preflight' && taskPreflight && (
                                <div className={cn(
                                    'flex flex-col gap-3 rounded-sm border p-3',
                                    high ? 'border-redline/50 bg-redline/10' : 'border-note/50 bg-note/10',
                                )}>
                                    <div className={cn('flex items-center gap-2', high ? 'text-redline' : 'text-note')}>
                                        {high ? <ShieldAlert className="h-4 w-4" /> : <Activity className="h-4 w-4" />}
                                        <h4 className="text-sm font-semibold">Pre-Flight Verification</h4>
                                    </div>
                                    <p className="text-sm leading-relaxed text-foreground">{taskPreflight.description}</p>
                                    <div className="flex flex-wrap justify-end gap-2">
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => {
                                                setPreflightStates(prev => ({ ...prev, [task.id]: 'idle' }));
                                                setPreflightData(prev => ({ ...prev, [task.id]: null }));
                                            }}
                                        >
                                            Abort
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant={high ? 'destructive' : 'default'}
                                            onClick={() => executeTask(task.id)}
                                        >
                                            Confirm & Run Task
                                        </Button>
                                    </div>
                                </div>
                            )}

                            {preflightState === 'executing' && (
                                <div className="flex flex-col gap-2 rounded-sm border border-hold/50 bg-hold/10 p-3">
                                    <div className="flex items-center gap-2 text-sm text-hold">
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                        <span>Firing Task Action...</span>
                                    </div>
                                    <div aria-hidden className="hatch h-1.5 w-full animate-pulse text-hold" />
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
        </Panel>
    );
};

const IntegrationHelpCenter = () => {
    const [activeTab, setActiveTab] = useState<'what' | 'can' | 'do'>('what');

    const steps = [
        {
            title: 'Generate a PIN',
            body: (
                <p>Select your repository in the dropdown above, and click <strong>Initialize Kill Switch</strong> to securely create a new PIN in our database.</p>
            ),
        },
        {
            title: 'Run the CLI initialization command',
            body: (
                <>
                    <p>Open your external repository's terminal and run the local initialization script with your generated PIN. This fires our 3-step E2E handshake:</p>
                    <div className="mt-2">
                        <CodeLine text="npx @servx/cli init --key=svx_YOUR_PIN" message="Copied CLI initialization command!" copyLabel="Copy CLI initialization command" />
                    </div>
                </>
            ),
        },
        {
            title: 'Install the React SDK package',
            body: (
                <>
                    <p>Install the React hooks in your web project to listen to active control plane signals:</p>
                    <div className="mt-2">
                        <CodeLine text="npm install @servx/react" message="Copied React SDK install command!" copyLabel="Copy React SDK install command" />
                    </div>
                </>
            ),
        },
        {
            title: 'Wrap your application',
            body: (
                <p>Wrap your root component in <code className="rounded-sm border bg-secondary px-1 py-0.5 font-mono text-[12px]">&lt;ServXProvider projectKey="YOUR_PIN" /&gt;</code>. The SDK then blocks the application within about 15 seconds of switching maintenance mode on.</p>
            ),
        },
    ];

    return (
        <Panel
            title="Help Center & Quick Start"
            description="How the kill switch, the CLI handshake and the React SDK fit together."
            className="h-fit"
        >
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'what' | 'can' | 'do')}>
                <TabsList className="w-full overflow-x-auto">
                    <TabsTrigger value="what">What is this?</TabsTrigger>
                    <TabsTrigger value="can">What can it do?</TabsTrigger>
                    <TabsTrigger value="do">What do I do?</TabsTrigger>
                </TabsList>

                <TabsContent value="what" className="mt-4 flex flex-col gap-3 text-sm leading-relaxed">
                    <p>
                        The <strong>ServX Control Plane</strong> is a centralized remote management system for switching your connected applications (repositories) in and out of maintenance mode.
                    </p>
                    <p>
                        Through the use of <strong>cryptographically secure PINs</strong>, external applications can establish a trusted relationship with this dashboard without sharing access tokens, GitHub passwords, or server credentials.
                    </p>
                    <div className="rounded-sm border bg-secondary p-3">
                        <p className="font-medium">Core Architecture Model</p>
                        <p className="mt-1 font-mono text-[12px] text-muted-foreground">
                            Dashboard (Hub) ➔ Maintenance status by PIN ➔ Connected Client (Spoke), checked every 15 seconds
                        </p>
                    </div>
                </TabsContent>

                <TabsContent value="can" className="mt-4 flex flex-col gap-3 text-sm leading-relaxed">
                    <p>
                        By integrating the <code className="font-mono text-[12px]">@servx/cli</code> and <code className="font-mono text-[12px]">@servx/react</code> SDK into your repository, you can:
                    </p>
                    <ul className="list-disc space-y-2 pl-5">
                        <li>
                            <strong>Remote Kill Switch:</strong> Take down or restore your client-facing application from this dashboard. Open pages follow within about 15 seconds.
                        </li>
                        <li>
                            <strong>Safe Toggle:</strong> The kill switch stays off limits until the CLI has proven that the repository is connected.
                        </li>
                    </ul>
                </TabsContent>

                <TabsContent value="do" className="mt-4 flex flex-col gap-4 text-sm leading-relaxed">
                    <p>Follow these 4 simple steps to connect an external project to this dashboard:</p>
                    <ol className="flex flex-col">
                        {steps.map((step, i) => (
                            <li key={step.title} className="flex items-start gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
                                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-sm border bg-background font-mono text-[11px] text-muted-foreground">{i + 1}</span>
                                <div className="min-w-0 flex-1">
                                    <h4 className="font-medium">{step.title}</h4>
                                    <div className="mt-1 text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground">{step.body}</div>
                                </div>
                            </li>
                        ))}
                    </ol>
                </TabsContent>
            </Tabs>
        </Panel>
    );
};

// --- PAGE LAYOUT & MAIN ENTRY ---
const OperationsContent = () => {
    const [impersonatingUser, setImpersonatingUser] = useState<{ id: string; email: string; name: string } | null>(null);

    return (
        <PageLayout
            title="Global Operations & Security"
            subtitle="Maintenance mode, the kill switch and remote tasks for your connected repositories."
            fullWidth={true}
        >
            <div className="grid animate-sheet-in gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
                {/* Main area */}
                <div className="flex min-w-0 flex-col gap-5">
                    <RepositoryControl
                        impersonatingUser={impersonatingUser}
                        onStopImpersonating={() => setImpersonatingUser(null)}
                    />
                    <IntegrationHelpCenter />
                    <TaskExecutor />
                </div>

                {/* Right column: access preview */}
                <aside className="min-w-0">
                    <UserCRM
                        impersonatingUser={impersonatingUser}
                        onStartImpersonate={(u) => setImpersonatingUser(u)}
                        onStopImpersonate={() => setImpersonatingUser(null)}
                    />
                </aside>
            </div>
        </PageLayout>
    );
};

const Operations = () => (
    <OperationsContent />
);

export default Operations;
