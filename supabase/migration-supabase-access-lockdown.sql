-- Only the API (service role) reads or writes tables; the browser never queries them directly.
-- Run after every other migration.

-- The public anon key could read and edit every team's permissions.
ALTER TABLE public.team_access_control ENABLE ROW LEVEL SECURITY;

-- A signed-in but unapproved device could approve itself, or read the main device's id and reuse it.
DROP POLICY IF EXISTS "Users can view their own devices" ON public.user_devices;
DROP POLICY IF EXISTS "Users can insert their own devices" ON public.user_devices;
DROP POLICY IF EXISTS "Users can update their own devices" ON public.user_devices;

-- Any other table would let an unapproved device skip the API's device check.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
