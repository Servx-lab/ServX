/**
 * What visitors of a website can reach. At Supabase the browser talks to the database itself, as "anon" (everyone)
 * or "authenticated" (everyone who signed up), and only the policies of a table keep them out.
 * Follows Splinter by Supabase (PostgreSQL License).
 */

import { count, type Item } from './check';
import { MINE, NAMED, type PgCheck, type PgContext } from './postgresContext';

const WHO: Record<string, string> = { anon: 'everyone', authenticated: 'everyone who is signed in' };
const RIGHTS: [string, string][] = [['SELECT', 'read'], ['INSERT', 'add'], ['UPDATE', 'change'], ['DELETE', 'delete']];
const KEEP_OUT = 'If your website reads it with the public key, that stops working until a policy allows it. What only your server uses goes on as before.';

const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
/** Who may do what, in words. */
const allowed = (right: { anon: string[]; authenticated: string[] }) => {
  const words = (rights: string[]) => list(RIGHTS.filter(([name]) => rights.includes(name)).map(([, word]) => word));
  if (right.anon.length) return `${WHO.anon} with the address of your project can ${words(right.anon)}`;
  return `${WHO.authenticated} can ${words(right.authenticated)}`;
};
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

const rightsOf = (role: string, table: string) =>
  `to_json(ARRAY(SELECT p FROM unnest('{SELECT,INSERT,UPDATE,DELETE}'::text[]) p WHERE has_schema_privilege('${role}', ${table}.relnamespace, 'USAGE') AND has_table_privilege('${role}', ${table}.oid, p)))`;

/** The schemas the browser can reach. Supabase opens "public"; more are named in a setting. $2 in the questions below. */
async function reachable(db: PgContext): Promise<string[]> {
  const [found] = await db.rows<{ schemas: string }>(
    `SELECT split_part(s, '=', 2) AS schemas FROM pg_db_role_setting r JOIN pg_roles u ON u.oid = r.setrole, unnest(r.setconfig) s
     WHERE u.rolname = 'authenticator' AND s LIKE 'pgrst.db\\_schemas=%' LIMIT 1`
  );
  return (found?.schemas ?? 'public').split(',').map((name) => name.trim().replace(/^"|"$/g, '')).filter(Boolean);
}

const openTables: PgCheck = {
  id: 'open-table',
  area: 'access',
  title: 'Tables that anyone can open',
  fine: 'Every table the browser can reach is protected',
  why: 'The browser talks to this database directly, and the public key is in the code of your website. Without row level security, that key is enough.',
  async run(db) {
    if (!db.supabase) return null;
    const found = await db.rows(
      `SELECT ${NAMED('t', 'n')}, ${rightsOf('anon', 't')} AS anon, ${rightsOf('authenticated', 't')} AS authenticated,
              (SELECT count(*) FROM pg_policy p WHERE p.polrelid = t.oid)::int AS policies
       FROM pg_class t JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE t.relkind IN ('r', 'p') AND NOT t.relrowsecurity AND n.nspname = ANY ($2) AND ${MINE('t', 'n')} ORDER BY 1`,
      [db.hidden, await reachable(db)]
    );
    return found.filter((t) => t.anon.length || t.authenticated.length).map((t): Item => ({
      target: t.name,
      detail: `${capital(allowed(t))}.${t.policies ? ` It has ${count(t.policies, 'policy', 'policies')}, without effect while row level security is off.` : ''}`,
      level: 'serious',
      fix: `ALTER TABLE ${t.sql} ENABLE ROW LEVEL SECURITY;`,
      caution: t.policies ? 'From then on the policies decide. Look at them first.' : KEEP_OUT,
    }));
  },
};

