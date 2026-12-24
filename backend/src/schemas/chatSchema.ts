import { z } from 'zod';

export const chatSchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(20_000),
  caseId: z.string().uuid('Invalid case ID'),
});
