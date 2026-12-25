import { z } from 'zod';

const priority = z.enum(['low', 'normal', 'high', 'urgent']);

export const createTaskSchema = z.object({
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().max(5000).optional(),
  priority: priority.default('normal'),
  matterId: z.string().uuid().optional(),
  dueAt: z.string().datetime({ offset: true }).optional(),
  assignedToMembershipId: z.string().uuid().optional(),
  sourceWorkItemId: z.string().uuid().optional(),
});

export const updateTaskSchema = z.object({
  status: z.enum(['open', 'in_progress', 'blocked', 'completed', 'cancelled']).optional(),
  title: z.string().trim().min(3).max(180).optional(),
  description: z.string().trim().max(5000).optional(),
  priority: priority.optional(),
  dueAt: z.string().datetime({ offset: true }).nullable().optional(),
  assignedToMembershipId: z.string().uuid().optional(),
}).refine((value) => Object.values(value).some((item) => item !== undefined), {
  message: 'At least one field must be provided',
});
