-- Uptime: addresses a user has watched, what the checks found, and when something was wrong.
-- Run after migration-supabase-alerts.sql. Safe to run again.

CREATE TABLE IF NOT EXISTS public.monitors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    name TEXT NOT NULL,
    -- What counts as working. Without a status: every answer from 200 to 399
    expect_status INTEGER,
    expect_text TEXT,
    enabled BOOLEAN NOT NULL DEFAULT true,
    state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'up', 'down')),
    -- Checks in a row that say something else than the state
    streak INTEGER NOT NULL DEFAULT 0,
    failing_since TIMESTAMPTZ,
    next_check TIMESTAMPTZ NOT NULL DEFAULT now(),
    checked_at TIMESTAMPTZ,
    answer_ms INTEGER,
    status INTEGER,
    reason TEXT,
    cert_expires TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, url)
);
CREATE INDEX IF NOT EXISTS monitors_due_idx ON public.monitors (next_check) WHERE enabled;

-- One row per hour instead of one per check
CREATE TABLE IF NOT EXISTS public.monitor_hours (
    monitor_id UUID NOT NULL REFERENCES public.monitors(id) ON DELETE CASCADE,
    hour TIMESTAMPTZ NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    checks INTEGER NOT NULL,
    failures INTEGER NOT NULL,
    -- Of the checks that worked
    sum_ms BIGINT NOT NULL,
    max_ms INTEGER NOT NULL,
    PRIMARY KEY (monitor_id, hour)
);
CREATE INDEX IF NOT EXISTS monitor_hours_user_idx ON public.monitor_hours (user_id, hour);
CREATE INDEX IF NOT EXISTS monitor_hours_hour_idx ON public.monitor_hours (hour);

CREATE TABLE IF NOT EXISTS public.monitor_events (
    -- "<monitor>-down-<since>" or "<monitor>-cert-<end>-<days>": storing the same event again changes nothing
    id TEXT PRIMARY KEY,
    monitor_id UUID NOT NULL REFERENCES public.monitors(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('down', 'certificate')),
    started_at TIMESTAMPTZ NOT NULL,
    noticed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reason TEXT NOT NULL,
    -- NULL: not looked for yet. {}: none known
    deployment JSONB,
    ended_at TIMESTAMPTZ,
    -- fixed: it works again. stopped: paused or changed by the user
    ended_how TEXT CHECK (ended_how IN ('fixed', 'stopped'))
);
CREATE INDEX IF NOT EXISTS monitor_events_user_idx ON public.monitor_events (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS monitor_events_monitor_idx ON public.monitor_events (monitor_id);

ALTER TABLE public.monitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitor_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitor_events ENABLE ROW LEVEL SECURITY;

-- Hands out what is due. Two servers get different rows; one that stops in between only delays its rows.
CREATE OR REPLACE FUNCTION public.claim_monitors(p_limit INTEGER)
RETURNS SETOF public.monitors LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
    UPDATE public.monitors SET next_check = now() + interval '2 minutes'
    WHERE id IN (
        SELECT id FROM public.monitors WHERE enabled AND next_check <= now()
        ORDER BY next_check LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    RETURNING *;
$$;

-- Stores one check, all of it or nothing. False when the monitor was paused, changed or claimed again meanwhile.
CREATE OR REPLACE FUNCTION public.save_monitor_check(p_id UUID, p_claim TIMESTAMPTZ, p_set JSONB, p_ok BOOLEAN, p_events JSONB, p_fixed TEXT[])
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    s public.monitors;
    ms INTEGER;
BEGIN
    SELECT * INTO s FROM jsonb_populate_record(NULL::public.monitors, p_set);
    UPDATE public.monitors SET
        state = s.state, streak = s.streak, failing_since = s.failing_since, next_check = s.next_check,
        checked_at = s.checked_at, answer_ms = s.answer_ms, status = s.status, reason = s.reason,
        cert_expires = COALESCE(s.cert_expires, cert_expires)
    WHERE id = p_id AND enabled AND next_check = p_claim
    RETURNING * INTO s;
    IF NOT FOUND THEN RETURN false; END IF;

    ms := CASE WHEN p_ok THEN s.answer_ms ELSE 0 END;
    INSERT INTO public.monitor_hours AS h (monitor_id, hour, user_id, checks, failures, sum_ms, max_ms)
    VALUES (s.id, date_trunc('hour', s.checked_at), s.user_id, 1, CASE WHEN p_ok THEN 0 ELSE 1 END, ms, ms)
    ON CONFLICT (monitor_id, hour) DO UPDATE SET
        checks = h.checks + 1, failures = h.failures + excluded.failures,
        sum_ms = h.sum_ms + excluded.sum_ms, max_ms = GREATEST(h.max_ms, excluded.max_ms);

    INSERT INTO public.monitor_events (id, monitor_id, user_id, kind, started_at, reason)
    SELECT e.id, s.id, s.user_id, e.kind, e.started_at, e.reason
    FROM jsonb_populate_recordset(NULL::public.monitor_events, p_events) e
    ON CONFLICT (id) DO NOTHING;

    UPDATE public.monitor_events SET ended_at = s.checked_at, ended_how = 'fixed'
    WHERE monitor_id = s.id AND ended_at IS NULL AND kind = ANY (p_fixed);
    RETURN true;
END $$;

-- What the page draws: the last 24 hours, and 30 days
CREATE OR REPLACE FUNCTION public.monitor_history(p_user UUID)
RETURNS TABLE (monitor_id UUID, hours JSONB, days JSONB) LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
    WITH h AS (
        SELECT * FROM public.monitor_hours WHERE user_id = p_user AND hour > now() - interval '30 days'
    ), d AS (
        SELECT monitor_id, date_trunc('day', hour, 'UTC') AS day, sum(checks) AS checks, sum(failures) AS failures
        FROM h GROUP BY 1, 2
    )
    SELECT m.id,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('at', hour, 'checks', checks, 'failures', failures,
                'ms', CASE WHEN checks > failures THEN round(sum_ms::numeric / (checks - failures)) END, 'slowest', max_ms) ORDER BY hour)
            FROM h WHERE h.monitor_id = m.id AND hour > now() - interval '24 hours'), '[]'),
        COALESCE((SELECT jsonb_agg(jsonb_build_object('at', day, 'checks', checks, 'failures', failures) ORDER BY day)
            FROM d WHERE d.monitor_id = m.id), '[]')
    FROM public.monitors m WHERE m.user_id = p_user;
$$;

-- Only the API reads and writes them
REVOKE ALL ON public.monitors, public.monitor_hours, public.monitor_events FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_monitors(INTEGER), public.save_monitor_check(UUID, TIMESTAMPTZ, JSONB, BOOLEAN, JSONB, TEXT[]),
    public.monitor_history(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_monitors(INTEGER), public.save_monitor_check(UUID, TIMESTAMPTZ, JSONB, BOOLEAN, JSONB, TEXT[]),
    public.monitor_history(UUID) TO service_role;
