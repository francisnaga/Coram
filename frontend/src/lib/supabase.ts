import { createBrowserClient } from '@supabase/ssr';

// Abort the HTTP request before the form offers another attempt.
const authFetch: typeof fetch = (input, init) => {
  const timeout = AbortSignal.timeout(15000);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return fetch(input, { ...init, signal });
};

export const createClient = () =>
  createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { db: { schema: 'chambers' }, global: { fetch: authFetch } }
  );
