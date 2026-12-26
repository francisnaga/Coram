'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CalendarPlus, ChevronRight, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { ConfirmDialog, FormDialog, toOptions, type Confirmation, type Field, type FormValues } from '@/components/ui/kit';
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

export function DiaryDialog({ event, matterId, onClose }: { event?: DiaryEventRecord; matterId?: string; onClose: () => void }) {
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
    { name: 'startDate', label: 'Date', type: 'date', required: true, show: (values) => !timed(values) },
    { name: 'endDate', label: 'End date', type: 'date', show: (values) => !timed(values) },
    { name: 'startsAt', label: 'Starts', type: 'datetime-local', required: true, show: timed, hint: `Times are in ${zone}.` },
    { name: 'endsAt', label: 'Ends', type: 'datetime-local', show: timed },
    { name: 'location', label: 'Location', maxLength: 240, placeholder: 'Courtroom, office or address' },
    ...(!event ? [
      { name: 'sourceType', label: 'Source', type: 'select' as const, required: true, options: toOptions(sourceLabels) },
      { name: 'assignee', label: 'Responsible', type: 'select' as const, required: true, options: members.optionsWith(null, membershipId) },
    ] : []),
    { name: 'sourceReference', label: 'Source reference', maxLength: 240 },
    { name: 'sourceNote', label: 'Source note', type: 'textarea', maxLength: 2000, placeholder: 'Where did this date come from?', hint: 'Required for hearings and filing deadlines.' },
    { name: 'description', label: 'Description', type: 'textarea', maxLength: 5000 },
  ];

  const start = toLocalInput(event?.starts_at, zone);
  const end = toLocalInput(event?.ends_at, zone);
  const initial: FormValues = {
    eventType: event?.event_type ?? 'appointment', title: event?.title ?? '', matterId: '',
    allDay: event?.all_day ? 'yes' : '', startDate: start.slice(0, 10), endDate: end.slice(0, 10), startsAt: start, endsAt: end,
    location: event?.location ?? '', sourceType: 'manual', assignee: membershipId,
    sourceReference: event?.source_reference ?? '', sourceNote: event?.source_note ?? '', description: event?.description ?? '',
  };

  const save = async (values: FormValues) => {
    const allDay = values.allDay === 'yes';
    const startValue = allDay ? values.startDate : values.startsAt;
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
        sourceReference: values.sourceReference || undefined, sourceNote: values.sourceNote || undefined,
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
  if (key === dayKey(new Date(Date.now() + 86_400_000), timeZone)) return 'Tomorrow';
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
      <ul className="divide-y divide-border">
        {events.map((event, index) => {
          const heading = days ? dayHeading(event.starts_at, event.timezone) : '';
          const newDay = days && (index === 0 || dayHeading(events[index - 1]!.starts_at, events[index - 1]!.timezone) !== heading);
          const off = event.status !== 'scheduled';
          return (
            <li key={event.id}>
              {newDay && <h3 className="border-b border-border bg-muted/60 px-4 py-1.5 text-xs font-semibold">{heading}</h3>}
              <button type="button" onClick={() => setOpenId(event.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50 active:bg-muted">
                <span className="w-12 shrink-0 self-start text-sm font-semibold">{event.all_day ? 'All day' : formatTime(event.starts_at, event.timezone)}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm font-semibold break-words ${off ? 'text-muted-foreground line-through' : ''}`}>{event.title}</span>
                  <span className="block text-xs text-muted-foreground break-words">{event.location || eventTypeLabels[event.event_type]}</span>
                  {!off && event.verification_status === 'unverified' && <span className="block text-xs text-warning">Date not verified</span>}
                  {!off && event.verification_status === 'disputed' && <span className="block text-xs text-destructive">Date disputed</span>}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>

      {open && calEvent && (
        <Modal open onClose={() => setOpenId(null)} title={open.title}>
          <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2 text-sm [&_dt]:text-muted-foreground">
            <dt>When</dt><dd>{when(open)}</dd>
            <dt>Type</dt><dd>{eventTypeLabels[open.event_type]}</dd>
            {open.location && <><dt>Location</dt><dd>{open.location}</dd></>}
            {open.matters && <><dt>Matter</dt><dd><Link className="text-brass underline" href={`/dashboard/matters/${open.matters.id}`}>{open.matters.reference}</Link></dd></>}
            <dt>Responsible</dt><dd>{members.name(open.assigned_to_membership_id)}</dd>
            {open.source_note && <><dt>Source</dt><dd>{open.source_note}</dd></>}
            {open.description && <><dt>Notes</dt><dd className="whitespace-pre-wrap">{open.description}</dd></>}
            {open.status !== 'scheduled' && <><dt>Status</dt><dd>{open.status === 'completed' ? 'Completed' : 'Cancelled'}</dd></>}
            {open.verification_status === 'verified' && <><dt>Verified</dt><dd>{members.name(open.verified_by_membership_id)}, {formatDateTime(open.verified_at, timezone)}. {open.verification_note}</dd></>}
            {open.verification_status === 'unverified' && <><dt>Verified</dt><dd className="text-warning">Not yet</dd></>}
            {open.verification_status === 'disputed' && <><dt>Disputed</dt><dd className="text-destructive">{open.verification_note}</dd></>}
          </dl>
          <div className="mt-5 grid grid-cols-2 gap-2">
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
                {open.event_type === 'hearing' && <Button variant="outline" className="col-span-2" onClick={() => then(() => setAdjourning(open))}>Adjourn</Button>}
                <Button variant="outline" onClick={() => then(() => setEditing(open))}>Edit</Button>
                <Button variant="outline" onClick={() => then(() => setStatus(open, 'completed'))}>Mark completed</Button>
                {canVerify(open) && open.verification_status !== 'disputed' && <Button variant="outline" onClick={() => then(() => setReview({ event: open, mode: 'dispute' }))}>Dispute date</Button>}
                <Button variant="ghost" className="text-destructive" onClick={() => then(() => setStatus(open, 'cancelled'))}>Cancel event</Button>
              </>
            )}
          </div>
        </Modal>
      )}

      {editing && <DiaryDialog event={editing} onClose={() => setEditing(null)} />}
      {adjourning && (
        <FormDialog
          title="Adjourn hearing"
          description={`${adjourning.title}, ${formatDateTime(adjourning.starts_at, adjourning.timezone)}`}
          fields={[
            { name: 'outcome', label: 'What happened today?', type: 'textarea', required: true, minLength: 3, maxLength: 1000 },
            { name: 'next', label: 'Next date and time', type: 'datetime-local', required: true },
          ]}
          initial={{ outcome: '', next: '' }}
          submitLabel="Save next date"
          onSubmit={async (values) => {
            const record = `Adjourned from ${formatDate(adjourning.starts_at, adjourning.timezone)}: ${values.outcome}`;
            // The new date is saved first, so a failure never leaves the matter without one.
            await diaryApi.create({
              eventType: 'hearing', title: adjourning.title, startsAt: fromLocalInput(values.next!, adjourning.timezone)!, allDay: false,
              timezone: adjourning.timezone, location: adjourning.location || undefined, matterId: adjourning.matter_id || undefined,
              assignedToMembershipId: adjourning.assigned_to_membership_id, sourceType: 'other', sourceNote: record,
            });
            await diaryApi.update(adjourning.id, { status: 'completed', description: [adjourning.description, record].filter(Boolean).join('\n') });
            await refresh();
          }}
          onClose={() => setAdjourning(null)}
        />
      )}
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
