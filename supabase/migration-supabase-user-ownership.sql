-- Every row belongs to one existing user, and the database itself keeps it so.
-- Run after migration-supabase-access-lockdown.sql. Safe to run again.

-- Who shares with whom: real accounts, and gone with either of them.
DO $$ BEGIN
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'team_access_control' AND column_name = 'owner_id') = 'text' THEN
    -- Rows of accounts that no longer exist would stop the foreign keys
    DELETE FROM public.team_access_control t
      WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id::text = t.owner_id)
         OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id::text = t.user_id);
    ALTER TABLE public.team_access_control
      ALTER COLUMN owner_id TYPE uuid USING owner_id::uuid,
      ALTER COLUMN user_id TYPE uuid USING user_id::uuid,
      ADD CONSTRAINT team_access_control_owner_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE,
      ADD CONSTRAINT team_access_control_user_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
-- The unique key starts with owner_id, so deleting an account would read the whole table for user_id
CREATE INDEX IF NOT EXISTS team_access_control_user_idx ON public.team_access_control (user_id);

-- Only an error of the ServX server itself may have no user. A failed deployment always has one.
ALTER TABLE public.incidents DROP CONSTRAINT IF EXISTS incidents_deploy_has_user;
ALTER TABLE public.incidents ADD CONSTRAINT incidents_deploy_has_user CHECK (method <> 'DEPLOY' OR user_id IS NOT NULL);

-- Nobody reads this table from the browser, so nobody needs to be able to read everyone in it.
DO $$ BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Public profiles are viewable by everyone." ON public.profiles;
  END IF;
END $$;

-- Supabase opens every new table to the browser. From here on a new table is closed until someone opens it.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
