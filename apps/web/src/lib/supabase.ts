import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const missing = [
  !supabaseUrl && 'VITE_SUPABASE_URL',
  !supabaseAnonKey && 'VITE_SUPABASE_ANON_KEY',
].filter(Boolean);
if (missing.length) {
  console.error(
    `CRITICAL: ${missing.join(' and ')} not defined. Sign-in will not work. ` +
    'Please set this in your deployment platform (e.g., Vercel, Render), for previews as well as production.'
  );
}

// We use fallback strings to prevent the SDK from throwing an "is required" error during bundle initialization.
// This allows the app to at least load, even if Supabase-dependent features fail later.
export const supabase = createClient(
  supabaseUrl || 'https://supabase-url-not-set.invalid',
  supabaseAnonKey || 'undefined_anon_key',
);
