-- Packages: repositories a user has watched, and the known holes in the packages they use.
-- Run after migration-supabase-uptime.sql. Safe to run again.

CREATE TABLE IF NOT EXISTS public.package_watches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    -- "owner/name" at GitHub
    repo TEXT NOT NULL,
    private BOOLEAN NOT NULL DEFAULT false,
    next_check TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- NULL until the first check worked
    checked_at TIMESTAMPTZ,
    -- The last push GitHub reported; a later one starts a check
    pushed_at TIMESTAMPTZ,
    -- Which lock files were asked about, so that a push that leaves them alone asks nobody
    signature TEXT,
    -- [{path, packages, unpinned?, problem?}]
    files JSONB NOT NULL DEFAULT '[]',
    -- Why the last try did not work
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, repo)
);
CREATE INDEX IF NOT EXISTS package_watches_due_idx ON public.package_watches (next_check);

-- One row per hole and package, whatever versions of it are installed
CREATE TABLE IF NOT EXISTS public.package_findings (
    id UUID PRIMARY KEY,
    watch_id UUID NOT NULL REFERENCES public.package_watches(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    ecosystem TEXT NOT NULL,
    package TEXT NOT NULL,
    -- The report that is quoted, and all names of the hole
    report TEXT NOT NULL,
    names TEXT[] NOT NULL,
    summary TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'unknown')),
    malware BOOLEAN NOT NULL DEFAULT false,
    dev BOOLEAN NOT NULL DEFAULT false,
    -- [{version, file, dev, direct?, via?, upgrade, left}]
    installed JSONB NOT NULL,
    found_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- When it became worth an alert. NULL: only on the page
    news_at TIMESTAMPTZ,
    hidden_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS package_findings_user_idx ON public.package_findings (user_id);
CREATE INDEX IF NOT EXISTS package_findings_watch_idx ON public.package_findings (watch_id);

ALTER TABLE public.package_watches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.package_findings ENABLE ROW LEVEL SECURITY;

-- Hands out what is due. Two servers get different rows; one that stops in between only delays its rows.
CREATE OR REPLACE FUNCTION public.claim_package_watches(p_limit INTEGER)
RETURNS SETOF public.package_watches LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
    UPDATE public.package_watches SET next_check = now() + interval '10 minutes'
    WHERE id IN (
        SELECT id FROM public.package_watches WHERE next_check <= now()
        ORDER BY next_check LIMIT p_limit FOR UPDATE SKIP LOCKED
    )
    RETURNING *;
$$;

-- Stores one check, all of it or nothing. False when the repository was removed or is due again meanwhile.
-- p_findings NULL: the lock files are the same and were not asked about again.
-- p_kept: findings of files that could not be read this time.
CREATE OR REPLACE FUNCTION public.save_package_check(p_id UUID, p_claim TIMESTAMPTZ, p_set JSONB, p_findings JSONB, p_kept UUID[])
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    w public.package_watches;
BEGIN
    SELECT * INTO w FROM jsonb_populate_record(NULL::public.package_watches, p_set);
    UPDATE public.package_watches SET
        private = w.private, next_check = w.next_check, checked_at = w.checked_at, pushed_at = w.pushed_at,
        signature = w.signature, files = w.files, error = NULL
    WHERE id = p_id AND next_check = p_claim
    RETURNING * INTO w;
    IF NOT FOUND THEN RETURN false; END IF;
    IF p_findings IS NULL THEN RETURN true; END IF;

    INSERT INTO public.package_findings AS f
        (id, watch_id, user_id, ecosystem, package, report, names, summary, severity, malware, dev, installed, found_at, news_at)
    SELECT n.id, w.id, w.user_id, n.ecosystem, n.package, n.report, n.names, n.summary, n.severity, n.malware, n.dev, n.installed, n.found_at, n.news_at
    FROM jsonb_populate_recordset(NULL::public.package_findings, p_findings) n
    ON CONFLICT (id) DO UPDATE SET
        report = excluded.report, names = excluded.names, summary = excluded.summary, severity = excluded.severity,
        malware = excluded.malware, dev = excluded.dev, installed = excluded.installed, news_at = excluded.news_at
    WHERE f.watch_id = w.id;

    UPDATE public.package_findings SET ended_at = now()
    WHERE watch_id = w.id AND ended_at IS NULL AND NOT id = ANY (p_kept)
        AND id NOT IN (SELECT (n ->> 'id')::uuid FROM jsonb_array_elements(p_findings) n);
    RETURN true;
END $$;

-- Only the API reads and writes them
REVOKE ALL ON public.package_watches, public.package_findings FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_package_watches(INTEGER), public.save_package_check(UUID, TIMESTAMPTZ, JSONB, JSONB, UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_package_watches(INTEGER), public.save_package_check(UUID, TIMESTAMPTZ, JSONB, JSONB, UUID[]) TO service_role;
