import { ACCESS_CHECKS, askOnce } from '../src/domains/databases/checkup/postgresAccess';
import type { PgContext } from '../src/domains/databases/checkup/postgresContext';

const run = (id: string, answers: any[][], more: Partial<PgContext> = {}) => {
  const params: unknown[][] = [];
  const db = { supabase: true, version: 150000, hidden: [], rows: async (_: string, p: unknown[] = []) => { params.push(p); return answers.shift() ?? []; }, ...more } as unknown as PgContext;
  return ACCESS_CHECKS.find((c) => c.id === id)!.run(db).then((items) => ({ items, params }));
};
const table = { name: 'notes', sql: 'public.notes', policies: 0, anon: [] as string[], authenticated: [] as string[] };

it('only asks where a browser can reach the database', async () => {
  for (const check of ACCESS_CHECKS) expect((await run(check.id, [], { supabase: false })).items).toBeNull();
});

it('looks at the schemas the project has opened', async () => {
  const { params } = await run('open-table', [[{ schemas: 'public, "My Api"' }]]);
  expect(params[1][1]).toEqual(['public', 'My Api']);
  expect((await run('open-table', [])).params[1][1]).toEqual(['public']);
});

it('says who can do what with an open table', async () => {
  const { items } = await run('open-table', [[], [
    { ...table, anon: ['SELECT', 'INSERT', 'DELETE'], authenticated: ['SELECT'] }, { ...table, authenticated: ['SELECT'], policies: 2 }, table,
  ]]);
  expect(items!.map((i) => i.detail)).toEqual([
    'Everyone with the address of your project can read, add and delete.',
    'Everyone who is signed in can read. It has 2 policies, without effect while row level security is off.',
  ]);
  expect(items![0]).toMatchObject({ level: 'serious', fix: 'ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;' });
});

it('lets a view follow the policies where PostgreSQL can, and closes it otherwise', async () => {
  const view = { ...table, kind: 'v', anon: ['SELECT'], users: false };
  expect((await run('open-view', [[], [view]])).items![0].fix).toBe('ALTER VIEW public.notes SET (security_invoker = on);');
  expect((await run('open-view', [[], [view]], { version: 140000 })).items![0].fix).toMatch(/^REVOKE/);
  expect((await run('open-view', [[], [{ ...view, users: true }]])).items![0].fix).toMatch(/^REVOKE/);
});

it('asks who is visiting once instead of per row', () => {
  expect(askOnce('(auth.uid() = owner)')).toBe('((select auth.uid()) = owner)');
  expect(askOnce("((auth.jwt() ->> 'role'::text) = current_setting('app.role'::text))")).toBe("(((select auth.jwt()) ->> 'role'::text) = (select current_setting('app.role'::text)))");
  const already = '(( SELECT auth.uid() AS uid) = owner)';
  expect(askOnce(already)).toBe(already);
  expect(askOnce('(owner = my_auth.uid())')).toBe('(owner = my_auth.uid())');
});
