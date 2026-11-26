// Import the Supabase JS SDK client factory and TypeScript client type
import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Read the Supabase project URL and public anon key injected by Vite from .env
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

// Verify both credentials exist and are not left as placeholder template values
export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-ref') &&
    !supabaseAnonKey.includes('your-supabase-anon-key')
);

// Initialize the singleton Supabase browser client with persisted auto-refreshing sessions, or null in demo-only mode
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

