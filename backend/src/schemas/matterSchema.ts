import { z } from 'zod';

const prioritySchema = z.enum(['low', 'normal', 'high', 'urgent']);

export const createMatterSchema = z.object({
  title: z.string().trim().min(3).max(180),
  matterTypeId: z.string().uuid(),
  priority: prioritySchema.default('normal'),
  description: z.string().trim().max(5000).optional(),
  clientId: z.string().uuid().optional(),
});

export const updateMatterSchema = z.object({
  title: z.string().trim().min(3).max(180).optional(),
  matterTypeId: z.string().uuid().optional(),
  priority: prioritySchema.optional(),
  status: z.enum(['open', 'on_hold', 'completed', 'archived']).optional(),
  description: z.string().trim().max(5000).optional(),
}).refine((value) => Object.values(value).some((item) => item !== undefined), {
  message: 'At least one field must be provided',
});

export const createMatterPartySchema = z.object({
  partyName: z.string().trim().min(2).max(180),
  partyType: z.enum(['individual', 'organisation', 'other']).default('individual'),
  relationshipRole: z.string().trim().min(2).max(60),
  clientId: z.string().uuid().optional(),
  isPrimary: z.boolean().default(false),
});
