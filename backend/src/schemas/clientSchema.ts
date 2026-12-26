import { z } from 'zod';

const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(180);
const contact = z.string().trim().max(500);

export const clientSchema = z.object({ name, contact_info: contact.optional(), confirmed: z.boolean().optional() });

export const updateClientSchema = z.object({
  name: name.optional(),
  contact_info: contact.optional(),
  archived: z.boolean().optional(),
}).refine((value) => Object.values(value).some((item) => item !== undefined), {
  message: 'At least one field must be provided',
});
