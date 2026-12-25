import type { SupabaseClient } from '@supabase/supabase-js';

declare global {
  namespace Express {
    interface Request {
      auth: { userId: string };
      /** Supabase client scoped to the caller's JWT, so row-level security applies. */
      db?: SupabaseClient<any, any, any>;
      firm?: {
        id: string;
        membershipId: string;
        role: 'principal' | 'lawyer' | 'clerk' | 'administrator' | 'accounts';
      };
    }
  }
}

export {};