const openViews: PgCheck = {
  id: 'open-view',
  area: 'access',
  title: 'Views that go around the protection',
  fine: 'No view goes around the protection of a table',
  why: 'A view reads with the rights of the one who made it. The policies of the tables behind it do not count, so it shows rows that the table itself would hide.',
  async run(db) {
    if (!db.supabase) return null;
    const found = await db.rows(
      `SELECT ${NAMED('t', 'n')}, t.relkind::text AS kind, ${rightsOf('anon', 't')} AS anon, ${rightsOf('authenticated', 't')} AS authenticated,
              EXISTS (SELECT FROM pg_rewrite r JOIN pg_depend d ON d.classid = 'pg_rewrite'::regclass AND d.objid = r.oid AND d.refclassid = 'pg_class'::regclass
                      WHERE r.ev_class = t.oid AND d.refobjid = to_regclass('auth.users')) AS users
       FROM pg_class t JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE (t.relkind = 'm' OR (t.relkind = 'v' AND NOT EXISTS (SELECT FROM unnest(t.reloptions) o WHERE lower(o) ~ '^security_invoker=(true|on|yes|1)$')))
         AND n.nspname = ANY ($2) AND ${MINE('t', 'n')} ORDER BY 1`,
      [db.hidden, await reachable(db)]
    );
    return found.filter((t) => t.anon.includes('SELECT') || t.authenticated.includes('SELECT')).map((t): Item => {
      const everyone = t.anon.includes('SELECT') ? WHO.anon : WHO.authenticated;
      const revoke = `REVOKE ALL ON ${t.sql} FROM anon, authenticated;`;
      const invoker = t.kind === 'v' && db.version >= 150_000 && !t.users;
      return {
        target: t.name,
        detail: `${capital(everyone)} can read all it shows.${t.users ? ' It contains the accounts of your users (auth.users).' : ''}${t.kind === 'm' ? ' A materialized view cannot have policies.' : ''}`,
        level: t.users || t.kind === 'v' ? 'serious' : 'warning',
        fix: invoker ? `ALTER VIEW ${t.sql} SET (security_invoker = on);` : revoke,
        caution: invoker ? 'From then on it shows each visitor only what the policies of its tables allow.' : 'Your website can then no longer read it with the public key; your server still can.',
      };
    });
  },
};

const ALWAYS = `'^\\(*(true|1=1)\\)*$'`;

const openPolicies: PgCheck = {
  id: 'open-policy',
  area: 'access',
  title: 'Policies that let everyone write',
  fine: 'No policy lets everyone write',
  why: 'Row level security is on, but the rule for writing is "always". Reading for everyone is often meant; changing or deleting the rows of others hardly ever is.',
  async run(db) {
    if (!db.supabase) return null;
    const found = await db.rows(
      `SELECT * FROM (
         SELECT ${NAMED('t', 'n')}, p.polname::text AS policy, format('%I', p.polname) AS policy_sql, p.polcmd::text AS command,
                p.polroles = '{0}' OR EXISTS (SELECT FROM pg_roles r WHERE r.oid = ANY (p.polroles) AND r.rolname = 'anon') AS anon,
                p.polroles = '{0}' OR EXISTS (SELECT FROM pg_roles r WHERE r.oid = ANY (p.polroles) AND r.rolname IN ('anon', 'authenticated')) AS visitors,
                regexp_replace(lower(pg_get_expr(p.polqual, p.polrelid)), '\\s', '', 'g') AS allows, regexp_replace(lower(pg_get_expr(p.polwithcheck, p.polrelid)), '\\s', '', 'g') AS checked
         FROM pg_policy p JOIN pg_class t ON t.oid = p.polrelid JOIN pg_namespace n ON n.oid = t.relnamespace
         WHERE p.polpermissive AND t.relrowsecurity AND n.nspname = ANY ($2) AND ${MINE('t', 'n')}
       ) found
       WHERE visitors AND ((command IN ('w', 'd', '*') AND coalesce(allows, 'true') ~ ${ALWAYS}) OR (command = 'a' AND coalesce(checked, 'true') ~ ${ALWAYS}))
       ORDER BY 1, 3`,
      [db.hidden, await reachable(db)]
    );
    const can: Record<string, string> = { a: 'add rows', w: 'change every row', d: 'delete every row', '*': 'read, change and delete every row' };
    return found.map((p): Item => ({
      target: p.name,
      detail: `The policy "${p.policy}" lets ${p.anon ? WHO.anon : WHO.authenticated} ${can[p.command]}.`,
      level: p.command === 'a' ? 'tip' : p.anon ? 'serious' : 'warning',
      fix: `DROP POLICY ${p.policy_sql} ON ${p.sql};`,
      caution: p.command === 'a'
        ? 'Right for a contact form, wrong for most other tables. Better than dropping it: replace the condition with one that compares the row with (select auth.uid()).'
        : 'Your website then can no longer write there. Better: replace the condition with one that compares the row with (select auth.uid()).',
    }));
  },
};

