-- migration-supabase-service-findings.sql
-- Lets the Exposure-Analysis and Automedic-Pipeline services save their results.
-- Safe to run more than once. Only adds; existing rows keep their values.

-- Exposure-Analysis: leaked keys and risky settings found in a repository
ALTER TYPE public.exposure_category ADD VALUE IF NOT EXISTS 'codebase';

-- Automedic-Pipeline: incident state, plus the project, repo and error type behind it
ALTER TABLE public.incidents
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE',  -- "ACTIVE", "RESOLVED", "ESCALATED"
    ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
