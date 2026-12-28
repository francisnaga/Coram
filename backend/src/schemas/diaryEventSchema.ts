import { z } from 'zod';

const dateTime = z.string().datetime({ offset: true });
const eventTypes = ['hearing', 'filing_deadline', 'appointment', 'meeting', 'follow_up', 'other'] as const;

export const createDiaryEventSchema = z.object({
  eventType: z.enum(eventTypes),
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().max(5000).optional(),
  startsAt: dateTime,
  endsAt: dateTime.optional(),
  allDay: z.boolean().default(false),
  timezone: z.string().trim().min(1).max(64).optional(),
  location: z.string().trim().max(240).optional(),
  sourceType: z.enum(['court_notice', 'court_portal', 'email', 'client_instruction', 'manual', 'other']).default('manual'),
  sourceReference: z.string().trim().max(240).optional(),
  sourceNote: z.string().trim().max(2000).optional(),
  matterId: z.string().uuid().optional(),
  assignedToMembershipId: z.string().uuid().optional(),
  confirmed: z.boolean().optional(),
}).superRefine((value, context) => {
  if (value.endsAt && new Date(value.endsAt).getTime() < new Date(value.startsAt).getTime()) {
    context.addIssue({ code: 'custom', path: ['endsAt'], message: 'End time cannot be before start time' });
  }
  if (['hearing', 'filing_deadline'].includes(value.eventType)) {
    if (!value.sourceNote || value.sourceNote.trim().length < 3) {
      context.addIssue({ code: 'custom', path: ['sourceNote'], message: 'A source note is required' });
    }
  }
});

export const updateDiaryEventSchema = z.object({
  status: z.enum(['scheduled', 'completed', 'cancelled']).optional(),
  title: z.string().trim().min(3).max(180).optional(),
  description: z.string().trim().max(5000).optional(),
  startsAt: dateTime.optional(),
  endsAt: dateTime.nullable().optional(),
  allDay: z.boolean().optional(),
  location: z.string().trim().max(240).optional(),
  sourceReference: z.string().trim().max(240).optional(),
  sourceNote: z.string().trim().max(2000).optional(),
  assignedToMembershipId: z.string().uuid().optional(),
  confirmed: z.boolean().optional(),
}).refine(({ confirmed: _, ...value }) => Object.values(value).some((item) => item !== undefined), {
  message: 'At least one field must be provided',
}).refine((value) => {
  if (value.startsAt && value.endsAt) {
    return new Date(value.endsAt).getTime() >= new Date(value.startsAt).getTime();
  }
  return true;
}, {
  message: 'End time cannot be before start time',
  path: ['endsAt'],
});

export const adjournDiaryEventSchema = z.object({
  startsAt: dateTime,
  allDay: z.boolean().default(false),
  outcome: z.string().trim().min(3).max(1500),
  assignedToMembershipId: z.string().uuid().optional(),
  confirmed: z.boolean().optional(),
});

export const verifyDiaryEventSchema = z.object({
  verificationNote: z.string().trim().min(3).max(2000),
});

export const disputeDiaryEventSchema = z.object({
  disputeNote: z.string().trim().min(3).max(2000),
});
