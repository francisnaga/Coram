import { z } from 'zod';

export const createClientSchema = z.object({
  name: z.string().trim().min(2, 'Client name must be at least 2 characters').max(180),
  contact_info: z.string().trim().max(500).optional(),
});

export const updateClientSchema = z
  .object({
    name: z.string().trim().min(2, 'Client name must be at least 2 characters').max(180).optional(),
    contact_info: z.string().trim().max(500).nullable().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field must be provided',
  });

export const clientSchema = createClientSchema;
