import { useState } from 'react';
import { CourtDiary } from '@/components/records/CourtDiary';
import { EventRows, eventTypeLabels } from '@/components/records/diary';
import { Modal } from '@/components/ui/dialog';
import { dayKey, formatDateTime, fromLocalInput } from '@/lib/format';
import type { DiaryEventRecord } from '@/types/api';

const timezone = 'Africa/Lagos';

function examples() {
  const today = dayKey(new Date(), timezone);
  const event = (offset: number, time: string, title: string, location: string, event_type: DiaryEventRecord['event_type'],
    verification_status: DiaryEventRecord['verification_status']): DiaryEventRecord => {
    const day = new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
    return {
      id: title, title, location, event_type, verification_status, timezone,
      starts_at: fromLocalInput(day + 'T' + time, timezone), ends_at: null, all_day: false, status: 'scheduled',
      description: null, source_type: 'manual', source_reference: null, source_note: 'Fictional entry for the diary preview.',
      assigned_to_membership_id: 'sample', created_by_membership_id: 'sample', verified_by_membership_id: null,
      verified_at: null, verification_note: null, matter_id: null,
    };
  };
  return [
    event(-14, '12:00', 'Review draft lease', 'Chambers', 'meeting', 'not_required'),
    event(-6, '10:30', 'File response', 'Registry', 'filing_deadline', 'verified'),
    event(0, '09:00', 'Okoro v. Vale', 'Court 3, Ikeja', 'hearing', 'unverified'),
    event(0, '11:30', 'Cedar Holdings', 'Chambers', 'meeting', 'not_required'),
    event(0, '14:00', 'Adebayo Estate', 'Registry', 'filing_deadline', 'verified'),
    event(2, '10:00', 'Harbour Estates', 'Court 2, Lagos', 'hearing', 'disputed'),
    event(6, '15:00', 'File witness statement', 'Registry', 'filing_deadline', 'unverified'),
    event(12, '10:00', 'Client conference', 'Chambers', 'appointment', 'not_required'),
  ];
}

export function DiarySample() {
  const [records] = useState(examples);
  const [open, setOpen] = useState<DiaryEventRecord | null>(null);
  return (
    <>
      <CourtDiary sample timezone={timezone} load={async (filters = {}) => {
        const rows = records.filter(row =>
          (!filters.from || row.starts_at >= String(filters.from)) &&
          (!filters.to || row.starts_at <= String(filters.to)) &&
          (!filters.eventType || row.event_type === filters.eventType) &&
          (!filters.verificationStatus || row.verification_status === filters.verificationStatus) &&
          row.title.toLowerCase().includes(String(filters.search ?? '').toLowerCase()));
        const offset = Number(filters.offset);
        const limit = Number(filters.limit);
        return { data: rows.slice(offset, offset + limit), page: { total: rows.length, limit, offset } };
      }} render={(rows, days) => <EventRows events={rows} timezone={timezone} days={days} onOpen={setOpen} />} />
      {open && <Modal open title={open.title} description={eventTypeLabels[open.event_type]} onClose={() => setOpen(null)}>
        <p className="font-medium">{formatDateTime(open.starts_at, timezone)}</p>
        <p className="mt-1 text-sm">{open.location}</p>
        <p className="mt-4 text-sm text-muted-foreground">{open.source_note}</p>
      </Modal>}
    </>
  );
}
