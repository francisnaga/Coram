'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CalendarPlus, ChevronRight, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Badge, ConfirmDialog, FormDialog, toOptions, type Confirmation, type Field, type FormValues } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { diaryApi } from '@/lib/api';
import { buildGoogleCalendarUrl, downloadIcs } from '@/lib/calendar';
import { dayKey, formatDate, formatDateTime, formatTime, fromLocalInput, toLocalInput } from '@/lib/format';
import { useMatterOptions, useMembers, useRefresh, useWorkspace } from '@/lib/workspace';
import type { DiaryEventRecord, DiaryEventType, DiarySourceType } from '@/types/api';

export const eventTypeLabels: Record<DiaryEventType, string> = {
  hearing: 'Court hearing', filing_deadline: 'Filing deadline', appointment: 'Appointment',
  meeting: 'Meeting', follow_up: 'Follow-up', other: 'Other',
};
const sourceLabels: Record<DiarySourceType, string> = {
  court_notice: 'Court notice', court_portal: 'Court portal', email: 'Email',
  client_instruction: 'Client instruction', manual: 'Manual entry', other: 'Other',
};
export const isLegalDate = (type: string) => type === 'hearing' || type === 'filing_deadline';

export function DiaryDialog({ event, matterId, initialDay, onClose }: { initialDay?: string; event?: DiaryEventRecord; matterId?: string; onClose: () => void }) {
  const { timezone, membershipId } = useWorkspace();
  const zone = event?.timezone ?? timezone;
  const matters = useMatterOptions();
  const members = useMembers();
  const refresh = useRefresh();
  const toast = useToast();
  const timed = (values: FormValues) => values.allDay !== 'yes';
  const legal = (values: FormValues) => isLegalDate(values.eventType!);

  const fields: Field[] = [
    ...(!event ? [{ name: 'eventType', label: 'Type', type: 'select' as const, required: true, options: toOptions(eventTypeLabels) }] : []),
    { name: 'title', label: 'Title', required: true, minLength: 3, maxLength: 180 },
    ...(!event && !matterId ? [{ name: 'matterId', label: 'Matter', type: 'select' as const, hint: 'Optional. Link to a matter when ready.', options: [{ value: '', label: 'No matter' }, ...(matters.data ?? [])] }] : []),
    { name: 'allDay', label: 'All day', type: 'checkbox' },
    { name: 'startDate', label: 'Date', type: 'date', required: true },
    { more: true, name: 'endDate', label: 'End date', type: 'date', show: (values) => !timed(values) },
    { name: 'startTime', label: 'Start time', type: 'time', required: true, show: timed, hint: `Times are in ${zone}.` },
    { more: true, name: 'endsAt', label: 'Ends', type: 'datetime-local', show: timed },
    { name: 'location', label: 'Location', maxLength: 240, placeholder: 'Courtroom, office or address' },
    ...(!event ? [
      { more: true, name: 'sourceType', label: 'Source', type: 'select' as const, required: true, options: toOptions(sourceLabels) },
      { name: 'assignee', label: 'Responsible', type: 'select' as const, required: true, options: members.optionsWith(null, membershipId) },
    ] : []),
    { more: true, name: 'sourceReference', label: 'Source reference', maxLength: 240 },
    { name: 'sourceNote', label: 'Source note', type: 'textarea', maxLength: 2000, placeholder: 'Where did this date come from?', hint: 'Required for hearings and filing deadlines.' },
    { more: true, name: 'description', label: 'Description', type: 'textarea', maxLength: 5000 },
  ];

  const start = toLocalInput(event?.starts_at, zone);
  const end = toLocalInput(event?.ends_at, zone);
  const initial: FormValues = {
    eventType: event?.event_type ?? 'appointment', title: event?.title ?? '', matterId: '',
    allDay: event?.all_day ? 'yes' : '', startDate: start.slice(0, 10) || initialDay || '', endDate: end.slice(0, 10), startTime: event?.all_day ? '' : start.slice(11), endsAt: end,
    location: event?.location ?? '', sourceType: 'manual', assignee: membershipId,
    sourceReference: event?.source_reference ?? '', sourceNote: event?.source_note ?? '', description: event?.description ?? '',
  };

  const save = async (values: FormValues, confirmed: boolean) => {
    const allDay = values.allDay === 'yes';
    const startValue = allDay ? values.startDate : values.startDate + 'T' + values.startTime;
    const endValue = allDay ? values.endDate : values.endsAt;
    const startsAt = fromLocalInput(startValue!, zone);
    const endsAt = endValue ? fromLocalInput(endValue, zone) : undefined;
    const linked = matterId || values.matterId || undefined;
    if (!event && legal(values) && (values.sourceNote ?? '').trim().length < 3) {
      throw new Error('A source note is required for hearings and filing deadlines.');
    }
    if (event) {
      await diaryApi.update(event.id, {
        title: values.title, startsAt, endsAt: endsAt ?? (event.ends_at ? null : undefined), allDay, location: values.location, description: values.description,
        sourceReference: values.sourceReference, sourceNote: values.sourceNote,
      });
    } else {
      await diaryApi.create({
        eventType: values.eventType as DiaryEventType, title: values.title!, startsAt, endsAt, allDay, timezone: zone,
        matterId: linked, assignedToMembershipId: values.assignee, sourceType: values.sourceType as DiarySourceType,
        location: values.location || undefined, description: values.description || undefined,
        sourceReference: values.sourceReference || undefined, sourceNote: values.sourceNote || undefined, confirmed,
      });
    }
    await refresh();
    toast(event ? 'Diary event updated.' : 'Diary event added.');
  };

  return (
    <FormDialog
      title={event ? 'Edit diary event' : 'Add diary event'}
      description={event && isLegalDate(event.event_type) ? 'Changing the title, date or place removes lawyer verification.' : 'Hearings and filing deadlines stay unverified until a lawyer confirms them.'}
      fields={fields} initial={initial} submitLabel={event ? 'Save changes' : 'Save event'} onSubmit={save} onClose={onClose}
    />
  );
}

