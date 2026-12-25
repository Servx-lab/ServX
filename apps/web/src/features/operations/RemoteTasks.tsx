import { useMemo, useState } from 'react';
import { Activity, Database, Download, Loader2, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Panel, Status } from '@/components/drawing';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useConnections } from '@/features/databases/hooks';
import { useRepos } from '@/features/github/hooks';
import { cn } from '@/lib/utils';
import { TargetSelect, type Target } from './TargetSelect';
import { assessTask, executeTask } from './api';
import type { RemoteTask, TaskAssessment, TaskResult } from './types';

// Providers the API can export with their own tools (see remoteTasks.ts)
const BACKUP_PROVIDERS = ['PostgreSQL', 'AWS RDS', 'MySQL', 'MariaDB', 'MongoDB'];

interface Task {
    key: RemoteTask;
    name: string;
    description: string;
    icon: typeof Database;
    placeholder: string;
    /** Said when there is nothing to pick. */
    nothing: string;
}

const TASKS: Task[] = [
    {
        key: 'backup-db',
        name: 'Database Backup',
        description: 'Export a whole database into one file',
        icon: Database,
        placeholder: 'Select Database Connection...',
        nothing: 'Connect a PostgreSQL, MySQL, MariaDB or MongoDB database first',
    },
    {
        key: 'clear-redis',
        name: 'Clear Redis Cache',
        description: 'Delete every key in the selected Redis database',
        icon: Trash2,
        placeholder: 'Select Redis Connection...',
        nothing: 'Connect a Redis database first',
    },
    {
        key: 'sync-github',
        name: 'Sync GitHub Stats',
        description: 'Fetch the latest commits, contributors and deployments for a repository',
        icon: RefreshCw,
        placeholder: 'Select GitHub Repository...',
        nothing: 'Connect GitHub first',
    },
];

type Phase = { is: 'idle'; result?: TaskResult } | { is: 'assessing' } | { is: 'preflight' | 'executing'; plan: TaskAssessment };

const TaskRow = ({ task, options, loading, failed }: { task: Task; options: Target[]; loading: boolean; failed: boolean }) => {
    const [targetId, setTargetId] = useState('');
    const [phase, setPhase] = useState<Phase>({ is: 'idle' });
    const body = { task: task.key, targetId };
    const busy = phase.is === 'assessing' || phase.is === 'executing';
    const result = phase.is === 'idle' ? phase.result : undefined;

    const assess = async () => {
        setPhase({ is: 'assessing' });
        try {
            setPhase({ is: 'preflight', plan: await assessTask(body) });
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Could not check what this task would do. Nothing was run.');
            setPhase({ is: 'idle' });
        }
    };

    const execute = async (plan: TaskAssessment) => {
        setPhase({ is: 'executing', plan });
        try {
            const done = await executeTask(body);
            setPhase({ is: 'idle', result: done });
            toast.success(done.message);
            if (done.download) window.location.assign(done.download);
        } catch (err: any) {
            setPhase({ is: 'preflight', plan });
            toast.error(err.response?.data?.message || 'The connection ended before the task did. It may still have finished.');
        }
    };

    return (
        <li className="flex flex-col gap-3 border-b px-4 py-4 last:border-b-0">
            <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background text-muted-foreground">
                        <task.icon className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-medium">{task.name}</span>
                </div>
                {result ? <Status tone="approved">Done</Status> : phase.is !== 'idle' && <Status tone="hold">{{ assessing: 'Checking', preflight: 'Confirm', executing: 'Running' }[phase.is]}</Status>}
            </div>

            <p className="text-[13px] leading-snug text-muted-foreground">{task.description}</p>

            <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
                <div className="w-full min-w-0 flex-1">
                    <TargetSelect
                        label={task.name}
                        options={options}
                        value={targetId}
                        onChange={(id) => {
                            setTargetId(id);
                            setPhase({ is: 'idle' });
                        }}
                        placeholder={failed ? 'Could not load the list. Reload the page.' : options.length ? task.placeholder : task.nothing}
                        disabled={loading || busy || !options.length}
                    >
                        {loading && (
                            <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
                                <Loader2 className="h-4 w-4 animate-spin" /> Loading targets...
                            </span>
                        )}
                    </TargetSelect>
                </div>
                {phase.is === 'idle' && (
                    <Button onClick={() => void assess()} disabled={!targetId} className="shrink-0">
                        {result ? 'Run Again' : 'Run Task'}
                    </Button>
                )}
            </div>

            {result && (
                <p className="text-[13px]" role="status">
                    {result.message}
                    {result.download && (
                        <>
                            {' '}
                            <a href={result.download} className="whitespace-nowrap font-medium underline underline-offset-2">
                                <Download className="inline h-3.5 w-3.5 align-[-2px]" /> Download again
                            </a>{' '}
                            <span className="text-muted-foreground">works for 15 minutes.</span>
                        </>
                    )}
                </p>
            )}

            {phase.is === 'assessing' && (
                <div className="flex items-center gap-2 rounded-sm border border-hold-mark/60 bg-hold-mark/10 p-3 text-sm text-hold">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Checking what this task will do...
                </div>
            )}

            {phase.is === 'preflight' && <Preflight plan={phase.plan} onCancel={() => setPhase({ is: 'idle' })} onConfirm={() => void execute(phase.plan)} />}

            {phase.is === 'executing' && (
                <div className="flex flex-col gap-2 rounded-sm border border-hold-mark/60 bg-hold-mark/10 p-3">
                    <div className="flex items-center gap-2 text-sm text-hold">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Running. Keep this page open until it is done.</span>
                    </div>
                    <div aria-hidden className="hatch h-1.5 w-full animate-pulse text-hold" />
                </div>
            )}
        </li>
    );
};

