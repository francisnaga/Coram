'use client';

import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarDays, Check, Clock3, Plus, ShieldCheck, X } from 'lucide-react';
import axios from 'axios';
import { diaryApi, firmsApi, mattersApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type {
  DiaryEventInput,
  DiaryEventRecord,
  DiaryEventStatus,
  DiaryEventType,
  DiarySourceType,
} from '@/types/api';

const eventTypeLabels: Record<DiaryEventType, string> = {
  hearing: 'Court hearing',
  filing_deadline: 'Filing deadline',
  appointment: 'Appointment',
  meeting: 'Meeting',
  follow_up: 'Follow-up',
  other: 'Other',
};

const sourceLabels: Record<DiarySourceType, string> = {
  court_notice: 'Court notice',
  court_portal: 'Court portal',
  email: 'Email',
  client_instruction: 'Client instruction',
  manual: 'Manual entry',
  other: 'Other',
};

const verificationLabels = {
  not_required: 'Verification not required',
  unverified: 'Unverified date',
  verified: 'Lawyer verified',
  disputed: 'Date disputed',
} as const;

const statusLabels: Record<DiaryEventStatus, string> = {
  scheduled: 'Scheduled',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const getErrorMessage = (error: unknown) => {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || 'The request could not be completed.';
  }
  return error instanceof Error ? error.message : 'The request could not be completed.';
};

const formatEventTime = (event: DiaryEventRecord) => {
  const start = new Date(event.starts_at);
  const options: Intl.DateTimeFormatOptions = event.all_day
    ? { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: event.timezone }
    : { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: event.timezone };
  const startLabel = new Intl.DateTimeFormat('en-GB', options).format(start);

  if (!event.ends_at) return event.all_day ? startLabel + ' · All day' : startLabel;
  const end = new Date(event.ends_at);
  const endOptions: Intl.DateTimeFormatOptions = event.all_day
    ? { day: '2-digit', month: 'short', year: 'numeric', timeZone: event.timezone }
    : { hour: '2-digit', minute: '2-digit', timeZone: event.timezone };
  return startLabel + ' – ' + new Intl.DateTimeFormat('en-GB', endOptions).format(end);
};

export default function DiaryPage() {
  const queryClient = useQueryClient();
  const [eventType, setEventType] = useState('all');
  const [verificationStatus, setVerificationStatus] = useState('all');
  const [eventStatus, setEventStatus] = useState('scheduled');
  const [search, setSearch] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [actionTarget, setActionTarget] = useState<DiaryEventRecord | null>(null);
  const [actionMode, setActionMode] = useState<'verify' | 'dispute' | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    eventType: 'appointment' as DiaryEventType,
    title: '',
    description: '',
    allDay: false,
    startsAt: '',
    endsAt: '',
    startDate: '',
    endDate: '',
    location: '',
    sourceType: 'manual' as DiarySourceType,
    sourceReference: '',
    sourceNote: '',
    matterId: '',
  });

  const filters = useMemo(() => ({
    search: search.trim() || undefined,
    eventType: eventType === 'all' ? undefined : eventType,
    verificationStatus: verificationStatus === 'all' ? undefined : verificationStatus,
    status: eventStatus === 'all' ? undefined : eventStatus,
  }), [search, eventType, verificationStatus, eventStatus]);

  const eventsQuery = useQuery({
    queryKey: ['diary', filters],
    queryFn: async () => (await diaryApi.list(filters)).data.data,
  });

  const firmsQuery = useQuery({
    queryKey: ['firms'],
    queryFn: async () => (await firmsApi.list()).data.data,
  });

  const mattersQuery = useQuery({
    queryKey: ['matters', { search: undefined, status: undefined }],
    queryFn: async () => (await mattersApi.list()).data.data,
  });

  const activeFirm = firmsQuery.data?.length === 1 ? firmsQuery.data[0] : undefined;
  const currentMembershipId = activeFirm?.membership.id;
  const role = activeFirm?.membership.role;
  const canVerifyLegalDates = role === 'principal' || role === 'lawyer';

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['diary'] }),
      queryClient.invalidateQueries({ queryKey: ['matters'] }),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: (payload: DiaryEventInput) => diaryApi.create(payload),
    onSuccess: async () => {
      await refresh();
      setIsCreateOpen(false);
      setFormError(null);
      setForm({
        eventType: 'appointment',
        title: '',
        description: '',
        allDay: false,
        startsAt: '',
        endsAt: '',
        startDate: '',
        endDate: '',
        location: '',
        sourceType: 'manual',
        sourceReference: '',
        sourceNote: '',
        matterId: '',
      });
    },
    onError: (error: unknown) => setFormError(getErrorMessage(error)),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; status: DiaryEventStatus }) =>
      diaryApi.update(payload.id, { status: payload.status }),
    onSuccess: refresh,
    onError: (error: unknown) => setFormError(getErrorMessage(error)),
  });

  const verifyMutation = useMutation({
    mutationFn: (payload: { id: string; note: string }) => diaryApi.verify(payload.id, payload.note),
    onSuccess: async () => {
      await refresh();
      setActionTarget(null);
      setActionMode(null);
      setActionNote('');
    },
    onError: (error: unknown) => setFormError(getErrorMessage(error)),
  });

  const disputeMutation = useMutation({
    mutationFn: (payload: { id: string; note: string }) => diaryApi.dispute(payload.id, payload.note),
    onSuccess: async () => {
      await refresh();
      setActionTarget(null);
      setActionMode(null);
      setActionNote('');
    },
    onError: (error: unknown) => setFormError(getErrorMessage(error)),
  });

  const events = eventsQuery.data ?? [];
  const matters = mattersQuery.data ?? [];

  const isLegalDateType = form.eventType === 'hearing' || form.eventType === 'filing_deadline';

  const toEventIso = (value: string, allDay: boolean) => {
    if (allDay) return new Date(value + 'T00:00:00.000Z').toISOString();
    return new Date(value).toISOString();
  };

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!form.title.trim() || (form.allDay ? !form.startDate : !form.startsAt)) {
      setFormError('Enter a title and start date/time.');
      return;
    }
    if (isLegalDateType && (!form.matterId || form.sourceNote.trim().length < 3)) {
      setFormError('A matter and source note are required for hearings and filing deadlines.');
      return;
    }

    const startsAt = toEventIso(form.allDay ? form.startDate : form.startsAt, form.allDay);
    const endsAtValue = form.allDay ? form.endDate : form.endsAt;
    const endsAt = endsAtValue ? toEventIso(endsAtValue, form.allDay) : undefined;

    createMutation.mutate({
      eventType: form.eventType,
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      startsAt,
      endsAt,
      allDay: form.allDay,
      timezone: activeFirm?.timezone || 'Africa/Lagos',
      location: form.location.trim() || undefined,
      sourceType: form.sourceType,
      sourceReference: form.sourceReference.trim() || undefined,
      sourceNote: form.sourceNote.trim() || undefined,
      matterId: form.matterId || undefined,
    });
  };

  const openAction = (target: DiaryEventRecord, mode: 'verify' | 'dispute') => {
    setFormError(null);
    setActionTarget(target);
    setActionMode(mode);
    setActionNote('');
  };

  const submitAction = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!actionTarget || !actionMode) return;
    setFormError(null);
    if (actionNote.trim().length < 3) {
      setFormError('Enter a meaningful note before continuing.');
      return;
    }
    if (actionMode === 'verify') {
      verifyMutation.mutate({ id: actionTarget.id, note: actionNote.trim() });
    } else {
      disputeMutation.mutate({ id: actionTarget.id, note: actionNote.trim() });
    }
  };

  const isActionPending = verifyMutation.isPending || disputeMutation.isPending;

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Operations</p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Court Diary</h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            Hearings, deadlines and office appointments with source notes and explicit verification.
          </p>
        </div>
        <Button onClick={() => { setFormError(null); setIsCreateOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" /> Add diary event
        </Button>
      </header>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 xl:flex-row">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search diary events"
          aria-label="Search diary events"
          className="min-w-0 flex-1"
        />
        <select aria-label="Filter by event type" value={eventType} onChange={(event) => setEventType(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
          <option value="all">All event types</option>
          {Object.entries(eventTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select aria-label="Filter by verification" value={verificationStatus} onChange={(event) => setVerificationStatus(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
          <option value="all">All verification states</option>
          <option value="unverified">Unverified</option>
          <option value="verified">Verified</option>
          <option value="disputed">Disputed</option>
          <option value="not_required">Not required</option>
        </select>
        <select aria-label="Filter by event status" value={eventStatus} onChange={(event) => setEventStatus(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
          <option value="scheduled">Scheduled</option>
          <option value="all">All statuses</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Agenda</h2>
            <p className="mt-1 text-xs text-muted-foreground">{events.length} events visible to your account · Times shown in each event&apos;s firm timezone</p>
          </div>
          <CalendarDays className="h-5 w-5 text-muted-foreground" />
        </div>

        {eventsQuery.isLoading ? (
          <div className="space-y-3 p-5" aria-label="Loading diary">
            {[0, 1, 2, 3].map((item) => <div key={item} className="h-24 animate-pulse rounded-md bg-muted/60" />)}
          </div>
        ) : eventsQuery.isError ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-foreground">Diary could not be loaded</p>
            <p className="mt-2 text-sm text-muted-foreground">{getErrorMessage(eventsQuery.error)}</p>
            <Button className="mt-4" variant="outline" onClick={() => void eventsQuery.refetch()}>Try again</Button>
          </div>
        ) : events.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <CalendarDays className="mx-auto h-8 w-8 text-muted-foreground" />
            <h3 className="mt-4 text-base font-semibold text-foreground">
              {search || eventType !== 'all' || verificationStatus !== 'all' || eventStatus !== 'scheduled'
                ? 'No matching diary events'
                : 'No upcoming diary events'}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              Record a hearing, deadline or appointment. Legal dates remain unverified until an authorised lawyer confirms the source.
            </p>
            <Button className="mt-5" onClick={() => setIsCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Add diary event
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {events.map((item) => {
              const isLegalDate = item.event_type === 'hearing' || item.event_type === 'filing_deadline';
              const isPrincipal = role === 'principal';
              const isAdministrator = role === 'administrator';
              const isAssignedOrCreator = item.assigned_to_membership_id === currentMembershipId || item.created_by_membership_id === currentMembershipId;
              const hasMatterWorkAccess = Boolean(
                isPrincipal ||
                item.matters?.matter_assignments?.some((assignment) =>
                  assignment.membership_id === currentMembershipId &&
                  !assignment.revoked_at &&
                  (assignment.access_level === 'work' || assignment.access_level === 'manage')
                )
              );
              const canManage = item.matter_id
                ? hasMatterWorkAccess
                : Boolean(isPrincipal || isAdministrator || isAssignedOrCreator);
              const canVerify = Boolean(
                canVerifyLegalDates &&
                isLegalDate &&
                item.status === 'scheduled' &&
                ['unverified', 'disputed'].includes(item.verification_status) &&
                (item.matter_id ? hasMatterWorkAccess : isPrincipal || isAssignedOrCreator)
              );
              return (
                <article key={item.id} className="space-y-3 px-5 py-4 transition-colors hover:bg-muted/10">
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{eventTypeLabels[item.event_type]}</span>
                        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-foreground">{statusLabels[item.status]}</span>
                        {item.verification_status === 'verified' ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-foreground"><ShieldCheck className="h-3 w-3" /> Verified</span>
                        ) : item.verification_status === 'unverified' ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/5 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300"><AlertTriangle className="h-3 w-3" /> Unverified</span>
                        ) : item.verification_status === 'disputed' ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/5 px-2 py-0.5 text-[11px] font-medium text-destructive"><AlertTriangle className="h-3 w-3" /> Disputed</span>
                        ) : item.verification_status === 'not_required' ? (
                          <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">{verificationLabels[item.verification_status]}</span>
                        ) : null}
                      </div>
                      <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5"><Clock3 className="h-4 w-4" /> {formatEventTime(item)}</span>
                        {item.location && <span>{item.location}</span>}
                      </p>
                      {item.description && <p className="max-w-3xl whitespace-pre-wrap text-sm leading-5 text-muted-foreground">{item.description}</p>}
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        {item.matters && <Link href={'/dashboard/matters/' + item.matters.id} className="font-medium text-primary hover:underline">{item.matters.reference} · {item.matters.title}</Link>}
                        <span>Source: {sourceLabels[item.source_type]}</span>
                        {item.source_reference && <span>Ref: {item.source_reference}</span>}
                      </div>
                      {isLegalDate && item.verification_status !== 'verified' && (
                        <p className="flex items-start gap-2 text-xs leading-5 text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          {item.verification_status === 'disputed'
                            ? 'This date is disputed. Do not rely on it as verified.'
                            : 'This date has not been verified by an authorised lawyer.'}
                        </p>
                      )}
                      {item.source_note && <p className="text-xs leading-5 text-muted-foreground">Source note: {item.source_note}</p>}
                      {item.verification_note && <p className="text-xs leading-5 text-muted-foreground">Verification note: {item.verification_note}</p>}
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-2">
                      {canVerify && (
                        <Button size="sm" variant="outline" onClick={() => openAction(item, 'verify')}>{item.verification_status === 'disputed' ? 'Resolve & verify' : 'Verify date'}</Button>
                      )}
                      {canVerify && (
                        <Button size="sm" variant="outline" onClick={() => openAction(item, 'dispute')}>Dispute</Button>
                      )}
                      {canManage && item.status === 'scheduled' && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => updateMutation.mutate({ id: item.id, status: 'completed' })} disabled={updateMutation.isPending}>Complete</Button>
                          <Button size="sm" variant="ghost" onClick={() => updateMutation.mutate({ id: item.id, status: 'cancelled' })} disabled={updateMutation.isPending}>Cancel</Button>
                        </>
                      )}
                    </div>
                  </div>
                  {item.verification_status === 'verified' && item.verified_at && (
                    <p className="text-[11px] text-muted-foreground">Verified {new Date(item.verified_at).toLocaleString('en-GB', { timeZone: item.timezone })}</p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {formError && !isCreateOpen && !actionTarget && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}

      {isCreateOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-4 py-8 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="create-diary-title" className="max-h-full w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-start justify-between border-b border-border px-6 py-5">
              <div>
                <h2 id="create-diary-title" className="text-xl font-semibold text-foreground">Add diary event</h2>
                <p className="mt-1 text-sm text-muted-foreground">Hearings and filing deadlines require a matter and source note.</p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close" onClick={() => setIsCreateOpen(false)}><X className="h-4 w-4" /></Button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4 px-6 py-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="diary-type" className="text-sm font-medium text-foreground">Event type</label>
                  <select id="diary-type" value={form.eventType} onChange={(event) => setForm((current) => ({ ...current, eventType: event.target.value as DiaryEventType }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                    {Object.entries(eventTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <label htmlFor="diary-source" className="text-sm font-medium text-foreground">Source type</label>
                  <select id="diary-source" value={form.sourceType} onChange={(event) => setForm((current) => ({ ...current, sourceType: event.target.value as DiarySourceType }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                    {Object.entries(sourceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>
              </div>
              <div className="space-y-2">
                <label htmlFor="diary-title" className="text-sm font-medium text-foreground">Title</label>
                <Input id="diary-title" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} minLength={3} maxLength={180} required autoFocus />
              </div>

              <label className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={form.allDay} onChange={(event) => setForm((current) => ({ ...current, allDay: event.target.checked }))} className="h-4 w-4 rounded border-input" />
                All-day event
              </label>

              {form.allDay ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label htmlFor="diary-start-date" className="text-sm font-medium text-foreground">Start date</label>
                    <Input id="diary-start-date" type="date" value={form.startDate} onChange={(event) => setForm((current) => ({ ...current, startDate: event.target.value }))} required />
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="diary-end-date" className="text-sm font-medium text-foreground">End date <span className="font-normal text-muted-foreground">(optional)</span></label>
                    <Input id="diary-end-date" type="date" min={form.startDate || undefined} value={form.endDate} onChange={(event) => setForm((current) => ({ ...current, endDate: event.target.value }))} />
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label htmlFor="diary-start-time" className="text-sm font-medium text-foreground">Start date and time</label>
                    <Input id="diary-start-time" type="datetime-local" value={form.startsAt} onChange={(event) => setForm((current) => ({ ...current, startsAt: event.target.value }))} required />
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="diary-end-time" className="text-sm font-medium text-foreground">End date and time <span className="font-normal text-muted-foreground">(optional)</span></label>
                    <Input id="diary-end-time" type="datetime-local" min={form.startsAt || undefined} value={form.endsAt} onChange={(event) => setForm((current) => ({ ...current, endsAt: event.target.value }))} />
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="diary-matter" className="text-sm font-medium text-foreground">Related matter {isLegalDateType && <span className="text-destructive">*</span>}</label>
                  <select id="diary-matter" value={form.matterId} onChange={(event) => setForm((current) => ({ ...current, matterId: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                    <option value="">Unlinked event</option>
                    {matters.map((matter) => <option key={matter.id} value={matter.id}>{matter.reference} · {matter.title}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <label htmlFor="diary-location" className="text-sm font-medium text-foreground">Location <span className="font-normal text-muted-foreground">(optional)</span></label>
                  <Input id="diary-location" value={form.location} onChange={(event) => setForm((current) => ({ ...current, location: event.target.value }))} maxLength={240} placeholder="Courtroom, office or address" />
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="diary-source-reference" className="text-sm font-medium text-foreground">Source reference <span className="font-normal text-muted-foreground">(optional)</span></label>
                <Input id="diary-source-reference" value={form.sourceReference} onChange={(event) => setForm((current) => ({ ...current, sourceReference: event.target.value }))} maxLength={240} placeholder="Notice reference, email subject or file reference" />
              </div>

              <div className="space-y-2">
                <label htmlFor="diary-source-note" className="text-sm font-medium text-foreground">Source note {isLegalDateType && <span className="text-destructive">*</span>}</label>
                <Textarea id="diary-source-note" rows={3} value={form.sourceNote} onChange={(event) => setForm((current) => ({ ...current, sourceNote: event.target.value }))} maxLength={2000} placeholder="Where did this date come from? Record what was checked." />
              </div>

              <div className="space-y-2">
                <label htmlFor="diary-description" className="text-sm font-medium text-foreground">Description <span className="font-normal text-muted-foreground">(optional)</span></label>
                <Textarea id="diary-description" rows={3} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} maxLength={5000} />
              </div>

              <p className="text-xs text-muted-foreground">Timezone: {activeFirm?.timezone || 'Africa/Lagos'}. Legal dates are created unverified and require explicit lawyer confirmation.</p>
              {mattersQuery.isError && <p className="text-xs text-muted-foreground">Matter list unavailable; ordinary appointments can still be created.</p>}
              {formError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}
              <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)} disabled={createMutation.isPending}>Cancel</Button>
                <Button type="submit" disabled={createMutation.isPending}>{createMutation.isPending ? 'Saving…' : 'Save event'}</Button>
              </div>
            </form>
          </section>
        </div>
      )}

      {actionTarget && actionMode && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-4 py-8 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="diary-action-title" className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl">
            <div className="border-b border-border px-6 py-5">
              <h2 id="diary-action-title" className="text-lg font-semibold text-foreground">
                {actionMode === 'verify' ? 'Verify legal date' : 'Dispute legal date'}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{actionTarget.title}</p>
            </div>
            <form onSubmit={submitAction} className="space-y-4 px-6 py-5">
              <div className="rounded-lg border border-border bg-muted/30 px-3 py-3 text-xs leading-5 text-muted-foreground">
                {actionMode === 'verify'
                  ? 'Confirm that you checked the source and that the recorded date is correct. For a disputed date, explain why the conflict has been resolved. Your account and the verification time will be recorded.'
                  : 'Record why the date is disputed. The event will no longer be displayed as verified.'}
              </div>
              <div className="space-y-2">
                <label htmlFor="diary-verification-note" className="text-sm font-medium text-foreground">Note</label>
                <Textarea id="diary-verification-note" rows={4} value={actionNote} onChange={(event) => setActionNote(event.target.value)} minLength={3} maxLength={2000} required autoFocus placeholder={actionMode === 'verify' ? 'I checked the date against the signed court notice…' : 'The registry has issued a conflicting date…'} />
              </div>
              {formError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}
              <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => { setActionTarget(null); setActionMode(null); }} disabled={isActionPending}>Cancel</Button>
                <Button type="submit" disabled={isActionPending}>
                  {isActionPending ? 'Saving…' : actionMode === 'verify' ? <><Check className="mr-2 h-4 w-4" /> Verify date</> : 'Mark disputed'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
