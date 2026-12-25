import { z } from 'zod';

const role = z.enum(['principal', 'lawyer', 'clerk', 'administrator', 'accounts']);

export const inviteSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254), role });

export const updateMemberSchema = z.object({
  role: role.optional(),
  status: z.enum(['active', 'suspended', 'revoked']).optional(),
}).refine((value) => value.role !== undefined || value.status !== undefined, {
  message: 'At least one field must be provided',
});

export const matterAccessSchema = z.object({
  membershipId: z.string().uuid(),
  accessLevel: z.enum(['read', 'work', 'manage']).nullable(),
});

export const updateFirmSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
}).refine((value) => value.name !== undefined || value.timezone !== undefined, {
  message: 'At least one field must be provided',
});
