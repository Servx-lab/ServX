-- Backups: copies of databases, made on a schedule and put into the user's own storage.
-- Run after migration-supabase-packages.sql. Safe to run again.

CREATE TABLE IF NOT EXISTS public.backup_stores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('s3', 'r2', 'b2', 'other')),
    -- NULL for Amazon, which has an address for each region
    endpoint TEXT,
    region TEXT NOT NULL,
    bucket TEXT NOT NULL,
    -- The last characters of the access key, to tell keys apart
    hint TEXT NOT NULL,
    -- The access key and its secret
    encrypted_keys TEXT NOT NULL,
    iv TEXT NOT NULL,
    -- What the key may do besides writing
    can_read BOOLEAN NOT NULL,
    can_remove BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS backup_stores_user_idx ON public.backup_stores (user_id);

CREATE TABLE IF NOT EXISTS public.backup_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    connection_id UUID NOT NULL REFERENCES public.db_vault(id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES public.backup_stores(id) ON DELETE CASCADE,
    every TEXT NOT NULL CHECK (every IN ('day', 'week')),
    -- 0 is Sunday; only for a weekly plan
    weekday SMALLINT NOT NULL DEFAULT 0 CHECK (weekday BETWEEN 0 AND 6),
    -- On the clock of the user, in time_zone
    hour SMALLINT NOT NULL CHECK (hour BETWEEN 0 AND 23),
    time_zone TEXT NOT NULL,
    keep SMALLINT NOT NULL CHECK (keep BETWEEN 1 AND 365),
    paused BOOLEAN NOT NULL DEFAULT false,
    next_at TIMESTAMPTZ NOT NULL,
    -- The user asked for this one, so it does not wait for the schedule and is not tried again
    manual BOOLEAN NOT NULL DEFAULT false,
    -- How often this backup was started; back to 0 when it is over
    attempt SMALLINT NOT NULL DEFAULT 0,
    -- A server works on it until then, and moves it on while it does
    lease TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (connection_id, store_id)
);
CREATE INDEX IF NOT EXISTS backup_plans_user_idx ON public.backup_plans (user_id);
CREATE INDEX IF NOT EXISTS backup_plans_store_idx ON public.backup_plans (store_id);
CREATE INDEX IF NOT EXISTS backup_plans_due_idx ON public.backup_plans (next_at);

CREATE TABLE IF NOT EXISTS public.backup_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id UUID NOT NULL REFERENCES public.backup_plans(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    -- stopped: interrupted or tried again, so nobody is told
    state TEXT NOT NULL DEFAULT 'running' CHECK (state IN ('running', 'ok', 'failed', 'stopped')),
    phase TEXT NOT NULL DEFAULT 'copy' CHECK (phase IN ('copy', 'test')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at TIMESTAMPTZ,
    -- Where the file is in the bucket
    key TEXT NOT NULL,
    version TEXT,
    -- An upload that has to be given up when it is not finished
    upload_id TEXT,
    bytes BIGINT NOT NULL DEFAULT 0,
    sha256 TEXT,
    -- Counted in the file, after it was read back
    tables INTEGER,
    rows BIGINT,
    test TEXT CHECK (test IN ('passed', 'broken', 'untested')),
    -- Why it failed, what differs, or why it was not tested
    note TEXT,
    -- The file was deleted because newer ones took its place
    deleted_at TIMESTAMPTZ,
    -- A later backup of the same plan was good
    resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS backup_runs_plan_idx ON public.backup_runs (plan_id, started_at DESC);
CREATE INDEX IF NOT EXISTS backup_runs_user_idx ON public.backup_runs (user_id);

ALTER TABLE public.backup_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_runs ENABLE ROW LEVEL SECURITY;

-- Hands out the plan that waits longest. A server that stops in between loses it when its lease ends.
CREATE OR REPLACE FUNCTION public.claim_backup_plan()
RETURNS SETOF public.backup_plans LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
    UPDATE public.backup_plans SET lease = now() + interval '3 minutes', attempt = attempt + 1
    WHERE id = (
        SELECT id FROM public.backup_plans
        WHERE (manual OR (next_at <= now() AND NOT paused)) AND (lease IS NULL OR lease < now())
        ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING *;
$$;

-- The last runs of each plan, as the page shows them
CREATE OR REPLACE FUNCTION public.recent_backup_runs(p_user UUID, p_limit INTEGER)
RETURNS SETOF public.backup_runs LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
    SELECT r.* FROM public.backup_plans p
    CROSS JOIN LATERAL (
        SELECT * FROM public.backup_runs WHERE plan_id = p.id ORDER BY started_at DESC LIMIT p_limit
    ) r
    WHERE p.user_id = p_user ORDER BY r.started_at DESC;
$$;

-- Only the API reads and writes them
REVOKE ALL ON public.backup_stores, public.backup_plans, public.backup_runs FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_backup_plan(), public.recent_backup_runs(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_backup_plan(), public.recent_backup_runs(UUID, INTEGER) TO service_role;
