import { useState, type FormEvent } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { BellRing, ExternalLink, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { EmptySheet, Panel, Status } from '@/components/drawing';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import type { AlertChannel, Kind } from './api';
import { useAlertActions, useAlertChannels } from './hooks';

const KINDS: Record<Kind, { label: string; field: string; placeholder: string; steps: string[]; link?: { text: string; url: string } }> = {
  slack: {
    label: 'Slack',
    field: 'Webhook address',
    placeholder: 'https://hooks.slack.com/services/…',
    steps: ['Create an app in Slack and switch on "Incoming Webhooks".', 'Press "Add New Webhook", choose the channel, and copy the address.'],
    link: { text: 'Open Slack apps', url: 'https://api.slack.com/apps' },
  },
  discord: {
    label: 'Discord',
    field: 'Webhook address',
    placeholder: 'https://discord.com/api/webhooks/…',
    steps: ['In Discord, open the settings of the channel, then Integrations, then Webhooks.', 'Press "New Webhook" and "Copy Webhook URL".'],
  },
  telegram: {
    label: 'Telegram',
    field: 'Bot key',
    placeholder: '123456789:AA…',
    steps: ['Write /newbot to BotFather in Telegram. It sends you the key of your bot.', 'Write any message to your new bot, or add it to your group.'],
    link: { text: 'Open BotFather', url: 'https://t.me/BotFather' },
  },
  webhook: {
    label: 'Own address',
    field: 'Address',
    placeholder: 'https://example.com/hook',
    steps: ['ServX sends every alert to this address as JSON. Mattermost shows it as a message.', 'The address must begin with https:// and be reachable from the internet.'],
  },
};

const reasonOf = (err: any): string => err?.response?.data?.message ?? 'ServX could not be reached. Try again in a moment.';

function Channel({ channel }: { channel: AlertChannel }) {
  const { update, test, remove } = useAlertActions();
  const { label } = KINDS[channel.kind];
  const change = (part: Partial<AlertChannel>) =>
    update.mutate({ id: channel.id, ...part }, { onError: (err) => toast.error('Not changed', { description: reasonOf(err) }) });
  // What was just switched shows at once
  const shown = { ...channel, ...(update.isPending ? update.variables : undefined) };

  return (
    <li className="border-b px-4 py-4 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <span className="flex flex-wrap items-center gap-2">
            <span className="break-words text-sm font-semibold">{channel.name}</span>
            {!shown.enabled ? <Status tone="neutral">Off</Status> : channel.error ? <Status tone="hold">Not arriving</Status> : <Status tone="approved">On</Status>}
          </span>
          <p className="mt-1 break-words text-[13px] text-muted-foreground">
            {label} <span className="font-mono text-[11px]">{channel.hint}</span> ·{' '}
            {channel.lastSentAt ? `last alert ${formatDistanceToNow(new Date(channel.lastSentAt), { addSuffix: true })}` : 'no alert yet'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={test.isPending}
            onClick={() =>
              test.mutate(channel.id, {
                onSuccess: () => toast.success('Test message sent', { description: `Look at ${channel.name}.` }),
                onError: (err) => toast.error('The test message did not arrive', { description: reasonOf(err) }),
              })
            }
          >
            {test.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Send a test
          </Button>
          <Button
            size="sm"
            variant="outline"
            aria-label={`Remove ${channel.name}`}
            disabled={remove.isPending}
            className="px-2 text-redline hover:border-redline hover:bg-redline/10 hover:text-redline"
            onClick={() => {
              if (window.confirm(`Remove ${channel.name}? It gets no more alerts.`)) remove.mutate(channel.id, { onError: (err) => toast.error('Not removed', { description: reasonOf(err) }) });
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {channel.error && <p role="status" className="mt-2 text-[13px] text-redline">{channel.error}</p>}

      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-3">
        {(
          [
            ['enabled', 'Send alerts'],
            ['tellFixed', 'Also when it works again'],
            ['tellPreviews', 'Also previews and other branches'],
          ] as const
        ).map(([part, text]) => (
          <span key={part} className="flex items-center gap-2">
            <Switch id={`${part}-${channel.id}`} checked={shown[part]} disabled={update.isPending} onCheckedChange={(on) => change({ [part]: on })} />
            <Label htmlFor={`${part}-${channel.id}`} className="text-[13px] font-normal">{text}</Label>
          </span>
        ))}
      </div>
    </li>
  );
}

function AddChannel() {
  const { add } = useAlertActions();
  const [kind, setKind] = useState<Kind>('slack');
  const [secret, setSecret] = useState('');
  const [chat, setChat] = useState('');
  const [name, setName] = useState('');
  const { field, placeholder, steps, link } = KINDS[kind];

  const choose = (next: Kind) => {
    setKind(next);
    setSecret('');
    setChat('');
    add.reset();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate(
      { kind, name: name.trim() || undefined, ...(kind === 'telegram' ? { token: secret.trim(), chat: chat.trim() || undefined } : { url: secret.trim() }) },
      {
        onSuccess: (channel) => {
          toast.success(`${channel.name} is connected`, { description: 'A first message was sent there.' });
          setSecret('');
          setChat('');
          setName('');
        },
      }
    );
  };

  return (
    <Panel title="Connect a channel" description="A first message is sent there to check that it works." className="self-start">
      <form onSubmit={submit} className="space-y-4">
        <div role="radiogroup" aria-label="Where to send alerts" className="grid grid-cols-2 gap-2">
          {(Object.keys(KINDS) as Kind[]).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => choose(k)}
              className={cn(
                'h-9 rounded-sm border px-3 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                kind === k ? 'border-foreground bg-secondary font-medium' : 'text-muted-foreground hover:border-line-strong hover:text-foreground'
              )}
            >
              {KINDS[k].label}
            </button>
          ))}
        </div>

        <ol className="list-decimal space-y-1 pl-4 text-[13px] text-muted-foreground">
          {steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
        {link && (
          <a href={link.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs underline decoration-line-strong underline-offset-4 hover:decoration-foreground">
            {link.text} <ExternalLink className="h-3 w-3" />
          </a>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="alert-secret">{field}</Label>
          <Input id="alert-secret" type="password" autoComplete="off" required value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={placeholder} className="font-mono text-[12px]" />
        </div>
        {kind === 'telegram' && (
          <div className="space-y-1.5">
            <Label htmlFor="alert-chat">Chat (optional)</Label>
            <Input id="alert-chat" value={chat} onChange={(e) => setChat(e.target.value)} placeholder="The last chat that wrote to the bot" />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="alert-name">Name (optional)</Label>
          <Input id="alert-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="#alerts" />
        </div>

        {add.isError && <p role="alert" className="text-[13px] text-redline">{reasonOf(add.error)}</p>}
        <Button type="submit" className="w-full" disabled={add.isPending || !secret.trim()}>
          {add.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Connect
        </Button>
      </form>
    </Panel>
  );
}

/** Settings → Alerts: where the user is told that a deployment or pipeline failed. */
export function AlertSettings() {
  const { data: channels, isError } = useAlertChannels();
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Panel title="Alerts" description="Where ServX tells you that a deployment or pipeline failed, with the cause, also when no page is open." className="self-start" bodyClassName="p-0">
        {channels?.length ? (
          <ul>{channels.map((channel) => <Channel key={channel.id} channel={channel} />)}</ul>
        ) : (
          <div className="p-4">
            {!channels && !isError ? (
              <div className="grid place-items-center py-8" role="status" aria-label="Loading channels"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
            ) : (
              <EmptySheet icon={BellRing} title={isError ? 'Could not load your channels.' : 'No channel yet'}>
                {isError ? 'It is tried again by itself.' : 'Connect one, and you hear about a failure within a minute.'}
              </EmptySheet>
            )}
          </div>
        )}
      </Panel>
      <AddChannel />
    </div>
  );
}
