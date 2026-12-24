import { z } from 'zod';

export const firmSchema = z.object({
  name: z.string().trim().min(2, 'Firm name must be at least 2 characters').max(120),
});

export const updateFirmSchema = z
  .object({
    name: z.string().trim().min(2, 'Firm name must be at least 2 characters').max(120).optional(),
    timezone: z.string().trim().min(1, 'Timezone is required').max(64).optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field must be provided',
  });
