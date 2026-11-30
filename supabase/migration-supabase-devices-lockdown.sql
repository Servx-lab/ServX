-- Lock down public.user_devices.
--
-- The original policies let any signed-in client read, insert and update its own rows
-- through the Supabase REST API, so a pending device could approve itself and bypass
-- the ServX API. The API uses the service role key, which is not subject to RLS, and
-- the web app does not query this table directly.

DROP POLICY IF EXISTS "Users can view their own devices" ON public.user_devices;
DROP POLICY IF EXISTS "Users can insert their own devices" ON public.user_devices;
DROP POLICY IF EXISTS "Users can update their own devices" ON public.user_devices;

-- Row Level Security stays enabled, so with no policies anon and authenticated roles get nothing.
ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;

-- The API stores this status for the first device on an account.
ALTER TYPE public.device_status_type ADD VALUE IF NOT EXISTS 'PENDING_SETUP';
