import { createBrowserClient } from '@supabase/ssr';

export const createClient = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error('Authentication is not configured in this environment.');
  }

  return createBrowserClient(url, anonKey, {
    db: { schema: 'chambers' },
  });
};
