import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { ArrowRight, BellRing, ExternalLink, Loader2, Lock, Package, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { EmptySheet, Panel, Status, toneFor } from '@/components/drawing';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { useAlertChannels } from '@/features/alerts/hooks';
import { githubProblem } from '@/features/github/api';
import { useRepos } from '@/features/github/hooks';
import { cn } from '@/lib/utils';
import type { Finding, Severity, Watch } from './api';
import { partsOf, SEVERITIES, type PackageGroup } from './groups';
import { usePackageActions, usePackages } from './hooks';

const reasonOf = (err: any): string => err?.response?.data?.message ?? 'ServX could not be reached. Try again in a moment.';
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const LINK = 'underline decoration-line-strong underline-offset-4 hover:decoration-foreground';

function SeverityTag({ severity, malware, className }: { severity: Severity; malware?: boolean; className?: string }) {
  return (
    <Status tone={malware ? 'redline' : toneFor(severity)} className={className}>
      {malware ? 'Malware' : severity === 'unknown' ? 'Not rated' : severity}
    </Status>
  );
}

function Hole({ finding }: { finding: Finding }) {
  const { hide } = usePackageActions();
  return (
    <li className="flex items-start gap-3 border-t py-2.5 first:border-t-0">
      <SeverityTag severity={finding.severity} malware={finding.malware} className="mt-0.5 w-[5.5rem] shrink-0" />
      <span className="min-w-0 flex-1 text-[13px]">
        <span className="block break-words">{finding.summary}</span>
        <a href={`https://osv.dev/vulnerability/${finding.report}`} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex max-w-full items-center gap-1 text-muted-foreground hover:text-foreground">
          <span className="truncate font-mono text-[11px]">{finding.cve ?? finding.report}</span>
          <ExternalLink className="h-3 w-3 shrink-0" />
        </a>
      </span>
      <Button
        size="sm"
        variant="ghost"
        className="h-7 px-2 text-[13px] text-muted-foreground"
        aria-label={`${finding.hidden ? 'Show' : 'Hide'} ${finding.cve ?? finding.report}`}
        disabled={hide.isPending}
        onClick={() => hide.mutate({ id: finding.id, hidden: !finding.hidden }, { onError: (err) => toast.error('Not changed', { description: reasonOf(err) }) })}
      >
        {finding.hidden ? 'Show again' : 'Hide'}
      </Button>
    </li>
  );
}

function PackageRow({ group, showFiles }: { group: PackageGroup; showFiles: boolean }) {
  return (
    <li className="border-b px-4 py-3 last:border-b-0">
      <div className="flex items-start gap-3">
        <SeverityTag severity={group.severity} malware={group.malware} className="mt-0.5 w-[5.5rem] shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold">{group.name}</p>
          {group.versions.map((v) => (
            <p key={v.version} className="mt-0.5 break-words text-[13px] text-muted-foreground">
              <span className="font-mono text-[12px] [overflow-wrap:anywhere]">{v.version}</span>
              {group.malware ? (
                <span className="text-redline"> · remove it and change every password and key it could read</span>
              ) : v.upgrade ? (
                <>
                  <ArrowRight aria-label="go to" className="mx-1.5 inline h-3 w-3" />
                  <span className="font-mono text-[12px] font-medium text-foreground">{v.upgrade}</span>
                  {v.left > 0 && ` closes all but ${v.left}`}
                </>
              ) : (
                ' · no version closes it yet'
              )}
              {v.direct ? ' · you use it yourself' : v.via.length > 0 && ` · comes with ${v.via.slice(0, 3).join(', ')}${v.via.length > 3 ? ` and ${v.via.length - 3} more` : ''}`}
              {showFiles && ` · ${v.files.slice(0, 2).join(', ')}${v.files.length > 2 ? ` and ${v.files.length - 2} more` : ''}`}
            </p>
          ))}
          <details className="mt-1">
            <summary className="cursor-pointer text-[13px] text-muted-foreground hover:text-foreground">{count(group.findings.length, 'known hole')}</summary>
            <ul className="mt-1">{group.findings.map((finding) => <Hole key={finding.id} finding={finding} />)}</ul>
          </details>
        </div>
      </div>
    </li>
  );
}

/** A part of the list that is closed until somebody asks for it. */
function Aside({ title, groups, showFiles }: { title: string; groups: PackageGroup[]; showFiles: boolean }) {
  if (!groups.length) return null;
  return (
    <details className="border-t">
      <summary className="cursor-pointer px-4 py-3 text-[13px] text-muted-foreground hover:text-foreground">{title}: {count(groups.length, 'package')}</summary>
      <ul className="border-t">{groups.map((group) => <PackageRow key={group.key} group={group} showFiles={showFiles} />)}</ul>
    </details>
  );
}

function RepositoryPanel({ watch, chosen }: { watch: Watch; chosen: boolean }) {
  const { check, remove } = usePackageActions();
  const { product, dev, hidden } = useMemo(() => partsOf(watch.findings), [watch.findings]);
  const box = useRef<HTMLDivElement>(null);
  // Alerts link to the repository
  useEffect(() => {
    if (chosen) box.current?.scrollIntoView({ block: 'start' });
  }, [chosen]);

  const read = watch.files.filter((file) => !file.problem);
  const problems = watch.files.filter((file) => file.problem);
  const unpinned = watch.files.reduce((sum, file) => sum + (file.unpinned ?? 0), 0);
  const packages = read.reduce((sum, file) => sum + file.packages, 0);
  const showFiles = watch.files.length > 1;
  const [owner, name] = watch.repo.split('/');
  const severities = SEVERITIES.map((severity) => [severity, product.filter((g) => g.severity === severity).length] as const).filter(([, n]) => n);

  return (
    <div ref={box} className="scroll-mt-4">
      <Panel
        title={<span className="flex flex-wrap items-center gap-2 break-all">{name}{watch.private && <Lock aria-label="Private" className="h-3.5 w-3.5 text-muted-foreground" />}</span>}
        description={[
          owner,
          read.length > 0 && `${count(packages, 'package')} in ${read.length === 1 ? read[0].path : `${read.length} lock files`}`,
          watch.checkedAt && `checked ${formatDistanceToNow(new Date(watch.checkedAt), { addSuffix: true })}`,
        ].filter(Boolean).join(' · ')}
        className={cn(chosen && 'border-foreground/40')}
        bodyClassName="p-0"
        actions={
          <>
            <Button size="sm" variant="outline" disabled={watch.checking || check.isPending} onClick={() => check.mutate(watch.id, { onError: (err) => toast.error('Not checked', { description: reasonOf(err) }) })}>
              <RefreshCw className={cn('h-4 w-4', watch.checking && 'animate-spin')} />
              {watch.checking ? 'Checking' : 'Check now'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              aria-label={`Stop watching ${watch.repo}`}
              disabled={remove.isPending}
              className="px-2 text-redline hover:border-redline hover:bg-redline/10 hover:text-redline"
              onClick={() => {
                if (window.confirm(`Stop watching ${watch.repo}? What was found is deleted too.`)) remove.mutate(watch.id, { onError: (err) => toast.error('Not removed', { description: reasonOf(err) }) });
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </>
        }
      >
        {watch.error && <p role="alert" className="border-b px-4 py-3 text-[13px] text-redline">{watch.error}</p>}
        {!watch.checkedAt ? (
          !watch.error && <p role="status" className="px-4 py-6 text-center text-sm text-muted-foreground">Reading the lock files. This takes a few seconds.</p>
        ) : !watch.files.length ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">There is no lock file in this repository, so the exact versions are not known. Commit the one your package manager writes, and ServX reads it.</p>
        ) : product.length ? (
          <>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-4 py-3 text-[13px] text-muted-foreground">
              {count(product.length, 'package')} in your product {product.length === 1 ? 'has' : 'have'} known holes
              {severities.map(([severity, n]) => <Status key={severity} tone={toneFor(severity)}>{n} {severity === 'unknown' ? 'not rated' : severity}</Status>)}
            </p>
            <ul>{product.map((group) => <PackageRow key={group.key} group={group} showFiles={showFiles} />)}</ul>
          </>
        ) : (
          read.length > 0 && <p className="px-4 py-6 text-center text-sm text-muted-foreground">No known hole in what your product runs.</p>
        )}
        <Aside title="Only used in development" groups={dev} showFiles={showFiles} />
        <Aside title="Hidden" groups={hidden} showFiles={showFiles} />
        {(problems.length > 0 || unpinned > 0) && (
          <ul className="space-y-1 border-t px-4 py-3 text-[13px] text-hold">
            {problems.map((file) => <li key={file.path} className="break-words"><span className="font-mono text-[12px]">{file.path}</span>: {file.problem}</li>)}
            {unpinned > 0 && <li>{count(unpinned, 'package has', 'packages have')} no exact version in {watch.files.filter((f) => f.unpinned).map((f) => f.path).join(', ')} and could not be checked.</li>}
          </ul>
        )}
      </Panel>
    </div>
  );
}

const SHOWN = 30;

function AddRepository({ watches, limit }: { watches: Watch[]; limit: number }) {
  const { isGitHubReady } = useAuth();
  const { data: repos = [], error, isPending } = useRepos(isGitHubReady);
  const { add } = usePackageActions();
  const [search, setSearch] = useState('');
  const full = limit > 0 && watches.length >= limit;
  const watched = new Set(watches.map((w) => w.repo));
  const wanted = search.trim().toLowerCase();
  const exact = (name: string) => Number(name.toLowerCase() === wanted);
  const open = repos
    .filter((r) => !r.shared && !watched.has(r.full_name) && r.full_name.toLowerCase().includes(wanted))
    .sort((a, b) => exact(b.name) - exact(a.name));
  const watch = (name: string) => add.mutate(name, { onSuccess: () => toast.success(`${name} is watched now`), onError: (err) => toast.error('Not added', { description: reasonOf(err) }) });

  return (
    <Panel title="Watch a repository" description={full ? `You watch ${limit} repositories, which is the most.` : 'Checked every day, and after a push that changes a lock file.'} className="self-start">
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Names and versions of its packages, also of a private repository, are sent to{' '}
        <a href="https://osv.dev" target="_blank" rel="noreferrer" className={LINK}>OSV</a>, Google's open database of known holes. Your code and the name of the repository are not. Nothing is sent before you add a repository here.
      </p>
      {!full && (
        <div className="mt-4 border-t pt-4">
          {repos.length > 8 && <Input aria-label="Search your repositories" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search your repositories" className="mb-2" />}
          {error && !repos.length ? (
            <p role="alert" className="text-[13px] text-redline">{githubProblem(error).message}</p>
          ) : isPending && !repos.length ? (
            <div className="grid place-items-center py-6" role="status" aria-label="Loading your repositories"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : !open.length ? (
            <p className="text-[13px] text-muted-foreground">{search ? 'No repository with this name.' : repos.length ? 'You watch all of them.' : 'You have no repositories at GitHub yet.'}</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {open.slice(0, SHOWN).map((repo) => (
                <li key={repo.id} className="flex items-center gap-2 border-b py-2 last:border-b-0">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[13px]"><span className="truncate">{repo.name}</span>{repo.private && <Lock aria-label="Private" className="h-3 w-3 shrink-0 text-muted-foreground" />}</span>
                    <span className="block truncate font-mono text-[11px] text-muted-foreground">{[repo.owner.login, repo.language].filter(Boolean).join(' · ')}</span>
                  </span>
                  <Button size="sm" variant="outline" className="px-2" aria-label={`Watch ${repo.full_name}`} disabled={add.isPending} onClick={() => watch(repo.full_name)}>
                    {add.isPending && add.variables === repo.full_name ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  </Button>
                </li>
              ))}
              {open.length > SHOWN && <li className="py-2 text-[13px] text-muted-foreground">And {open.length - SHOWN} more. Search for the one you want.</li>}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}

/** Packages: known holes in what each repository installs, and the version that closes them. */
export default function PackagesPage() {
  const { data, isError } = usePackages();
  const { data: channels } = useAlertChannels();
  const [params] = useSearchParams();
  const watches = data?.watches ?? [];

  return (
    <PageLayout title="Packages" subtitle="Known holes in the packages your repositories use, and the versions that close them." fullWidth>
      <div className="grid w-full animate-sheet-in gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          {channels && !channels.some((c) => c.enabled) && watches.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border bg-card px-4 py-3 text-[13px] text-muted-foreground">
              <BellRing className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 basis-56">New holes are only shown here so far. Connect Slack, Discord or Telegram to be told about serious ones.</span>
              <Button size="sm" variant="outline" asChild><Link to="/settings?tab=alerts">Set up alerts</Link></Button>
            </p>
          )}
          {watches.map((watch) => <RepositoryPanel key={watch.id} watch={watch} chosen={params.get('repo') === watch.id} />)}
          {!watches.length &&
            (!data && !isError ? (
              <div className="grid place-items-center py-8" role="status" aria-label="Loading packages"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
            ) : (
              <EmptySheet icon={Package} title={isError ? 'Could not load your repositories.' : 'No repository watched yet'}>
                {isError ? 'It is tried again by itself.' : 'Add one, and you see which of its packages have a known hole. A new serious one is told to you the day it becomes known.'}
              </EmptySheet>
            ))}
        </div>
        <AddRepository watches={watches} limit={data?.limit ?? 0} />
      </div>
    </PageLayout>
  );
}
