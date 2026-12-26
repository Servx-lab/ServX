import axios from 'axios';
import https from 'https';
import { isIP } from 'net';

import { ValidationError } from '@servx/errors';
import { isPublicAddress, publicLookup } from '../../utils/publicNetwork';
import { forDiscord, forSlack, forTelegram, forWebhook, type Message } from './message';

export const KINDS = { slack: 'Slack', discord: 'Discord', telegram: 'Telegram', webhook: 'The address' } as const;
export type Kind = keyof typeof KINDS;

/** What reaches the channel. Whoever has it can write there, so it is stored encrypted and never sent back. */
export type Config = { url: string } | { token: string; chat: string };

/** Why a message did not arrive. The text is shown to the user, so it never contains the address. */
export class SendError extends Error {
  constructor(message: string, public problem: { gone?: boolean; useless?: boolean; retryAfter?: number } = {}) {
    super(message);
  }
}

const agent = new https.Agent({ lookup: publicLookup } as https.AgentOptions);

async function call(kind: Kind, url: string, body: object): Promise<{ status: number; data: any; retryAfter?: number }> {
  try {
    const { status, data, headers } = await axios.post(url, body, {
      httpsAgent: agent,
      proxy: false,
      // The target of a redirect was never checked
      maxRedirects: 0,
      timeout: 10_000,
      signal: AbortSignal.timeout(15_000),
      maxContentLength: 512 * 1024,
      headers: { 'User-Agent': 'ServX-Alerts/1.0' },
      validateStatus: () => true,
    });
    return { status, data, retryAfter: Number(headers?.['retry-after']) || undefined };
  } catch (err: any) {
    // Not err.message: it can name the address
    const reason =
      err?.code === 'ENOTPUBLIC' ? 'is not on the public internet'
      : err?.code === 'ENOTFOUND' ? 'does not exist'
      : /CERT|SSL|TLS|ALTNAME/i.test(err?.code ?? '') ? 'has no valid certificate'
      : 'did not answer';
    throw new SendError(`${KINDS[kind]} ${reason}.`);
  }
}

function check(kind: Kind, { status, data, retryAfter }: Awaited<ReturnType<typeof call>>): void {
  if (status >= 200 && status < 300) return;
  const name = KINDS[kind];
  if (status === 429) {
    const wait = Number(data?.parameters?.retry_after ?? data?.retry_after ?? retryAfter) || 60;
    throw new SendError(`${name} asks to wait before the next message.`, { retryAfter: wait });
  }
  if (kind === 'webhook') {
    // 410 is the agreed way to say "stop sending"
    if (status === 410) throw new SendError('The address does not want messages any more (410).', { gone: true });
    throw new SendError(`The address answered with ${status}.`);
  }
  if (kind === 'telegram') {
    if (status === 401 || status === 404) throw new SendError('Telegram does not know this bot key any more. Connect the bot again.', { gone: true });
    if (status === 403) throw new SendError('The bot was removed from the chat or blocked. Add it again, then switch the alerts on.', { gone: true });
    if (status === 400 && /chat not found|upgraded/i.test(data?.description ?? '')) {
      throw new SendError('Telegram does not find this chat any more. Connect it again.', { gone: true });
    }
  } else if ([401, 403, 404, 410].includes(status)) {
    throw new SendError(`${name} does not accept messages at this address any more. Make a new one and connect it.`, { gone: true });
  }
  if (status >= 500) throw new SendError(`${name} has a problem of its own (${status}).`);
  throw new SendError(`${name} refused the message (${status}).`, { useless: true });
}

const telegram = (token: string, method: string) => `https://api.telegram.org/bot${token}/${method}`;

export async function send(kind: Kind, config: Config, message: Message): Promise<void> {
  if ('token' in config) return check(kind, await call(kind, telegram(config.token, 'sendMessage'), forTelegram(message, config.chat)));
  const body = kind === 'slack' ? forSlack(message) : kind === 'discord' ? forDiscord(message) : forWebhook(message);
  check(kind, await call(kind, config.url, body));
}

