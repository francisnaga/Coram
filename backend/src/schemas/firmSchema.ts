import { z } from 'zod';

export const firmSchema = z.object({
  name: z.string().trim().min(2, 'Firm name must be at least 2 characters').max(120),
});
