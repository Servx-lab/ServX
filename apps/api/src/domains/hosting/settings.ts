import { HOSTING_PROVIDERS } from '@servx/config';
import { ValidationError } from '@servx/errors';
import type {
  HostingEnvVariable, HostingService, HostingVariables, SettingNote, SettingRow, SettingsComparison, SettingsPlace, SettingsPlaceInfo, SettingsSide,
} from '@servx/types';

import { getHostingEnvironmentVariables, getHostingProviderStatus } from '../connections/service';
import { PROVIDERS } from './providers';

type ProviderKey = keyof typeof HOSTING_PROVIDERS;

/** On Vercel one project has several environments. Elsewhere every environment has services of its own. */
const VERCEL_ENVIRONMENTS = [
  { id: 'production', name: 'Production' },
  { id: 'preview', name: 'Preview' },
  { id: 'development', name: 'Development' },
];

const environmentsOf = (provider: string, service: HostingService): { id: string; name?: string }[] =>
  provider === 'vercel' ? [...VERCEL_ENVIRONMENTS, ...(service.environments ?? [])] : [{ id: '' }];

/** Every place whose variables the user can compare: those of their own accounts, not of shared ones. */
export async function listPlaces(uid: string): Promise<{ places: SettingsPlaceInfo[]; unread: string[] }> {
  const keys = (Object.keys(HOSTING_PROVIDERS) as ProviderKey[]).filter((key) => PROVIDERS[key].variables);
  const answers = await Promise.all(keys.map(async (provider) => ({ provider, status: await getHostingProviderStatus(uid, provider) })));
  const places: SettingsPlaceInfo[] = [];
  const unread: string[] = [];
  for (const { provider, status } of answers) {
    if (!status.connected) continue;
    for (const account of status.accounts) {
      const name = `${HOSTING_PROVIDERS[provider].label} · ${account.alias}`;
      if (account.error) unread.push(name);
      for (const service of account.services) {
        for (const environment of environmentsOf(provider, service)) {
          places.push({
            provider,
            connectionId: account.connectionId,
            serviceId: service.id,
            environment: environment.id,
            name: service.name,
            // Railway writes "project · environment" there
            environmentName: environment.name ?? (provider === 'railway' ? service.type : undefined),
            account: name,
            consoleUrl: service.consoleUrl,
          });
        }
      }
    }
  }
  return { places, unread };
}

/** What a service gets in one environment. The first of a name counts, and one for a single branch is not for the whole environment. */
function effective(variables: HostingEnvVariable[], environment: string) {
  const set = new Map<string, HostingEnvVariable>();
  const branches = new Map<string, string>();
  for (const variable of variables) {
    if (variable.targets && !variable.targets.includes(environment)) continue;
    if (variable.branch) branches.set(variable.key, variable.branch);
    else if (!set.has(variable.key)) set.set(variable.key, variable);
  }
  return { set, branches };
}

