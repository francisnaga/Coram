import 'express';
import type { SupabaseClient } from '@supabase/supabase-js';

export type FirmRole = 'principal' | 'lawyer' | 'clerk' | 'administrator' | 'accounts';

declare global {
  namespace Express {
    interface Request {
      auth: {
        userId: string;
        email?: string | undefined;
      };
      accessToken?: string | undefined;
      supabase?: SupabaseClient<any, 'chambers', any> | undefined;
      firm?: {
        id: string;
        membershipId: string;
        role: FirmRole;
        name: string;
        timezone: string;
        status: 'active' | 'suspended' | 'archived';
      } | undefined;
    }
  }
}

export {};
