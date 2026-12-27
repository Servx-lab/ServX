import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Circle, Fingerprint, Globe, Key, Loader2, Lock, Power, Search, Trash2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Caps, EmptySheet, Panel } from '@/components/drawing';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { HoldToConfirm } from '@/components/vendor/arc/hold-to-confirm';
import { useAuth } from '@/contexts/AuthContext';
import { useRepos } from '@/features/github/hooks';
import apiClient from '@/lib/apiClient';
import { cn } from '@/lib/utils';
import { getPermissions } from '../admin/api';
import { CodeLine } from '@/components/CodeLine';
import { TargetSelect, type Target } from './TargetSelect';
import { useSwitchActions, useSwitches } from './hooks';
import { SDK_INSTALL, cliCommand } from './sdk';
import { mayFlip, onlyLocal, sitesOf } from './switches';
import type { MaintenanceSwitch, VerificationStatus } from './types';

export interface Teammate {
    id: string;
    email: string;
    name: string;
}

// A step is done once the status reaches one of `done`, and is the one waited for while it equals `active`.
const VERIFY_STEPS: { label: string; done: VerificationStatus[]; active: VerificationStatus }[] = [
    { label: 'PIN checked', done: ['AUTH_OK', 'ENV_OK', 'VERIFIED'], active: 'PENDING' },
    { label: 'React app found', done: ['ENV_OK', 'VERIFIED'], active: 'AUTH_OK' },
    { label: 'Connection tested', done: ['VERIFIED'], active: 'ENV_OK' },
];

const ago = (time: string) => formatDistanceToNow(new Date(time), { addSuffix: true });
const messageOf = (err: any, fallback: string): string => err?.response?.data?.message || fallback;

/** Follows the CLI while it runs. Once connected the status no longer changes. */
function useVerification(repo: MaintenanceSwitch | undefined): VerificationStatus {
    const [live, setLive] = useState<{ pin: string; status: VerificationStatus }>();
    const pin = repo?.servx_pin;
    const waiting = !!repo && repo.verification_status !== 'VERIFIED';

    useEffect(() => {
        if (!pin || !waiting) return;
        const stream = new EventSource(`${apiClient.defaults.baseURL}/verify/status/${pin}`);
        stream.onmessage = (e) => {
            try {
                const { status } = JSON.parse(e.data);
                if (status) setLive({ pin, status });
            } catch (err) {
                console.error('Unexpected verification status', err);
            }
        };
        return () => stream.close();
    }, [pin, waiting]);

    if (!repo || !waiting) return 'VERIFIED';
    return live?.pin === pin ? live.status : repo.verification_status;
}

const Sites = ({ repo }: { repo: MaintenanceSwitch }) => {
    const sites = sitesOf(repo);
    return (
        <div>
            <h3 className="mb-2 text-sm font-semibold">Sites that listen</h3>
            {sites.length > 0 && (
                <ul className="divide-y rounded-sm border">
                    {sites.map(([origin, time]) => (
                        <li key={origin} className="flex items-center gap-2.5 px-3 py-2.5">
                            <Globe className="h-4 w-4 shrink-0 text-muted-foreground" />
                            <span className="min-w-0 flex-1 truncate font-mono text-[12px]">{origin}</span>
                            <span className="shrink-0 text-[13px] text-muted-foreground">{ago(time)}</span>
                        </li>
                    ))}
                </ul>
            )}
            {onlyLocal(sites) && (
                <p className={cn('flex items-start gap-2 text-[13px] text-hold', sites.length > 0 && 'mt-2')}>
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    {sites.length
                        ? 'Only a copy on a computer listens so far. Add the PIN to the environment variables of your host and deploy.'
                        : 'No site has asked for this switch yet, so flipping it changes nothing. Install the React SDK, deploy, and open your site once.'}
                </p>
            )}
        </div>
    );
};

interface RepositoryControlProps {
    previewing: Teammate | null;
    onStopPreview: () => void;
}

