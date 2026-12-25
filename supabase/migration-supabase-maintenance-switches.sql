-- Global Operations: who flipped a maintenance switch and when, and which sites listen to it.
-- Safe to run again.
alter table public.servx_repositories
  add column if not exists maintenance_changed_at timestamptz,
  add column if not exists maintenance_changed_by text,
  -- { "https://shop.example.com": "2026-12-25T12:00:00.000Z" }
  add column if not exists seen_origins jsonb not null default '{}'::jsonb;

-- The hourly job removed set-ups that were not finished after one hour, while the PIN was already in someone's app.
create or replace function public.cleanup_stale_pending_repositories()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.servx_repositories
  where verification_status in ('PENDING', 'AUTH_OK', 'ENV_OK')
    and created_at < now() - interval '7 days';
end;
$$;

-- Only the job runs it
revoke execute on function public.cleanup_stale_pending_repositories() from public, anon, authenticated;
