export type CalendarEventInput = {
  id?: string;
  title: string;
  startsAt: string;
  endsAt?: string | null;
  allDay?: boolean;
  location?: string | null;
  description?: string | null;
  matterReference?: string | null;
};

const pad = (n: number) => String(n).padStart(2, '0');

const toUtcStamp = (date: Date) =>
  `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;

const toDateStamp = (date: Date) =>
  `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`;

const escapeIcs = (value: string) =>
  value
    .replaceAll('\\', '\\\\')
    .replaceAll('\r\n', '\\n')
    .replaceAll('\n', '\\n')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,');

const resolveRange = (event: CalendarEventInput) => {
  const start = new Date(event.startsAt);
  if (Number.isNaN(start.getTime())) return null;
  if (event.allDay) {
    const end = event.endsAt ? new Date(event.endsAt) : new Date(start.getTime());
    if (Number.isNaN(end.getTime())) return null;
    // RFC 5545 all-day DTEND is exclusive, so add 1 day.
    const exclusiveEnd = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() + 1));
    return {
      allDay: true as const,
      startStamp: toDateStamp(start),
      endStamp: toDateStamp(exclusiveEnd),
    };
  }
  const end = event.endsAt ? new Date(event.endsAt) : new Date(start.getTime() + 60 * 60 * 1000);
  if (Number.isNaN(end.getTime())) return null;
  const safeEnd = end.getTime() > start.getTime() ? end : new Date(start.getTime() + 60 * 60 * 1000);
  return {
    allDay: false as const,
    startStamp: toUtcStamp(start),
    endStamp: toUtcStamp(safeEnd),
  };
};

const composeDetails = (event: CalendarEventInput) =>
  [
    event.matterReference ? `Matter: ${event.matterReference}` : null,
    event.description?.trim() || null,
    'Added from Coram',
  ].filter(Boolean).join('\n\n');

/** Build a one-tap Google Calendar "Add event" URL. */
export function buildGoogleCalendarUrl(event: CalendarEventInput): string | null {
  const range = resolveRange(event);
  if (!range) return null;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title.trim(),
    dates: `${range.startStamp}/${range.endStamp}`,
    details: composeDetails(event),
  });
  if (event.location?.trim()) params.set('location', event.location.trim());
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Build an RFC 5545 .ics calendar payload for one or more events. */
export function buildIcsContent(events: CalendarEventInput[], calendarName = 'Coram Diary'): string {
  const stamp = toUtcStamp(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Coram//Legal Diary//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcs(calendarName)}`,
  ];

  for (const event of events) {
    const range = resolveRange(event);
    if (!range) continue;
    const uid = `${event.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}@coram.app`;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${stamp}`);
    if (range.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${range.startStamp}`);
      lines.push(`DTEND;VALUE=DATE:${range.endStamp}`);
    } else {
      lines.push(`DTSTART:${range.startStamp}`);
      lines.push(`DTEND:${range.endStamp}`);
    }
    lines.push(`SUMMARY:${escapeIcs(event.title.trim())}`);
    if (event.location?.trim()) lines.push(`LOCATION:${escapeIcs(event.location.trim())}`);
    lines.push(`DESCRIPTION:${escapeIcs(composeDetails(event))}`);
    for (const trigger of range.allDay ? ['-PT15H'] : ['-P1D', '-PT2H']) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeIcs(event.title.trim())}`, `TRIGGER:${trigger}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/** Download an .ics file (opens Apple Calendar / Outlook / Google import on mobile & desktop). */
export function downloadIcs(events: CalendarEventInput[], filename = 'coram-diary.ics', calendarName = 'Coram Diary') {
  const content = buildIcsContent(events, calendarName);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
