import type { ReactNode } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Panel, Status } from '@/components/drawing';
import { useAlertChannels } from '@/features/alerts/hooks';
import type { WatchStatus } from './types';

const Row = ({ name, state, children, action }: { name: string; state: ReactNode; children: ReactNode; action?: ReactNode }) => (
  <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b px-4 py-3 last:border-b-0">
    <div className="min-w-0 flex-1 basis-64">
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-semibold">{name}</span>
        {state}
      </span>
      <div className="mt-1 break-words text-[13px] leading-snug text-muted-foreground">{children}</div>
    </div>
    {action}
  </li>
);

const On = () => <Status tone="approved">Watching</Status>;
const speed = (instant: boolean, every: string) => (instant ? 'Failures are reported at once.' : `Checked every ${every}.`);

const names = (list: string[], max = 4) => (list.length > max ? `${list.slice(0, max).join(', ')} and ${list.length - max} more` : list.join(', '));

function Github({ github }: { github: WatchStatus['github'] }) {
  if (!github.connected) {
    return (
      <Row name="GitHub" state={<Status tone="neutral">Not connected</Status>} action={<Button size="sm" asChild><Link to="/github">Connect GitHub</Link></Button>}>
        Connect it, and every failed pipeline and deployment of your repositories shows up here.
      </Row>
    );
  }
  const { watch, accounts, installed, installUrl, instant, login } = github;
  const refused = [...new Set(watch?.refused.map((r) => r.part))];
  return (
    <>
      <Row name={login ? `GitHub · ${login}` : 'GitHub'} state={watch?.error ? <Status tone="redline">Not working</Status> : <On />}>
        {watch?.error ??
          (watch
            ? `${watch.repos.length ? names(watch.repos) : 'No repository had a push in the last 14 days'}. ${speed(instant, '30 seconds')}${
                watch.checkedAt ? ` Last check ${formatDistanceToNow(new Date(watch.checkedAt), { addSuffix: true, includeSeconds: true })}.` : ''
              }`
            : 'The first check starts in a moment.')}
      </Row>
      {!installed && installUrl && (
        <Row
          name="Private repositories"
          state={<Status tone="hold">Not visible</Status>}
          action={<Button size="sm" variant="outline" asChild><a href={installUrl} target="_blank" rel="noreferrer">Choose repositories</a></Button>}
        >
          The ServX app is not installed on your GitHub account, so only public repositories are watched.
        </Row>
      )}
      {accounts.map((a) => (
        <Row
          key={a.name}
          name={`Permissions · ${a.name}`}
          state={a.missing.length ? <Status tone="hold">{a.missing.length} missing</Status> : <Status tone="approved">Complete</Status>}
          action={a.missing.length > 0 && a.url ? <Button size="sm" variant="outline" asChild><a href={a.url} target="_blank" rel="noreferrer">Open on GitHub</a></Button> : undefined}
        >
          {a.missing.length ? `Needed: ${a.missing.map((m) => `${m.name} (to ${m.why})`).join(', ')}.` : a.allRepositories ? 'All repositories of this account.' : 'The repositories chosen on GitHub.'}
        </Row>
      ))}
      {refused.length > 0 && (
        <Row name="Kept back by GitHub" state={<Status tone="hold">Partly</Status>}>
          {refused.map((part) => `${part[0].toUpperCase()}${part.slice(1)} of ${names(watch!.refused.filter((r) => r.part === part).map((r) => r.repo), 3)}`).join('; ')}. {watch!.refused[0].reason}
        </Row>
      )}
    </>
  );
}

function Alerts() {
  const { data: channels } = useAlertChannels();
  if (!channels) return null;
  const on = channels.filter((c) => c.enabled);
  const stuck = channels.find((c) => c.error);
  return (
    <Row
      name="Alerts"
      state={stuck ? <Status tone="hold">Not arriving</Status> : on.length ? <Status tone="approved">On</Status> : <Status tone="neutral">Off</Status>}
      action={<Button size="sm" variant="outline" asChild><Link to="/settings?tab=alerts">{channels.length ? 'Change' : 'Set up'}</Link></Button>}
    >
      {stuck ? `${stuck.name}: ${stuck.error}` : on.length ? `You are told in ${names(on.map((c) => c.name))}.` : 'Be told in Slack, Discord or Telegram, also when no page is open.'}
    </Row>
  );
}

export function WatchPanel({ status }: { status: WatchStatus }) {
  return (
    <Panel title="What is watched" bodyClassName="p-0">
      <ul>
        <Github github={status.github} />
        {status.hosting.map((h) => (
          <Row key={h.id} name={`${h.provider} · ${h.name}`} state={<On />}>
            {speed(h.instant, 'minute')} Build logs are read from this account.
          </Row>
        ))}
        {status.hosting.length === 0 && (
          <Row name="Vercel, Render and others" state={<Status tone="neutral">Not connected</Status>} action={<Button size="sm" variant="outline" asChild><Link to="/hosting/vercel">Connect</Link></Button>}>
            Connect the account that runs your site, and Auto-Medic also reads its build logs.
          </Row>
        )}
        <Alerts />
      </ul>
    </Panel>
  );
}
