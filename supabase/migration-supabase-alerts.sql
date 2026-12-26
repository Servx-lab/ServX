-- Alerts: where a user wants to be told about failures, and what was told there.
-- Run after migration-supabase-incident-details.sql. Safe to run again.

CREATE TABLE IF NOT EXISTS public.alert_channels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('slack', 'discord', 'telegram', 'webhook')),
    name TEXT NOT NULL,
    -- What the page shows of the address, which is a secret itself
    hint TEXT NOT NULL,
    encrypted_config TEXT NOT NULL,
    iv TEXT NOT NULL,
    tell_fixed BOOLEAN NOT NULL DEFAULT true,
    tell_previews BOOLEAN NOT NULL DEFAULT false,
    enabled BOOLEAN NOT NULL DEFAULT true,
    -- Failures noticed before this moment are no news for the channel
    since TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_sent_at TIMESTAMPTZ,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS alert_channels_user_idx ON public.alert_channels (user_id);
ALTER TABLE public.alert_channels ENABLE ROW LEVEL SECURITY;

-- One row per failure and channel. The key makes sure that two servers cannot both tell it.
CREATE TABLE IF NOT EXISTS public.alert_messages (
    channel_id UUID NOT NULL REFERENCES public.alert_channels(id) ON DELETE CASCADE,
    run_id TEXT NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    -- What failed (workflow or service, and branch) and at which commit
    thing TEXT NOT NULL,
    sha TEXT,
    -- waiting: not delivered yet. told: the failure was delivered. done: nothing more to say.
    state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'told', 'done')),
    attempts INTEGER NOT NULL DEFAULT 0,
    next_try TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (channel_id, run_id)
);
CREATE INDEX IF NOT EXISTS alert_messages_user_idx ON public.alert_messages (user_id);
ALTER TABLE public.alert_messages ENABLE ROW LEVEL SECURITY;

-- Only the API reads and writes them
REVOKE ALL ON public.alert_channels, public.alert_messages FROM anon, authenticated;