/** "Today", "Tomorrow", then "Mon 28 Dec". */
function dayHeading(value: string, timeZone: string) {
  const key = dayKey(value, timeZone);
  if (key === dayKey(new Date(), timeZone)) return 'Today';
  if (Date.parse(key) - Date.parse(dayKey(new Date(), timeZone)) === 86400000) return 'Tomorrow';
  const year = key.slice(0, 4) === dayKey(new Date(), timeZone).slice(0, 4) ? undefined : 'numeric';
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year, timeZone }).format(new Date(value));
}

export function EventList({ events, days = true }: { events: DiaryEventRecord[]; days?: boolean }) {
  const { role, membershipId, timezone } = useWorkspace();
  const members = useMembers();
  const refresh = useRefresh();
  const toast = useToast();
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<DiaryEventRecord | null>(null);
  const [review, setReview] = useState<{ event: DiaryEventRecord; mode: 'verify' | 'dispute' } | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [adjourning, setAdjourning] = useState<DiaryEventRecord | null>(null);

  // These only decide which buttons to show; the database enforces the rules.
  const canManage = (event: DiaryEventRecord) => event.matter_id
    ? role === 'principal' || Boolean(event.matters?.matter_assignments?.some((item) => item.membership_id === membershipId && !item.revoked_at && item.access_level !== 'read'))
    : role === 'principal' || role === 'administrator' || event.assigned_to_membership_id === membershipId || event.created_by_membership_id === membershipId;
  const canVerify = (event: DiaryEventRecord) => (role === 'principal' || role === 'lawyer') && canManage(event)
    && isLegalDate(event.event_type) && event.status === 'scheduled' && event.verification_status !== 'verified';

  const setStatus = (event: DiaryEventRecord, status: 'completed' | 'cancelled') => setConfirmation({
    title: status === 'completed' ? 'Mark as completed?' : 'Cancel this event?',
    body: event.title,
    label: status === 'completed' ? 'Mark completed' : 'Cancel event',
    run: async () => { await diaryApi.update(event.id, { status }); await refresh(); toast(`Event ${status}.`); },
  });

  /** One sheet at a time: close the details before opening the next step. */
  const then = (next: () => void) => { setOpenId(null); next(); };

  const when = (event: DiaryEventRecord) => {
    const day = formatDate(event.starts_at, event.timezone);
    if (event.all_day) return `${day}, all day`;
    const end = event.ends_at
      ? ` to ${dayKey(event.starts_at, event.timezone) === dayKey(event.ends_at, event.timezone) ? formatTime(event.ends_at, event.timezone) : formatDateTime(event.ends_at, event.timezone)}`
      : '';
    return `${day}, ${formatTime(event.starts_at, event.timezone)}${end}${event.timezone !== timezone ? ` (${event.timezone})` : ''}`;
  };

  const open = events.find((event) => event.id === openId);
  const calEvent = open && {
    id: open.id, title: open.title, startsAt: open.starts_at, endsAt: open.ends_at, allDay: open.all_day,
    location: open.location, description: open.description || open.source_note, matterReference: open.matters?.reference,
  };
  const googleUrl = calEvent ? buildGoogleCalendarUrl(calEvent) : null;

  return (
    <>
      <EventRows events={events} days={days} timezone={timezone} onOpen={event => setOpenId(event.id)} />

      {open && calEvent && (
        <Modal open onClose={() => setOpenId(null)} title={open.title}>
          <div className="mb-4 flex flex-wrap gap-2"><Badge>{eventTypeLabels[open.event_type]}</Badge><Verification event={open} /></div>
          <dl className="grid grid-cols-[5rem_minmax(0,1fr)] wrap-anywhere gap-x-3 gap-y-2 text-sm [&_dt]:text-muted-foreground">
            <dt>When</dt><dd>{when(open)}</dd>
            <dt>Source</dt><dd>{sourceLabels[open.source_type]}{open.source_reference && ' / ' + open.source_reference}</dd>
            {open.location && <><dt>Location</dt><dd>{open.location}</dd></>}
            {open.matters && <><dt>Matter</dt><dd><Link className="text-brass underline" href={`/dashboard/matters/${open.matters.id}`}>{open.matters.title ? `${open.matters.title} (${open.matters.reference})` : open.matters.reference}</Link></dd></>}
            <dt>Responsible</dt><dd>{members.name(open.assigned_to_membership_id)}</dd>
            {open.source_note && <><dt>Source note</dt><dd>{open.source_note}</dd></>}
            {open.description && <><dt>Notes</dt><dd className="whitespace-pre-wrap">{open.description}</dd></>}
            {open.status !== 'scheduled' && <><dt>Status</dt><dd>{open.status === 'completed' ? 'Completed' : 'Cancelled'}</dd></>}
            {open.verification_status === 'verified' && <><dt>Verified</dt><dd>{members.name(open.verified_by_membership_id)}, {formatDateTime(open.verified_at, timezone)}. {open.verification_note}</dd></>}
            {open.verification_status === 'unverified' && <><dt>Verified</dt><dd className="text-warning">Not yet</dd></>}
            {open.verification_status === 'disputed' && <><dt>Disputed</dt><dd className="text-destructive">{open.verification_note}</dd></>}
          </dl>
          <div className="mt-5 grid grid-cols-2 gap-2 max-[420px]:grid-cols-1 max-[420px]:[&>*]:col-span-1">
            {canVerify(open) && <Button className="col-span-2" onClick={() => then(() => setReview({ event: open, mode: 'verify' }))}>Verify date</Button>}
            {open.status === 'scheduled' && (
              <>
                {googleUrl && (
                  <Button asChild variant="outline">
                    <a href={googleUrl} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Google Calendar</a>
                  </Button>
                )}
                <Button variant="outline" onClick={() => downloadIcs([calEvent], `${open.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'event'}.ics`)}>
                  <CalendarPlus aria-hidden="true" />Phone calendar
                </Button>
              </>
            )}
            {canManage(open) && open.status === 'scheduled' && (
              <>
                {open.event_type === 'hearing' && <Button className="col-span-2" variant={canVerify(open) ? 'outline' : 'default'} onClick={() => then(() => setAdjourning(open))}>Adjourn</Button>}
                <Button variant="outline" onClick={() => then(() => setEditing(open))}>Edit</Button>
                <Button variant="outline" onClick={() => then(() => setStatus(open, 'completed'))}>Mark completed</Button>
                {canVerify(open) && open.verification_status !== 'disputed' && <Button variant="outline" onClick={() => then(() => setReview({ event: open, mode: 'dispute' }))}>Dispute date</Button>}
                <Button variant="ghost" className="text-destructive" onClick={() => then(() => setStatus(open, 'cancelled'))}>Cancel event</Button>
              </>
            )}
          </div>
        </Modal>
      )}

      {adjourning && (
        <FormDialog
          title="Adjourn"
          description={`${adjourning.title}, ${formatDateTime(adjourning.starts_at, adjourning.timezone)}`}
          fields={[
            { name: 'outcome', label: 'What happened in court?', type: 'textarea', required: true, minLength: 3, maxLength: 1500 },
            { name: 'next', label: 'Next date and time', type: 'datetime-local', required: true, hint: `Times are in ${adjourning.timezone}.` },
          ]}
          initial={{ outcome: '', next: '' }}
          submitLabel="Adjourn"
          onSubmit={async (values, confirmed) => {
            await diaryApi.adjourn(adjourning.id, { startsAt: fromLocalInput(values.next!, adjourning.timezone), allDay: false, outcome: values.outcome!, confirmed });
            await refresh();
            toast('Adjourned. The new date is in the diary.');
          }}
          onClose={() => setAdjourning(null)}
        />
      )}
      {editing && <DiaryDialog event={editing} onClose={() => setEditing(null)} />}
      {review && (
        <FormDialog
          title={review.mode === 'verify' ? 'Verify date' : 'Dispute date'}
          description={`${review.event.title}, ${formatDateTime(review.event.starts_at, review.event.timezone)}`}
          fields={[{ name: 'note', label: review.mode === 'verify' ? 'What did you check?' : 'Why is it disputed?', type: 'textarea', required: true, minLength: 3, maxLength: 2000 }]}
          initial={{ note: '' }}
          submitLabel={review.mode === 'verify' ? 'Verify date' : 'Record dispute'}
          onSubmit={async (values) => {
            await diaryApi[review.mode](review.event.id, values.note!);
            await refresh();
            toast(review.mode === 'verify' ? 'Date verified.' : 'Dispute recorded.');
          }}
          onClose={() => setReview(null)}
        />
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}

function Verification({ event }: { event: DiaryEventRecord }) {
  if (event.status !== 'scheduled') return <Badge>{event.status === 'completed' ? 'Completed' : 'Cancelled'}</Badge>;
  if (event.verification_status === 'verified') return <Badge tone="success">Verified</Badge>;
  if (event.verification_status === 'unverified') return <Badge tone="warning">Unverified</Badge>;
  if (event.verification_status === 'disputed') return <Badge tone="danger">Disputed</Badge>;
  return null;
}

export function EventRows({ events, timezone, days, onOpen }: {
  events: DiaryEventRecord[];
  timezone: string;
  days: boolean;
  onOpen: (event: DiaryEventRecord) => void;
}) {
  return (
    <ul className="divide-y divide-border">
      {events.map((event, index) => {
        const heading = days ? dayHeading(event.starts_at, timezone) : '';
        const newDay = days && (index === 0 || dayHeading(events[index - 1]!.starts_at, timezone) !== heading);
        const off = event.status !== 'scheduled';
        return (
          <li key={event.id}>
            {newDay && <h3 className="border-b border-border bg-muted/60 px-4 py-1.5 text-xs font-semibold">{heading}</h3>}
            <button type="button" aria-haspopup="dialog" onClick={() => onOpen(event)} className="flex w-full items-center gap-3 px-4 py-4 text-left focus-visible:-outline-offset-2 hover:bg-muted/50 active:bg-muted">
              <span className="w-14 shrink-0 self-start text-sm font-semibold">{event.all_day ? 'All day' : formatTime(event.starts_at, timezone)}</span>
              <span className="min-w-0 flex-1 space-y-1.5">
                <span className={`block text-sm font-semibold break-words ${off ? 'text-muted-foreground line-through' : ''}`}>{event.title}</span>
                <span className="block text-xs text-muted-foreground break-words">{[event.matters?.title, event.location].filter(Boolean).join(', ')}</span>
                <span className="flex flex-wrap gap-1.5">
                  <Badge>{eventTypeLabels[event.event_type]}</Badge>
                  <Verification event={event} />
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
