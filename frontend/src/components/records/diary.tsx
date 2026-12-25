'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, CalendarPlus, ExternalLink, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, ConfirmDialog, FormDialog, toOptions, type Confirmation, type Field, type FormValues } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { diaryApi } from '@/lib/api';
import { buildGoogleCalendarUrl, downloadIcs } from '@/lib/calendar';
import { dayKey, formatDateTime, formatTime, fromLocalInput, toLocalInput } from '@/lib/format';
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

export function EventList({ events }: { events: DiaryEventRecord[] }) {
  const { role, membershipId, timezone } = useWorkspace();
  const members = useMembers();
  const refresh = useRefresh();
  const toast = useToast();
  const [editing, setEditing] = useState<DiaryEventRecord | null>(null);
  const [review, setReview] = useState<{ event: DiaryEventRecord; mode: 'verify' | 'dispute' } | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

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

  return (
    <>
      <ul className="@container divide-y divide-border">
        {events.map((event) => (
          <li key={event.id} className="flex flex-col gap-3 px-4 py-3 @2xl:flex-row @2xl:items-start @2xl:justify-between">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold">{event.title}</p>
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>
                  {event.all_day ? `${formatDateTime(event.starts_at, event.timezone).split(',')[0]} · All day` : formatDateTime(event.starts_at, event.timezone)}
                  {!event.all_day && event.ends_at && ` – ${dayKey(event.starts_at, event.timezone) === dayKey(event.ends_at, event.timezone) ? formatTime(event.ends_at, event.timezone) : formatDateTime(event.ends_at, event.timezone)}`}
                  {event.timezone !== timezone && ` (${event.timezone})`}
                </span>
                {event.location && <span>{event.location}</span>}
              </p>
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>{eventTypeLabels[event.event_type]}</span>
                {event.status !== 'scheduled' && <Badge>{event.status === 'completed' ? 'Completed' : 'Cancelled'}</Badge>}
                {event.verification_status === 'verified' && <Badge tone="success"><ShieldCheck className="h-3 w-3" /> Verified</Badge>}
                {event.verification_status === 'unverified' && <Badge tone="warning"><AlertTriangle className="h-3 w-3" /> Unverified date</Badge>}
                {event.verification_status === 'disputed' && <Badge tone="danger"><AlertTriangle className="h-3 w-3" /> Disputed date</Badge>}
                <span>{members.name(event.assigned_to_membership_id)}</span>
                {event.matters && <Link className="text-brass hover:underline" href={`/dashboard/matters/${event.matters.id}`}>{event.matters.reference}</Link>}
              </p>
              {event.source_note && <p className="text-xs text-muted-foreground">{event.source_note}</p>}
              {event.verification_status === 'verified' && (
                <p className="text-xs text-muted-foreground">Verified by {members.name(event.verified_by_membership_id)} on {formatDateTime(event.verified_at, timezone)}: {event.verification_note}</p>
              )}
              {event.verification_status === 'disputed' && event.verification_note && <p className="text-xs text-destructive">Dispute: {event.verification_note}</p>}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {event.status === 'scheduled' && (() => {
                const calEvent = {
                  id: event.id,
                  title: event.title,
                  startsAt: event.starts_at,
                  endsAt: event.ends_at,
                  allDay: event.all_day,
                  location: event.location,
                  description: event.description || event.source_note,
                  matterReference: event.matters?.reference,
                };
                const googleUrl = buildGoogleCalendarUrl(calEvent);
                return (
                  <details className="text-sm">
<summary className="cursor-pointer py-1.5 text-muted-foreground">Add to calendar</summary>
<div className="flex gap-2 pt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => downloadIcs([calEvent], `${event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'event'}.ics`)}
                      aria-label={`Download ${event.title} for calendar`}
                    >
                      <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      .ics
                    </Button>
                    {googleUrl && (
                      <Button asChild size="sm" variant="ghost">
                        <a href={googleUrl} target="_blank" rel="noopener noreferrer" aria-label={`Add ${event.title} to Google Calendar`}>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          Google
                        </a>
                      </Button>
                    )}
                  </div>
</details>
                );
              })()}
              {canVerify(event) && <Button size="sm" onClick={() => setReview({ event, mode: 'verify' })}>Verify</Button>}
              <details className="text-sm">
<summary className="cursor-pointer py-1.5 text-muted-foreground">More</summary>
<div className="flex flex-wrap gap-2 pt-2">
{canVerify(event) && event.verification_status !== 'disputed' && <Button size="sm" variant="outline" onClick={() => setReview({ event, mode: 'dispute' })}>Dispute</Button>}
              {canManage(event) && event.status === 'scheduled' && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setEditing(event)}>Edit</Button>
                  <Button size="sm" variant="outline" onClick={() => setStatus(event, 'completed')}>Done</Button>
                  <Button size="sm" variant="ghost" onClick={() => setStatus(event, 'cancelled')}>Cancel</Button>
                </>
              )}
</div>
</details>
            </div>
          </li>
        ))}
      </ul>
      {editing && <DiaryDialog event={editing} onClose={() => setEditing(null)} />}
      {review && (
        <FormDialog
          title={review.mode === 'verify' ? 'Verify date' : 'Dispute date'}
          description={`${review.event.title} · ${formatDateTime(review.event.starts_at, review.event.timezone)}`}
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