// ─── What the user enters ────────────────────────────────────────────────────

export interface Target {
  config: Config;
  /** Shown on the page, enough to tell two channels apart. */
  hint: string;
  name: string;
}

function webAddress(input: unknown): URL {
  try {
    const url = new URL(String(input ?? '').trim());
    if (url.protocol === 'https:') return url;
  } catch {
    // Same answer below
  }
  throw new ValidationError('Enter the complete address, beginning with https://.');
}

const SLACK = /^\/services\/T\w+\/B\w+\/\w+$/;
const DISCORD = /^\/api(\/v\d+)?\/webhooks\/\d+\/[\w-]+$/;

async function telegramTarget(token: string, chat: string): Promise<Target> {
  if (!/^\d+:[\w-]{30,}$/.test(token)) throw new ValidationError('This is not a Telegram bot key. BotFather sends it when a bot is made; it looks like 123456:ABC…');
  const ask = async (method: string, body: object = {}) => {
    const answer = await call('telegram', telegram(token, method), body);
    if (answer.status === 401 || answer.status === 404) throw new ValidationError('Telegram does not know this bot key.');
    return answer;
  };
  const bot = await ask('getMe');
  check('telegram', bot);
  const username = `@${bot.data.result.username}`;
  if (chat) {
    if (!/^(-?\d+|@\w{4,})$/.test(chat)) throw new ValidationError('A chat is a number such as -1001234567890, or the @name of a public channel.');
    const found = await ask('getChat', { chat_id: chat });
    if (found.status !== 200) throw new ValidationError(`${username} is not in this chat. Add the bot there first.`);
    return { config: { token, chat }, hint: username, name: nameOfChat(found.data.result) };
  }
  const updates = await ask('getUpdates', { timeout: 0 });
  // 409: another program reads the messages of this bot
  const chats = updates.status === 200 ? updates.data.result.map((u: any) => (u.message ?? u.channel_post ?? u.my_chat_member)?.chat).filter(Boolean) : [];
  const last = chats.at(-1);
  if (!last) {
    throw new ValidationError(
      updates.status === 409
        ? `Another program uses ${username}. Enter the number of the chat.`
        : `Write any message to ${username} in Telegram (or add it to your group), then press Connect again.`
    );
  }
  return { config: { token, chat: String(last.id) }, hint: username, name: nameOfChat(last) };
}

const nameOfChat = (chat: any): string => chat.title ?? ([chat.first_name, chat.last_name].filter(Boolean).join(' ') || chat.username || 'Telegram');

/** Checks what the user entered, before anything is sent there. */
export async function readTarget(kind: Kind, input: Record<string, unknown>): Promise<Target> {
  if (kind === 'telegram') return telegramTarget(String(input.token ?? '').trim(), String(input.chat ?? '').trim());
  const url = webAddress(input.url);
  if (kind === 'slack') {
    if (!/^hooks\.slack(-gov)?\.com$/.test(url.hostname) || url.port || !SLACK.test(url.pathname)) {
      throw new ValidationError('This is not a Slack webhook address. It looks like https://hooks.slack.com/services/T…/B…/…');
    }
    return { config: { url: url.origin + url.pathname }, hint: `…${url.pathname.slice(-4)}`, name: 'Slack' };
  }
  if (kind === 'discord') {
    if (!/^((ptb|canary)\.)?discord(app)?\.com$/.test(url.hostname) || url.port || !DISCORD.test(url.pathname)) {
      throw new ValidationError('This is not a Discord webhook address. It looks like https://discord.com/api/webhooks/…/…');
    }
    const thread = url.searchParams.get('thread_id');
    return { config: { url: url.origin + url.pathname + (thread && /^\d+$/.test(thread) ? `?thread_id=${thread}` : '') }, hint: `…${url.pathname.slice(-4)}`, name: 'Discord' };
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isPublicAddress(host)) throw new ValidationError('This address is not on the public internet.');
  if (url.username || url.password) throw new ValidationError('An address with a user name and password cannot be used.');
  return { config: { url: url.href }, hint: url.host, name: url.hostname };
}
