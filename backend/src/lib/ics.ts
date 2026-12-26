export type IcsEventRow = {
  id: string;
  title: string;
  event_type: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  source_note: string | null;
  matter_reference: string | null;
  firm_name: string | null;
};

const pad = (n: number) => String(n).padStart(2, '0');
const utcStamp = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const dateStamp = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
const esc = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/\r\n/g, '\\n').replace(/\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');

export function renderCalendarFeedIcs(events: IcsEventRow[], calendarName = 'Coram Diary'): string {
  const now = utcStamp(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Coram//Legal Diary Feed//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(calendarName)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];

  for (const ev of events) {
    const start = new Date(ev.starts_at);
    if (Number.isNaN(start.getTime())) continue;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@coram.app`);
    lines.push(`DTSTAMP:${now}`);
    if (ev.all_day) {
      const end = ev.ends_at ? new Date(ev.ends_at) : start;
      const exclusiveEnd = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() + 1));
      lines.push(`DTSTART;VALUE=DATE:${dateStamp(start)}`);
      lines.push(`DTEND;VALUE=DATE:${dateStamp(exclusiveEnd)}`);
    } else {
      const end = ev.ends_at ? new Date(ev.ends_at) : new Date(start.getTime() + 60 * 60 * 1000);
      const safeEnd = end.getTime() > start.getTime() ? end : new Date(start.getTime() + 60 * 60 * 1000);
      lines.push(`DTSTART:${utcStamp(start)}`);
      lines.push(`DTEND:${utcStamp(safeEnd)}`);
    }
    lines.push(`SUMMARY:${esc(ev.title.trim())}`);
    if (ev.location?.trim()) lines.push(`LOCATION:${esc(ev.location.trim())}`);
    const details = [
      ev.matter_reference ? `Matter: ${ev.matter_reference}` : null,
      ev.description?.trim() || ev.source_note?.trim() || null,
      'Synced from Coram',
    ].filter(Boolean).join('\n\n');
    lines.push(`DESCRIPTION:${esc(details)}`);
    // Phone reminders: the evening or day before, and an hour ahead of a timed entry.
    for (const [trigger, when] of [['-P1D', 'Tomorrow'], ...(ev.all_day ? [] : [['-PT1H', 'In one hour']])]) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `TRIGGER:${trigger}`, `DESCRIPTION:${esc(`${when}: ${ev.title.trim()}`)}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
