import { z } from 'zod';

export const workSourceTypes = [
  'new_client_request',
  'court_notice',
  'client_instruction',
  'incoming_document',
  'email',
  'approval_request',
  'other',
] as const;

const priority = z.enum(['low', 'normal', 'high', 'urgent']);

export const createWorkItemSchema = z.object({
  sourceType: z.enum(workSourceTypes),
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().max(5000).optional(),
  priority: priority.default('normal'),
  matterId: z.string().uuid().optional(),
  assignedToMembershipId: z.string().uuid().optional(),
});

export const updateWorkItemSchema = z.object({
  status: z.enum(['new', 'in_review', 'waiting', 'triaged', 'dismissed']).optional(),
  priority: priority.optional(),
  matterId: z.string().uuid().optional(),
  assignedToMembershipId: z.string().uuid().optional(),
  triageNote: z.string().trim().min(3).max(2000).optional(),
}).refine((value) => Object.values(value).some((item) => item !== undefined), {
  message: 'At least one field must be provided',
});