const LOCAL_ADDRESS = /:\/\/(?:[^/@\s]*@)?(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/?#]|$)/i;
const unquoted = (value: string) => value.replace(/^(["'])([\s\S]*)\1$/, '$2');

/** Why two values are not the same, when it is likely a slip and not meant. */
function slip(left: string, right: string): SettingNote[] {
  if (!left.trim() || !right.trim()) return [{ kind: 'empty', side: left.trim() ? 'right' : 'left' }];
  if (left.trim() === right.trim()) return [{ kind: 'spaces', side: left !== left.trim() ? 'left' : 'right' }];
  if (unquoted(left) === unquoted(right)) return [{ kind: 'quotes', side: left !== unquoted(left) ? 'left' : 'right' }];
  if (left.replace(/\/$/, '') === right.replace(/\/$/, '')) return [{ kind: 'slash', side: left.endsWith('/') ? 'left' : 'right' }];
  return [];
}

export interface Settings {
  variables: HostingEnvVariable[];
  environment: string;
}

const ORDER: SettingRow['state'][] = ['missing', 'different', 'hidden', 'same'];

/** Which names are missing on a side, and which have another value there. No value is in the answer. */
export function compareSettings(left: Settings, right: Settings): Omit<SettingsComparison, 'notices'> {
  const sides = { left: effective(left.variables, left.environment), right: effective(right.variables, right.environment) };
  const names = [...new Set([...sides.left.set.keys(), ...sides.right.set.keys()])].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  let leftOut = 0;

  const readable = (v?: HostingEnvVariable): v is HostingEnvVariable => !!v && !v.hidden;
  /** A name that only the other side has, with the same value: it was probably renamed. Short values are alike by chance. */
  const renamed = (variable: HostingEnvVariable, side: SettingsSide): SettingNote[] => {
    if (!readable(variable) || variable.value.length < 8) return [];
    const other = side === 'left' ? sides.right : sides.left;
    const twin = [...sides[side].set.values()].find((v) => !v.auto && readable(v) && !other.set.has(v.key) && v.value === variable.value);
    return twin ? [{ kind: 'renamed', side, name: twin.key }] : [];
  };
  const localhost = (side: SettingsSide, environment: string): ((v?: HostingEnvVariable) => SettingNote[]) => (v) =>
    environment !== 'development' && readable(v) && LOCAL_ADDRESS.test(v.value) ? [{ kind: 'localhost', side }] : [];
  const localLeft = localhost('left', left.environment);
  const localRight = localhost('right', right.environment);

  const rows = names.flatMap((key): SettingRow[] => {
    const a = sides.left.set.get(key);
    const b = sides.right.set.get(key);
    if ((!a || a.auto) && (!b || b.auto)) {
      leftOut++;
      return [];
    }
    const local = [...localLeft(a), ...localRight(b)];
    if (!a || !b) {
      const missingIn: SettingsSide = a ? 'right' : 'left';
      const branch = sides[missingIn].branches.get(key);
      const notes: SettingNote[] = branch ? [{ kind: 'branch', side: missingIn, name: branch }] : renamed((a ?? b)!, missingIn);
      return [{ key, state: 'missing', missingIn, notes: [...notes, ...local] }];
    }
    if (a.id && a.id === b.id) return [{ key, state: 'same', notes: local }];
    if (!readable(a) || !readable(b)) {
      const side: SettingsSide | undefined = readable(a) ? 'right' : readable(b) ? 'left' : undefined;
      // The readable one can still be empty, which no real secret is
      const empty: SettingNote[] = side && !(side === 'left' ? b : a).value.trim() ? [{ kind: 'empty', side: side === 'left' ? 'right' : 'left' }] : [];
      return [{ key, state: empty.length ? 'different' : 'hidden', notes: [...(empty.length ? empty : [{ kind: 'hidden' as const, side }]), ...local] }];
    }
    return a.value === b.value ? [{ key, state: 'same', notes: local }] : [{ key, state: 'different', notes: [...slip(a.value, b.value), ...local] }];
  });
  return { rows: rows.sort((x, y) => ORDER.indexOf(x.state) - ORDER.indexOf(y.state)), leftOut };
}

const serviceOf = (place: SettingsPlace) => [place.provider, place.connectionId, place.serviceId].join(' ');

/** Reads the variables of both places with the user's own keys, and compares them here: values never leave the server. */
export async function comparePlaces(uid: string, left: SettingsPlace, right: SettingsPlace): Promise<SettingsComparison> {
  for (const place of [left, right]) {
    if (place.provider === 'vercel' && !place.environment) throw new ValidationError('Choose an environment of this Vercel project.');
  }
  if (serviceOf(left) === serviceOf(right) && left.environment === right.environment) throw new ValidationError('Choose two different places.');

  const read = (place: SettingsPlace): Promise<HostingVariables> => getHostingEnvironmentVariables(uid, place.provider, place.serviceId, place.connectionId);
  const first = read(left);
  // Two environments of one service come from the same answer
  const [a, b] = await Promise.all([first, serviceOf(left) === serviceOf(right) ? first : read(right)]);
  return {
    ...compareSettings({ variables: a.variables, environment: left.environment }, { variables: b.variables, environment: right.environment }),
    notices: [...(a.notice ? [{ side: 'left' as const, text: a.notice }] : []), ...(b.notice && b !== a ? [{ side: 'right' as const, text: b.notice }] : [])],
  };
}

/** Enough to find the other half of a pair, without asking for every service of a large account. */
const LOOK_AT = 8;

/**
 * A deployment stopped because this variable was not set. Where is it set?
 * `here`: in the place that failed, so adding it is no advice. null: not known.
 */
export async function whereItIsSet(uid: string, place: Omit<SettingsPlace, 'environment'>, production: boolean, branch: string | null | undefined, name: string): Promise<{ here: boolean; text: string } | null> {
  const { provider, connectionId, serviceId } = place;
  if (!PROVIDERS[provider]?.variables) return null;
  const read = async (id: string) => (await getHostingEnvironmentVariables(uid, provider, id, connectionId, true)).variables.filter((v) => v.key === name);

  const here = await read(serviceId);
  const environment = provider !== 'vercel' ? '' : production ? 'production' : 'preview';
  const inPlace = here.filter((v) => (!v.targets || v.targets.includes(environment)) && (!v.branch || v.branch === branch));
  if (inPlace.length) {
    const empty = !inPlace[0].hidden && !inPlace[0].value.trim();
    return {
      here: true,
      text: empty ? `${name} is there, but it is empty. Give it a value, then deploy again.` : `${name} is set there now. If you added it after this deployment, deploy again.`,
    };
  }
  const elsewhere = [...new Set(here.flatMap((v) => (v.targets?.includes(environment) ? [`the branch ${v.branch}`] : v.target ?? [])))];
  if (elsewhere.length) return { here: false, text: `${name} is set for ${elsewhere.join(', ')}, but not for ${environment}.` };

  const status = await getHostingProviderStatus(uid, provider as ProviderKey, false, connectionId);
  const services = status.connected ? status.accounts.flatMap((account) => account.services) : [];
  const own = services.find((service) => service.id === serviceId);
  // Railway keeps the same service of another environment under the same name; others have "shop" and "shop-staging"
  const alike = (service: HostingService) => (own && (service.name === own.name ? 2 : service.name.startsWith(own.name) || own.name.startsWith(service.name) ? 1 : 0)) || 0;
  const others = services.filter((service) => service.id !== serviceId).sort((a, b) => alike(b) - alike(a)).slice(0, LOOK_AT);
  const found = await Promise.all(others.map((service) => read(service.id).then((rows) => rows.length > 0).catch(() => false)));
  const has = others.filter((_, i) => found[i]).map((service) => (provider === 'railway' ? `${service.name} (${service.type})` : service.name));
  return has.length ? { here: false, text: `${name} is set in ${has.slice(0, 3).join(', ')}, but not here.` } : null;
}
