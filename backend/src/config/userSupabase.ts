import { createClient } from '@supabase/supabase-js';

export const getSupabaseConfig = () => {
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();

  if (!supabaseUrl || !anonKey) {
    return null;
  }

  return { supabaseUrl, anonKey };
};

/**
 * Build a request-scoped Supabase client that carries the authenticated user's
 * JWT. This keeps RLS active for endpoints that must not use the service role.
 */
export const createUserSupabaseClient = (accessToken: string) => {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_ANON_KEY');
  }

  return createClient(config.supabaseUrl, config.anonKey, {
    db: { schema: 'chambers' },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
};

export const getBearerToken = (authorizationHeader?: string) => {
  const header = authorizationHeader?.trim();
  if (!header) return null;

  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();

  return token || null;
};