export const RepositoryControl = ({ previewing, onStopPreview }: RepositoryControlProps) => {
    const { isGitHubReady } = useAuth();
    const switches = useSwitches();
    const github = useRepos(isGitHubReady);
    const { create, remove, flip } = useSwitchActions();
    const [picked, setPicked] = useState('');
    const [confirming, setConfirming] = useState<MaintenanceSwitch | null>(null);

    const access = useQuery({
        queryKey: ['admin-permissions', previewing?.id],
        queryFn: () => getPermissions(previewing!.id),
        enabled: !!previewing,
        staleTime: 0,
    });

    const visible = useMemo(() => {
        const all = switches.data ?? [];
        if (!previewing) return all;
        const permissions = access.data?.permissions;
        return permissions ? all.filter((s) => !s.shared && s.verification_status === 'VERIFIED' && mayFlip(permissions, s.servx_pin)) : [];
    }, [switches.data, previewing, access.data]);

    const targets = useMemo<Target[]>(() => {
        const known = new Set(visible.filter((s) => !s.shared).map((s) => s.github_repo_id));
        return [
            ...visible.map((s) => ({
                id: s.servx_pin,
                label: `${s.github_repo_full_name}${s.shared ? ' (shared with you)' : ''}${s.is_maintenance ? ' · maintenance on' : ''}`,
                group: 'With a switch',
            })),
            ...(previewing ? [] : (github.data ?? []))
                .filter((r) => !r.shared && !known.has(String(r.id)))
                .map((r) => ({ id: String(r.id), label: r.full_name, group: 'Other repositories' })),
        ];
    }, [visible, github.data, previewing]);

    // A repository keeps its place when it gets a switch: its id is then the PIN
    const asSwitch = visible.find((s) => s.servx_pin === picked || (!s.shared && s.github_repo_id === picked));
    const selected = asSwitch?.servx_pin ?? (targets.some((t) => t.id === picked) ? picked : targets[0]?.id ?? '');
    const repo = visible.find((s) => s.servx_pin === selected);

    const status = useVerification(repo);
    const locked = status !== 'VERIFIED';
    const on = !!repo?.is_maintenance;
    const loading = switches.isPending || (previewing ? access.isPending : github.isPending && !visible.length);
    const refetchSwitches = switches.refetch;

    // The list still holds the old status when the CLI finishes
    useEffect(() => {
        if (repo && repo.verification_status !== 'VERIFIED' && status === 'VERIFIED') void refetchSwitches();
    }, [repo, status, refetchSwitches]);

    const handleFlip = async (target: MaintenanceSwitch, next: boolean) => {
        setConfirming(null);
        try {
            await flip.mutateAsync({ pin: target.servx_pin, on: next });
            toast.success(`Maintenance is ${next ? 'on' : 'off'} for ${target.github_repo_full_name}`);
        } catch (err) {
            toast.error(messageOf(err, 'The switch could not be flipped. It is still as it was.'));
        }
    };

    const handleCreate = async () => {
        try {
            await create.mutateAsync(selected);
            toast.success('Maintenance switch set up');
        } catch (err) {
            toast.error(messageOf(err, 'The switch could not be set up.'));
        }
    };

    const handleRemove = async (target: MaintenanceSwitch) => {
        try {
            await remove.mutateAsync(target.servx_pin);
            toast.success(`Removed the switch of ${target.github_repo_full_name}`);
        } catch (err) {
            toast.error(messageOf(err, 'The switch could not be removed.'));
        }
    };

    return (
        <Panel
            title="Repository Control & Maintenance"
            description="Switch a repository's app in or out of maintenance mode through the ServX SDK."
            className="h-fit"
        >
            <div className="flex flex-col gap-5">
                {previewing && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-note/50 bg-note/10 px-3 py-2.5 text-note">
                        <div className="flex min-w-0 items-start gap-3">
                            <Fingerprint className="mt-0.5 h-4 w-4 shrink-0" />
                            <div className="min-w-0">
                                <p className="text-sm font-semibold">The switches {previewing.name} can flip</p>
                                <p className="text-[13px]">
                                    {access.isPending ? 'Loading…' : access.isError ? "Could not load this person's permissions." : `${visible.length} of yours.`} You are still signed in as yourself.
                                </p>
                            </div>
                        </div>
                        <Button size="sm" variant="outline" onClick={onStopPreview}>
                            Exit Preview
                        </Button>
                    </div>
                )}

                {/* Repository selector */}
                <div className="flex max-w-md flex-col gap-1.5">
                    <Caps>Target repository</Caps>
                    <TargetSelect
                        label="Target repository"
                        options={targets}
                        value={selected}
                        onChange={setPicked}
                        placeholder="Select a repository"
                        disabled={loading || !targets.length}
                    >
                        {loading && (
                            <span className="flex items-center gap-2 text-muted-foreground">
                                <Loader2 className="h-4 w-4 animate-spin" /> Loading...
                            </span>
                        )}
                    </TargetSelect>
                    {!previewing && github.isError && visible.length > 0 && (
                        <p className="text-[13px] text-muted-foreground">
                            {messageOf(github.error, 'GitHub could not be read.')} Your switches work without it.{' '}
                            <Link to="/github" className="underline underline-offset-2 hover:text-foreground">Open GitHub</Link>
                        </p>
                    )}
                </div>

                {/* Status and actions */}
                {loading ? (
                    <Skeleton className="h-28 w-full" />
                ) : switches.isError && !switches.data ? (
                    <EmptySheet
                        icon={AlertTriangle}
                        title="Could not load your maintenance switches."
                        action={<Button size="sm" variant="outline" onClick={() => void switches.refetch()}>Try again</Button>}
                    >
                        Your apps keep the state they have.
                    </EmptySheet>
                ) : previewing && !repo ? (
                    <EmptySheet icon={Lock} title={`${previewing.name} cannot flip any of your switches.`}>
                        You choose who may under Administration.
                    </EmptySheet>
                ) : !selected ? (
                    <EmptySheet
                        icon={Search}
                        title="No GitHub repositories to pick from."
                        action={
                            <Button asChild size="sm" variant="outline">
                                <Link to="/github">Open GitHub</Link>
                            </Button>
                        }
                    >
                        {github.isError ? messageOf(github.error, 'GitHub could not be read.') : 'Your GitHub account has no repositories ServX can see.'}
                    </EmptySheet>
                ) : !repo ? (
                    <EmptySheet
                        icon={Lock}
                        title="Not set up yet"
                        action={
                            <Button onClick={() => void handleCreate()} disabled={create.isPending}>
                                {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Key className="h-4 w-4" />}
                                Set up maintenance switch
                            </Button>
                        }
                    >
                        Create a PIN for this repository. Your React app uses it, through <code className="font-mono text-[12px]">@servx/react</code>, to show a maintenance screen when you switch it on here.
                    </EmptySheet>
                ) : (
                    <>
                        {/* The signature control: calm when off, redline when on */}
                        <div
                            className={cn(
                                'relative overflow-hidden rounded-md border-2 transition-colors duration-150',
                                on ? 'border-redline bg-redline/10' : 'border-border bg-card',
                            )}
                        >
                            {on && <span aria-hidden className="hatch pointer-events-none absolute inset-x-0 top-0 h-2 text-redline/70" />}
                            <div className={cn('flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between', on && 'pt-5')}>
                                <div className="min-w-0" aria-live="polite">
                                    <h3 className={cn('flex items-center gap-2 text-lg font-semibold', on ? 'text-redline' : 'text-foreground')}>
                                        <Power className="h-5 w-5 shrink-0" />
                                        {on ? 'Maintenance on' : 'Maintenance off'}
                                    </h3>
                                    <p className={cn('mt-1 text-sm', on ? 'text-redline' : 'text-muted-foreground')}>
                                        {on ? 'Visitors see the maintenance screen.' : 'Your app runs normally.'}
                                        {repo.maintenance_changed_at && (
                                            <> Switched {on ? 'on' : 'off'} {ago(repo.maintenance_changed_at)}{repo.maintenance_changed_by && ` by ${repo.maintenance_changed_by}`}.</>
                                        )}
                                    </p>
                                </div>

                                <div className="flex shrink-0 items-center gap-3 self-start rounded-sm border bg-background px-3 py-2 sm:self-center">
                                    <div className="flex flex-col">
                                        <span className="text-sm font-medium">Master Toggle</span>
                                        <Caps className="leading-none">Maintenance switch</Caps>
                                    </div>
                                    <Switch
                                        aria-label={`Maintenance mode for ${repo.github_repo_full_name}`}
                                        checked={on}
                                        onCheckedChange={(next) => (next ? setConfirming(repo) : void handleFlip(repo, false))}
                                        disabled={flip.isPending || locked || !!previewing}
                                        className="data-[state=checked]:border-redline data-[state=checked]:bg-redline"
                                    />
                                </div>
                            </div>
                            {locked && (
                                <p className="border-t px-4 py-2 text-[13px] text-muted-foreground">
                                    Run the CLI command below in your app. The switch unlocks once it has connected. A set-up that is not finished after 7 days is removed.
                                </p>
                            )}
                        </div>

                        {locked ? (
                            <div>
                                <h3 className="mb-2 text-sm font-semibold">Connection check</h3>
                                <ul className="grid divide-y rounded-sm border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                                    {VERIFY_STEPS.map((step) => {
                                        const done = step.done.includes(status);
                                        const active = status === step.active;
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
                                                <span className="font-mono text-[11px] text-muted-foreground">{done ? 'done' : 'waiting'}</span>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        ) : (
                            <Sites repo={repo} />
                        )}

                        {/* PIN and setup snippets */}
                        {!repo.shared && !previewing && (
                            <div className="flex flex-col gap-3 border-t pt-5">
                                <div className="flex flex-wrap items-center gap-2">
                                    <Key className="h-4 w-4 text-muted-foreground" />
                                    <Caps>PIN</Caps>
                                    <code className="select-all rounded-sm border bg-secondary px-1.5 py-0.5 font-mono text-[12px] font-semibold">{repo.servx_pin}</code>
                                </div>
                                <CodeLine label="CLI Initialize" text={cliCommand(repo.servx_pin)} copyLabel="Copy CLI Command" />
                                <CodeLine label="React SDK Install" text={SDK_INSTALL} copyLabel="Copy React SDK Install Command" />
                                <CodeLine
                                    label="Env Configuration, also at your host"
                                    text={`NEXT_PUBLIC_SERVX_PIN=${repo.servx_pin}\nVITE_SERVX_PIN=${repo.servx_pin}`}
                                    copyLabel="Copy Env String"
                                />
                                {!on && (
                                    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                                        <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">
                                            Removing the switch ends its PIN. The app then runs normally, and a new switch gets a new PIN.
                                        </p>
                                        <HoldToConfirm
                                            key={repo.servx_pin}
                                            label="Hold to remove"
                                            confirmedLabel="Removing"
                                            tone="danger"
                                            icon={<Trash2 strokeWidth={1.75} />}
                                            confirmed={remove.isPending}
                                            onConfirm={() => void handleRemove(repo)}
                                            className="shrink-0"
                                        />
                                    </div>
                                )}
                            </div>
                        )}
                    </>
                )}
            </div>

            <AlertDialog open={!!confirming} onOpenChange={(open) => !open && setConfirming(null)}>
                <AlertDialogContent className="sm:max-w-[425px]">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2 text-redline">
                            <Power className="h-5 w-5" /> Switch maintenance on?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            Everyone who has {confirming?.github_repo_full_name} open sees a maintenance screen within about 15 seconds, and cannot use the app until you switch it off. What they typed and did not save is lost.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => confirming && void handleFlip(confirming, true)}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            Switch on
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Panel>
    );
};
