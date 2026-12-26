-- Whether an incident is open or fixed, and what Auto-Medic found out about it. Safe to run more than once.
alter table public.incidents
  add column if not exists status text not null default 'ACTIVE',
  add column if not exists metadata jsonb not null default '{}'::jsonb;
