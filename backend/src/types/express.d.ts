import 'express';

declare global {
  namespace Express {
    interface Request {
      auth: {
        userId: string;
      };
      firm?: {
        id: string;
        membershipId: string;
        role: 'principal' | 'lawyer' | 'clerk' | 'administrator' | 'accounts';
      };
    }
  }
}

export {};
