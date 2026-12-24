'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Check,
  Clock3,
  FileText,
  LockKeyhole,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { clientsApi, diaryApi, mattersApi, tasksApi, workItemsApi } from '@/lib/api';
import { formatMemberLabel, useActiveFirm, useFirmMembers } from '@/hooks/useActiveFirm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { NativeSelect } from '@/components/ui/select-native';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { getErrorMessage } from '@/lib/errors';
import {
  eventTypeLabels,
  formatDate,
  formatDateTime,
  formatEventTime,
  isTaskOverdue,
  matterStatusLabels,
  priorityLabels,
  taskStatusLabels,
  workSourceLabels,
  workStatusLabels,
} from '@/lib/format';
import type {
  MatterPartyInput,
  MatterPriority,
  MatterStatus,
  MatterUpdateInput,
} from '@/types/api';

export default function MatterDetailPage() {
  const params = useParams<{ id: string }>();
  const matterId = params.id;
  const queryClient = useQueryClient();
  const { activeFirm, role, membershipId, isLoading: firmLoading } = useActiveFirm();
  const membersQuery = useFirmMembers(Boolean(activeFirm));

  const [isAddingParty, setIsAddingParty] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState<MatterStatus | null>(null);
  const [partyError, setPartyError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const [partyForm, setPartyForm] = useState<MatterPartyInput>({
    partyName: '',
    partyType: 'individual',
    relationshipRole: '',
    clientId: undefined,
    isPrimary: false,
  });

  const [editForm, setEditForm] = useState<MatterUpdateInput>({
    title: '',
    description: '',
    matterTypeId: '',
    priority: 'normal',
  });

  const matterQuery = useQuery({
    queryKey: ['matter', matterId],
    queryFn: async () => (await mattersApi.get(matterId)).data.data,
    enabled: Boolean(matterId),
  });

  const typesQuery = useQuery({
    queryKey: ['matter-types'],
    queryFn: async () => (await mattersApi.types()).data.data,
  });

  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: async () => (await clientsApi.list()).data.data,
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks', { matterId }],
    queryFn: async () => (await tasksApi.list({ matterId, limit: 50 })).data.data,
    enabled: Boolean(matterId),
  });

  const diaryQuery = useQuery({
    queryKey: ['diary', { matterId }],
    queryFn: async () => (await diaryApi.list({ matterId, limit: 50 })).data.data,
    enabled: Boolean(matterId),
  });

  const workItemsQuery = useQuery({
    queryKey: ['work-items', { matterId }],
    queryFn: async () => (await workItemsApi.list({ matterId, limit: 50 })).data.data,
    enabled: Boolean(matterId),
  });

  const matter = matterQuery.data;
  const members = membersQuery.data ?? [];
  const memberById = new Map(members.map((m) => [m.id, m]));

  const isManager = Boolean(
    activeFirm &&
      matter &&
      (role === 'principal' ||
        matter.matter_assignments.some(
          (a) => a.membership_id === membershipId && a.access_level === 'manage' && !a.revoked_at,
        )),
  );

  const refreshMatter = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['matter', matterId] }),
      queryClient.invalidateQueries({ queryKey: ['matters'] }),
    ]);
  };

  const updateStatusMutation = useMutation({
    mutationFn: (status: MatterStatus) => mattersApi.update(matterId, { status }),
    onSuccess: async (_data, status) => {
      await refreshMatter();
      setConfirmStatus(null);
      toast.success(`Matter marked as ${matterStatusLabels[status].toLowerCase()}`);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const editMutation = useMutation({
    mutationFn: (payload: MatterUpdateInput) => mattersApi.update(matterId, payload),
    onSuccess: async () => {
      await refreshMatter();
      setIsEditing(false);
      setEditError(null);
      toast.success('Matter updated');
    },
    onError: (err) => setEditError(getErrorMessage(err)),
  });

  const partyMutation = useMutation({
    mutationFn: (payload: MatterPartyInput) => mattersApi.addParty(matterId, payload),
    onSuccess: async () => {
      setIsAddingParty(false);
      setPartyForm({
        partyName: '',
        partyType: 'individual',
        relationshipRole: '',
        clientId: undefined,
        isPrimary: false,
      });
      setPartyError(null);
      await refreshMatter();
      toast.success('Party linked to matter');
    },
    onError: (err) => setPartyError(getErrorMessage(err)),
  });

  const openEdit = () => {
    if (!matter) return;
    setEditForm({
      title: matter.title,
      description: matter.description || '',
      matterTypeId: matter.matter_types?.id || '',
      priority: matter.priority,
    });
    setEditError(null);
    setIsEditing(true);
  };

  const handleEditSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEditError(null);
    if (!editForm.title || editForm.title.trim().length < 3) {
      setEditError('Enter a matter title with at least 3 characters.');
      return;
    }
    editMutation.mutate({
      title: editForm.title.trim(),
      description: editForm.description?.trim() ?? '',
      matterTypeId: editForm.matterTypeId || undefined,
      priority: editForm.priority,
    });
  };

  const handleAddParty = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPartyError(null);
    if (!partyForm.partyName.trim() || !partyForm.relationshipRole.trim()) {
      setPartyError('Enter the party name and their role in this matter.');
      return;
    }
    partyMutation.mutate({
      ...partyForm,
      partyName: partyForm.partyName.trim(),
      relationshipRole: partyForm.relationshipRole.trim(),
      clientId: partyForm.clientId || undefined,
    });
  };

  if (matterQuery.isLoading || firmLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-10 max-w-lg" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (matterQuery.isError || !matter) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-border bg-card px-6 py-14 text-center shadow-xs">
        <ShieldAlert className="mx-auto h-8 w-8 text-muted-foreground" />
        <h1 className="mt-4 font-serif text-2xl font-semibold text-foreground">
          Matter unavailable
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          This matter may not exist, or your account may not have permission to view it.
        </p>
        <Button asChild variant="outline" className="mt-5">
          <Link href="/dashboard/matters">
            <ArrowLeft className="h-4 w-4" /> Back to matters
          </Link>
        </Button>
      </div>
    );
  }

  const parties = matter.matter_parties ?? [];
  const assignments = (matter.matter_assignments ?? []).filter((a) => !a.revoked_at);
  const activity = [...(matter.matter_activity ?? [])].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  const tasks = tasksQuery.data ?? [];
  const diaryEvents = diaryQuery.data ?? [];
  const workItems = workItemsQuery.data ?? [];
  const clients = clientsQuery.data ?? [];
  const types = typesQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard/matters"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Matter register
        </Link>
        <span className="font-mono text-xs font-semibold tracking-wide text-brass tabular-nums">
          {matter.reference}
        </span>
      </div>

      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant={
              matter.status === 'open'
                ? 'success'
                : matter.status === 'on_hold'
                  ? 'warning'
                  : 'default'
            }
          >
            {matterStatusLabels[matter.status]}
          </Badge>
          <Badge variant="outline">{matter.matter_types?.name || 'Matter'}</Badge>
          <Badge
            variant={
              matter.priority === 'urgent'
                ? 'danger'
                : matter.priority === 'high'
                  ? 'warning'
                  : 'outline'
            }
          >
            {priorityLabels[matter.priority]} priority
          </Badge>
        </div>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl space-y-2">
            <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              {matter.title}
            </h1>
            <p className="text-sm leading-6 text-muted-foreground">
              {matter.description || 'No description added yet.'}
            </p>
          </div>

          {isManager && matter.status !== 'archived' && (
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={openEdit}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
              {matter.status === 'open' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmStatus('on_hold')}
                >
                  <Clock3 className="h-3.5 w-3.5" /> Put on hold
                </Button>
              )}
              {(matter.status === 'on_hold' || matter.status === 'completed') && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => updateStatusMutation.mutate('open')}
                  disabled={updateStatusMutation.isPending}
                >
                  Reopen
                </Button>
              )}
              {matter.status !== 'completed' && (
                <Button size="sm" onClick={() => setConfirmStatus('completed')}>
                  <Check className="h-3.5 w-3.5" /> Complete
                </Button>
              )}
            </div>
          )}
        </div>
      </header>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="tasks">Tasks ({tasks.length})</TabsTrigger>
          <TabsTrigger value="diary">Court Diary ({diaryEvents.length})</TabsTrigger>
          <TabsTrigger value="queue">Work Queue ({workItems.length})</TabsTrigger>
          <TabsTrigger value="parties">Parties ({parties.length})</TabsTrigger>
          <TabsTrigger value="access">Access ({assignments.length})</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid gap-6 xl:grid-cols-12">
            <div className="space-y-6 xl:col-span-8">
              <section className="rounded-2xl border border-border bg-card p-6 shadow-xs">
                <h2 className="font-serif text-lg font-semibold text-foreground">Summary</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                  {matter.description || 'No operational summary has been added for this matter.'}
                </p>
              </section>

              <section className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-border bg-card p-5">
                  <p className="text-xs text-muted-foreground">Linked tasks</p>
                  <p className="mt-2 font-serif text-3xl font-semibold tabular-nums text-foreground">
                    {tasks.length}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-5">
                  <p className="text-xs text-muted-foreground">Court dates</p>
                  <p className="mt-2 font-serif text-3xl font-semibold tabular-nums text-foreground">
                    {diaryEvents.length}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-5">
                  <p className="text-xs text-muted-foreground">Parties</p>
                  <p className="mt-2 font-serif text-3xl font-semibold tabular-nums text-foreground">
                    {parties.length}
                  </p>
                </div>
              </section>
            </div>

            <aside className="rounded-2xl border border-border bg-card p-6 shadow-xs xl:col-span-4">
              <h2 className="font-serif text-lg font-semibold text-foreground">Matter details</h2>
              <dl className="mt-4 space-y-4 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Reference</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-foreground tabular-nums">
                    {matter.reference}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Practice area</dt>
                  <dd className="mt-0.5 text-foreground">{matter.matter_types?.name || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Opened</dt>
                  <dd className="mt-0.5 flex items-center gap-1.5 text-foreground tabular-nums">
                    <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
                    {formatDate(matter.opened_at, activeFirm?.timezone)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Last updated</dt>
                  <dd className="mt-0.5 text-foreground tabular-nums">
                    {formatDate(matter.updated_at, activeFirm?.timezone)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Closed</dt>
                  <dd className="mt-0.5 text-foreground tabular-nums">
                    {formatDate(matter.closed_at, activeFirm?.timezone)}
                  </dd>
                </div>
              </dl>
            </aside>
          </div>
        </TabsContent>

        <TabsContent value="tasks">
          <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="font-serif text-lg font-semibold text-foreground">Matter tasks</h2>
              <Button size="sm" variant="outline" asChild>
                <Link href="/dashboard/tasks">Manage in Tasks</Link>
              </Button>
            </div>
            {tasks.length === 0 ? (
              <p className="px-6 py-10 text-sm text-muted-foreground">
                No tasks are linked to this matter yet.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {tasks.map((task) => {
                  const overdue = isTaskOverdue(task.due_at, task.status);
                  return (
                    <div key={task.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                      <div>
                        <p className="text-sm font-medium text-foreground">{task.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                          Due: {task.due_at ? formatDateTime(task.due_at, activeFirm?.timezone) : 'Unscheduled'}
                          {' · '}
                          {formatMemberLabel(memberById.get(task.assigned_to_membership_id), membershipId)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {overdue && <Badge variant="danger">Overdue</Badge>}
                        <Badge variant={task.status === 'completed' ? 'success' : 'outline'}>
                          {taskStatusLabels[task.status]}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </TabsContent>

        <TabsContent value="diary">
          <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="font-serif text-lg font-semibold text-foreground">
                Court hearings & deadlines
              </h2>
              <Button size="sm" variant="outline" asChild>
                <Link href="/dashboard/diary">Open Court Diary</Link>
              </Button>
            </div>
            {diaryEvents.length === 0 ? (
              <p className="px-6 py-10 text-sm text-muted-foreground">
                No diary events are linked to this matter yet.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {diaryEvents.map((event) => (
                  <div key={event.id} className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-muted-foreground">
                          {eventTypeLabels[event.event_type]}
                        </span>
                        {event.verification_status === 'verified' && (
                          <Badge variant="success">
                            <ShieldCheck className="h-3 w-3" /> Verified
                          </Badge>
                        )}
                        {event.verification_status === 'unverified' && (
                          <Badge variant="warning">
                            <AlertTriangle className="h-3 w-3" /> Unverified
                          </Badge>
                        )}
                        {event.verification_status === 'disputed' && (
                          <Badge variant="danger">
                            <AlertTriangle className="h-3 w-3" /> Disputed
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-foreground">{event.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                        {formatEventTime(event)}
                        {event.location ? ` · ${event.location}` : ''}
                      </p>
                      {event.source_note && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Source: {event.source_note}
                        </p>
                      )}
                    </div>
                    <Badge variant="outline">{event.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </section>
        </TabsContent>

        <TabsContent value="queue">
          <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="font-serif text-lg font-semibold text-foreground">
                Incoming work queue
              </h2>
              <Button size="sm" variant="outline" asChild>
                <Link href="/dashboard/work-queue">Open Work Queue</Link>
              </Button>
            </div>
            {workItems.length === 0 ? (
              <p className="px-6 py-10 text-sm text-muted-foreground">
                No queue items are linked to this matter.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {workItems.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">{item.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {workSourceLabels[item.source_type]} · Received{' '}
                        {formatDateTime(item.received_at, activeFirm?.timezone)}
                      </p>
                    </div>
                    <Badge variant="outline">{workStatusLabels[item.status]}</Badge>
                  </div>
                ))}
              </div>
            )}
          </section>
        </TabsContent>

        <TabsContent value="parties">
          <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div>
                <h2 className="font-serif text-lg font-semibold text-foreground">Parties</h2>
                <p className="text-xs text-muted-foreground">
                  Clients, opposing parties and other participants linked to this file.
                </p>
              </div>
              {isManager && (
                <Button size="sm" onClick={() => { setPartyError(null); setIsAddingParty(true); }}>
                  <Plus className="h-3.5 w-3.5" /> Add party
                </Button>
              )}
            </div>
            {parties.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <Users className="mx-auto h-6 w-6 text-muted-foreground" />
                <p className="mt-2 text-sm font-medium text-foreground">No parties linked</p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {parties.map((party) => (
                  <div
                    key={party.id}
                    className="flex flex-col gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">{party.party_name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {party.relationship_role}
                        {party.is_primary ? ' · Primary party' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {party.is_primary && <Badge variant="brass">Primary</Badge>}
                      {party.clients && <Badge variant="outline">Linked client</Badge>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </TabsContent>

        <TabsContent value="access">
          <section className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-serif text-lg font-semibold text-foreground">Matter access</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Access is controlled through explicit staff assignments. Firm membership alone
                  does not expose this file.
                </p>
              </div>
              <Badge variant="outline">{assignments.length} active</Badge>
            </div>
            <div className="mt-5 divide-y divide-border rounded-xl border border-border">
              {assignments.map((assignment) => (
                <div
                  key={assignment.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {formatMemberLabel(memberById.get(assignment.membership_id), membershipId)}
                    </p>
                    <p className="text-xs capitalize text-muted-foreground">
                      {assignment.assignment_role} · Assigned{' '}
                      {formatDate(assignment.assigned_at, activeFirm?.timezone)}
                    </p>
                  </div>
                  <Badge variant="outline" className="capitalize">
                    {assignment.access_level} access
                  </Badge>
                </div>
              ))}
            </div>
          </section>
        </TabsContent>

        <TabsContent value="activity">
          <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            <div className="border-b border-border px-6 py-4">
              <h2 className="font-serif text-lg font-semibold text-foreground">Activity history</h2>
              <p className="text-xs text-muted-foreground">
                Immutable audit trail of recorded matter changes.
              </p>
            </div>
            {activity.length === 0 ? (
              <p className="px-6 py-10 text-sm text-muted-foreground">No activity recorded yet.</p>
            ) : (
              <ol className="divide-y divide-border">
                {activity.map((item) => (
                  <li key={item.id} className="flex gap-3.5 px-6 py-4">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted/50">
                      <Check className="h-3.5 w-3.5 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground">{item.summary}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        {item.action}
                      </p>
                      <time
                        className="mt-1 block text-xs text-muted-foreground tabular-nums"
                        dateTime={item.created_at}
                      >
                        {formatDateTime(item.created_at, activeFirm?.timezone)}
                      </time>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </TabsContent>

        <TabsContent value="documents">
          <section className="rounded-2xl border border-border bg-card p-8 text-center shadow-xs">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-amber-600/25 bg-amber-500/10 text-amber-700 dark:text-amber-300">
              <LockKeyhole className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-serif text-xl font-semibold text-foreground">
              Matter documents are not enabled yet
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              Private document storage, access checks and recovery drills must be completed before
              client files can be attached here.
            </p>
            <Button variant="outline" size="sm" asChild className="mt-4">
              <Link href="/dashboard/documents">
                <FileText className="h-3.5 w-3.5" /> Module status
              </Link>
            </Button>
          </section>
        </TabsContent>
      </Tabs>

      {/* Edit Matter Dialog */}
      <Dialog open={isEditing} onOpenChange={setIsEditing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit matter</DialogTitle>
            <DialogDescription>All updates are recorded in the matter audit log.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit}>
            <div className="space-y-4 px-6 py-5">
              <div className="space-y-2">
                <label htmlFor="edit-matter-title" className="text-sm font-medium text-foreground">
                  Matter title
                </label>
                <Input
                  id="edit-matter-title"
                  value={editForm.title || ''}
                  onChange={(e) => setEditForm((c) => ({ ...c, title: e.target.value }))}
                  minLength={3}
                  maxLength={180}
                  required
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="edit-matter-type" className="text-sm font-medium text-foreground">
                    Practice area
                  </label>
                  <NativeSelect
                    id="edit-matter-type"
                    value={editForm.matterTypeId || ''}
                    onChange={(e) => setEditForm((c) => ({ ...c, matterTypeId: e.target.value }))}
                  >
                    {types.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-2">
                  <label htmlFor="edit-matter-priority" className="text-sm font-medium text-foreground">
                    Priority
                  </label>
                  <NativeSelect
                    id="edit-matter-priority"
                    value={editForm.priority || 'normal'}
                    onChange={(e) =>
                      setEditForm((c) => ({ ...c, priority: e.target.value as MatterPriority }))
                    }
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </NativeSelect>
                </div>
              </div>
              <div className="space-y-2">
                <label htmlFor="edit-matter-desc" className="text-sm font-medium text-foreground">
                  Description
                </label>
                <Textarea
                  id="edit-matter-desc"
                  rows={4}
                  value={editForm.description || ''}
                  onChange={(e) => setEditForm((c) => ({ ...c, description: e.target.value }))}
                  maxLength={5000}
                />
              </div>
              {editError && (
                <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {editError}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsEditing(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={editMutation.isPending}>
                {editMutation.isPending ? 'Saving…' : 'Save changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Party Dialog */}
      <Dialog open={isAddingParty} onOpenChange={setIsAddingParty}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add matter party</DialogTitle>
            <DialogDescription>
              Link an existing client record or enter an opposing party or participant.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddParty}>
            <div className="space-y-4 px-6 py-5">
              <div className="space-y-2">
                <label htmlFor="party-client" className="text-sm font-medium text-foreground">
                  Link existing client <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <NativeSelect
                  id="party-client"
                  value={partyForm.clientId || ''}
                  onChange={(e) => {
                    const selectedId = e.target.value || undefined;
                    const found = clients.find((c) => c.id === selectedId);
                    setPartyForm((c) => ({
                      ...c,
                      clientId: selectedId,
                      partyName: found && !c.partyName ? found.name : c.partyName,
                    }));
                  }}
                >
                  <option value="">Not linked to client register</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-2">
                <label htmlFor="party-name" className="text-sm font-medium text-foreground">
                  Party name
                </label>
                <Input
                  id="party-name"
                  value={partyForm.partyName}
                  onChange={(e) => setPartyForm((c) => ({ ...c, partyName: e.target.value }))}
                  maxLength={180}
                  required
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="party-type" className="text-sm font-medium text-foreground">
                    Party type
                  </label>
                  <NativeSelect
                    id="party-type"
                    value={partyForm.partyType}
                    onChange={(e) =>
                      setPartyForm((c) => ({
                        ...c,
                        partyType: e.target.value as MatterPartyInput['partyType'],
                      }))
                    }
                  >
                    <option value="individual">Individual</option>
                    <option value="organisation">Organisation</option>
                    <option value="other">Other</option>
                  </NativeSelect>
                </div>
                <div className="space-y-2">
                  <label htmlFor="party-role" className="text-sm font-medium text-foreground">
                    Role in matter
                  </label>
                  <Input
                    id="party-role"
                    value={partyForm.relationshipRole}
                    onChange={(e) =>
                      setPartyForm((c) => ({ ...c, relationshipRole: e.target.value }))
                    }
                    placeholder="e.g. Claimant, Defendant"
                    maxLength={60}
                    required
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={partyForm.isPrimary}
                  onChange={(e) => setPartyForm((c) => ({ ...c, isPrimary: e.target.checked }))}
                  className="h-4 w-4 rounded border-input accent-primary"
                />
                Mark as primary party
              </label>
              {partyError && (
                <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {partyError}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsAddingParty(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={partyMutation.isPending}>
                {partyMutation.isPending ? 'Adding party…' : 'Add party'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Status Confirmation AlertDialog */}
      <AlertDialog
        open={confirmStatus !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmStatus(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmStatus === 'on_hold'
                ? 'Put this matter on hold?'
                : 'Mark this matter as completed?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmStatus === 'on_hold'
                ? 'This status change will be recorded in the matter audit log. You can reopen it anytime.'
                : 'Completed matters remain visible for audit history and can be reopened later if further work arises.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmStatus) updateStatusMutation.mutate(confirmStatus);
              }}
              disabled={updateStatusMutation.isPending}
            >
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