const changeableClaims: PgCheck = {
  id: 'forged-claim',
  area: 'access',
  title: 'Policies that trust what users write about themselves',
  fine: 'No policy trusts what users write about themselves',
  why: 'Each user can change their own "user_metadata". A policy that looks for a role there lets anyone become an administrator.',
  async run(db) {
    if (!db.supabase) return null;
    const found = await db.rows(
      `SELECT ${NAMED('t', 'n')}, p.polname::text AS policy FROM pg_policy p JOIN pg_class t ON t.oid = p.polrelid JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE concat(pg_get_expr(p.polqual, p.polrelid), ' ', pg_get_expr(p.polwithcheck, p.polrelid)) ~ '(jwt|request\\.jwt).*user_metadata' AND ${MINE('t', 'n')} ORDER BY 1, 3`,
      [db.hidden]
    );
    return found.map((p): Item => ({ target: p.name, detail: `The policy "${p.policy}" reads user_metadata. Use app_metadata, which only your server can change, or a table of your own.`, level: 'serious' }));
  },
};

const openFunctions: PgCheck = {
  id: 'open-function',
  area: 'access',
  title: 'Functions with full rights that anyone can call',
  fine: 'No function with full rights can be called by visitors',
  why: 'A "security definer" function works with the rights of its owner and goes around every policy. The browser can call it at /rest/v1/rpc/.',
  async run(db) {
    if (!db.supabase) return null;
    const found = await db.rows(
      `SELECT CASE n.nspname WHEN 'public' THEN p.proname::text ELSE n.nspname || '.' || p.proname END AS name,
              format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) AS sql, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE p.prosecdef AND p.prokind = 'f' AND p.prorettype NOT IN ('trigger'::regtype, 'event_trigger'::regtype) AND n.nspname = ANY ($1)
         AND has_schema_privilege('authenticated', n.oid, 'USAGE') AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
         AND NOT EXISTS (SELECT FROM pg_depend x WHERE x.classid = 'pg_proc'::regclass AND x.objid = p.oid AND x.deptype = 'e')
       ORDER BY 1`,
      [await reachable(db)]
    );
    return found.map((f): Item => ({
      target: f.name,
      detail: `${capital(f.anon ? WHO.anon : WHO.authenticated)} can call it.`,
      level: 'warning',
      fix: `REVOKE EXECUTE ON FUNCTION ${f.sql} FROM PUBLIC, anon, authenticated;\nGRANT EXECUTE ON FUNCTION ${f.sql} TO service_role;`,
      caution: 'If your website or a policy calls it on purpose, leave it, but make sure it checks auth.uid() itself.',
    }));
  },
};

// ─── Policies that are slow ──────────────────────────────────────────────────

const PER_ROW = /(\bselect\s+)?\b(auth\.(?:uid|jwt|role|email)\(\)|current_setting\([^()]*\))/gi;
/** Asks who is visiting once for the whole query, instead of for each row. */
export const askOnce = (expression: string): string =>
  expression.replace(PER_ROW, (all, inside: string | undefined, call: string) => (inside ? all : `(select ${call})`));

const slowPolicies: PgCheck = {
  id: 'slow-policy',
  area: 'speed',
  title: 'Policies that ask the same for every row',
  fine: 'Policies ask who is visiting only once',
  why: 'auth.uid() is the same for the whole query, but written like this it is worked out again for each row. With "select" around it, once is enough. On a large table that is many times faster.',
  async run(db) {
    if (!db.supabase) return null;
    const found = await db.rows(
      `SELECT ${NAMED('t', 'n')}, p.polname::text AS policy, format('%I', p.polname) AS policy_sql, pg_get_expr(p.polqual, p.polrelid) AS allows, pg_get_expr(p.polwithcheck, p.polrelid) AS checked,
              greatest(t.reltuples, 0)::float8 AS rows
       FROM pg_policy p JOIN pg_class t ON t.oid = p.polrelid JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE t.relrowsecurity AND ${MINE('t', 'n')} ORDER BY t.reltuples DESC, 1, 3`,
      [db.hidden]
    );
    return found.flatMap((p): Item[] => {
      const using = p.allows && askOnce(p.allows);
      const checked = p.checked && askOnce(p.checked);
      if (using === p.allows && checked === p.checked) return [];
      const parts = [using && `USING (${using})`, checked && `WITH CHECK (${checked})`].filter(Boolean);
      return [{
        target: p.name,
        detail: `The policy "${p.policy}". The table has ${count(p.rows, 'row')}.`,
        level: p.rows >= 100_000 ? 'warning' : 'tip',
        fix: `ALTER POLICY ${p.policy_sql} ON ${p.sql}\n  ${parts.join('\n  ')};`,
      }];
    });
  },
};

export const ACCESS_CHECKS: PgCheck[] = [openTables, openViews, openPolicies, changeableClaims, openFunctions, slowPolicies];
