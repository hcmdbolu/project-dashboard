import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Singleton caches so we reuse HTTP clients across requests
let adminClient: SupabaseClient | null = null;
let authClient: SupabaseClient | null = null;

// Fail explicitly if a required Supabase secret or URL is missing from environment variables
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

// Returns a privileged Supabase Service Role client (bypasses RLS — server-side admin endpoints only)
export function getSupabaseAdmin(): SupabaseClient {
  if (!adminClient) {
    adminClient = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );
  }
  return adminClient;
}

// Returns a public-key Supabase client used strictly to verify incoming caller Bearer JWTs
export function getSupabaseAuthClient(): SupabaseClient {
  if (!authClient) {
    authClient = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_ANON_KEY'),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );
  }
  return authClient;
}
