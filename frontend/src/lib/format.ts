import type { Tone } from '@/components/ui/kit';
import type { MatterPriority } from '@/types/api';

export const DEFAULT_TIMEZONE = 'Africa/Lagos';

const format = (value: string, options: Intl.DateTimeFormatOptions, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone }).format(new Date(value));

export const formatDate = (value: string | null | undefined, timeZone = DEFAULT_TIMEZONE) =>
  value ? format(value, { day: 'numeric', month: 'short', year: 'numeric' }, timeZone) : '—';

export const formatDateTime = (value: string | null | undefined, timeZone = DEFAULT_TIMEZONE) =>
  value ? format(value, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }, timeZone) : '—';

export const formatTime = (value: string, timeZone: string) => format(value, { hour: '2-digit', minute: '2-digit' }, timeZone);

/** An instant as the value of a datetime-local input, read on the wall clock of `timeZone`. */
export const toLocalInput = (value: string | Date | null | undefined, timeZone: string): string => {
  if (!value) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(value)).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
};

/** The reverse: "2026-05-01T09:00" on the wall clock of `timeZone` as an ISO instant, whatever the browser's zone. */
export const fromLocalInput = (value: string, timeZone: string): string => {
  const wall = Date.parse(`${value.length === 10 ? `${value}T00:00` : value}:00Z`);
  const offsetAt = (instant: number) => Date.parse(`${toLocalInput(new Date(instant), timeZone)}:00Z`) - instant;
  const first = wall - offsetAt(wall);
  return new Date(wall - offsetAt(first)).toISOString();
};

/** Calendar day (YYYY-MM-DD) of an instant in `timeZone`. */
export const dayKey = (value: string | Date, timeZone: string) => toLocalInput(value, timeZone).slice(0, 10);

export const priorityLabels: Record<MatterPriority, string> = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };
export const priorityTone: Record<MatterPriority, Tone> = { low: 'neutral', normal: 'neutral', high: 'warning', urgent: 'danger' };