const Preflight = ({ plan, onCancel, onConfirm }: { plan: TaskAssessment; onCancel: () => void; onConfirm: () => void }) => {
    const high = plan.impactLevel === 'high';
    return (
        <div className={cn('flex flex-col gap-3 rounded-sm border p-3', high ? 'border-redline/50 bg-redline/10' : 'border-note/50 bg-note/10')}>
            <div className={cn('flex items-center gap-2', high ? 'text-redline' : 'text-note')}>
                {high ? <ShieldAlert className="h-4 w-4" /> : <Activity className="h-4 w-4" />}
                <h4 className="text-sm font-semibold">Pre-Flight Verification</h4>
            </div>
            <p className="text-sm leading-relaxed text-foreground">{plan.description}</p>
            <div className="flex flex-wrap justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={onCancel}>
                    Abort
                </Button>
                <Button size="sm" variant={high ? 'destructive' : 'default'} onClick={onConfirm}>
                    Confirm & Run Task
                </Button>
            </div>
        </div>
    );
};

export const RemoteTasks = () => {
    const { isGitHubReady } = useAuth();
    const connections = useConnections();
    const repos = useRepos(isGitHubReady);

    const options = useMemo<Record<RemoteTask, Target[]>>(() => {
        // A teammate looks at a shared database; tasks on it are for its owner
        const own = connections.connections.filter((c) => !c.shared);
        const from = (providers: string[]) =>
            own.filter((c) => providers.includes(c.provider)).map((c) => ({ id: c._id, label: `${c.name} (${c.provider})` }));
        return {
            'backup-db': from(BACKUP_PROVIDERS),
            'clear-redis': from(['Redis']),
            'sync-github': (repos.data ?? []).filter((r) => !r.shared).map((r) => ({ id: r.full_name, label: r.full_name })),
        };
    }, [connections.connections, repos.data]);

    return (
        <Panel
            title="Remote Tasks"
            description="Run backups, cache clears and syncs. Each task shows what it will do before it runs."
            bodyClassName="p-0"
            className="h-fit"
        >
            <ul>
                {TASKS.map((task) => (
                    <TaskRow
                        key={task.key}
                        task={task}
                        options={options[task.key]}
                        loading={task.key === 'sync-github' ? repos.isPending : connections.loading}
                        failed={task.key !== 'sync-github' && connections.failed}
                    />
                ))}
            </ul>
        </Panel>
    );
};
