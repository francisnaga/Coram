import type {
  DiaryEventRecord,
  DiaryEventStatus,
  DiaryEventType,
  DiarySourceType,
  DiaryVerificationStatus,
  FirmRecord,
  MatterPriority,
  MatterStatus,
  TaskStatus,
  WorkItemSourceType,
  WorkItemStatus,
} from '@/types/api';

export const DEFAULT_TIMEZONE = 'Africa/Lagos';

export const COMMON_TIMEZONES = [
  'Africa/Lagos',
  'Africa/Accra',
  'Africa/Nairobi',
  'Africa/Johannesburg',
  'Europe/London',
  'America/New_York',
  'UTC',
] as const;

export const priorityLabels: Record<MatterPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

export const matterStatusLabels: Record<MatterStatus, string> = {
  open: 'Open',
  on_hold: 'On hold',
  completed: 'Completed',
  archived: 'Archived',
};

export const workStatusLabels: Record<WorkItemStatus, string> = {
  new: 'New',
  in_review: 'In review',
  waiting: 'Waiting',
  triaged: 'Triaged',
  dismissed: 'Dismissed',
};

export const workSourceLabels: Record<WorkItemSourceType, string> = {
  new_client_request: 'New client request',
  court_notice: 'Court notice',
  client_instruction: 'Client instruction',
  incoming_document: 'Incoming document',
  email: 'Email',
  approval_request: 'Approval request',
  other: 'Other',
};

export const taskStatusLabels: Record<TaskStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  blocked: 'Blocked',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const eventTypeLabels: Record<DiaryEventType, string> = {
  hearing: 'Court hearing',
  filing_deadline: 'Filing deadline',
  appointment: 'Appointment',
  meeting: 'Meeting',
  follow_up: 'Follow-up',
  other: 'Other',
};

export const diarySourceLabels: Record<DiarySourceType, string> = {
  court_notice: 'Court notice',
  court_portal: 'Court portal',
  email: 'Email',
  client_instruction: 'Client instruction',
  manual: 'Manual entry',
  other: 'Other',
};

export const verificationLabels: Record<DiaryVerificationStatus, string> = {
  not_required: 'Standard',
  unverified: 'Unverified',
  verified: 'Verified',
  disputed: 'Disputed',
};

export const diaryStatusLabels: Record<DiaryEventStatus, string> = {
  scheduled: 'Scheduled',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const roleLabels: Record<FirmRecord['membership']['role'], string> = {
  principal: 'Principal',
  lawyer: 'Lawyer',
  clerk: 'Clerk',
  administrator: 'Administrator',
  accounts: 'Accounts',
};

export const formatDate = (value: string | null | undefined, timeZone?: string): string => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
};

export const formatDateTime = (value: string | null | undefined, timeZone?: string): string => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
};

export const formatEventTime = (event: DiaryEventRecord): string => {
  const start = new Date(event.starts_at);
  if (Number.isNaN(start.getTime())) return '—';

  const startOptions: Intl.DateTimeFormatOptions = event.all_day
    ? { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: event.timezone }
    : {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: event.timezone,
      };
  const startLabel = new Intl.DateTimeFormat('en-GB', startOptions).format(start);

  if (!event.ends_at) return event.all_day ? `${startLabel} · All day` : startLabel;
  const end = new Date(event.ends_at);
  if (Number.isNaN(end.getTime())) return startLabel;

  const endOptions: Intl.DateTimeFormatOptions = event.all_day
    ? { day: '2-digit', month: 'short', year: 'numeric', timeZone: event.timezone }
    : { hour: '2-digit', minute: '2-digit', timeZone: event.timezone };

  return `${startLabel} – ${new Intl.DateTimeFormat('en-GB', endOptions).format(end)}`;
};

/**
 * Returns YYYY-MM-DD for an instant formatted in the specified IANA timezone.
 */
export const dateKeyInTimeZone = (date: Date, timeZone = DEFAULT_TIMEZONE): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

/**
 * Converts a `datetime-local` value (`YYYY-MM-DDTHH:mm`) interpreted strictly
 * inside `timeZone` (NOT the browser's local timezone) into a UTC ISO string.
 */
export const localDateTimeInZoneToIso = (value: string, timeZone = DEFAULT_TIMEZONE): string => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return new Date(value).toISOString();

  const [, year, month, day, hour, minute] = match;
  const asUtcMs = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    0,
  );

  // Measure the timezone offset at that approximate instant.
  const probe = new Date(asUtcMs);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(probe);

  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const zonedMs = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );

  const offsetMs = zonedMs - asUtcMs;
  return new Date(asUtcMs - offsetMs).toISOString();
};

/**
 * Converts an ISO timestamp into a `datetime-local` input value (`YYYY-MM-DDTHH:mm`)
 * expressed in `timeZone`.
 */
export const isoToLocalDateTimeInZone = (iso: string | null | undefined, timeZone = DEFAULT_TIMEZONE): string => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
};

export const isTaskOverdue = (dueAt: string | null | undefined, status: TaskStatus): boolean => {
  if (!dueAt || status === 'completed' || status === 'cancelled') return false;
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() < Date.now();
};
