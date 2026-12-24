'use client';

import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ClipboardList, Plus, Search, X, ListChecks } from 'lucide-react';
import axios from 'axios';
import { mattersApi, workItemsApi, tasksApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type {
  MatterPriority,
  WorkItemInput,
  WorkItemRecord,
  WorkItemSourceType,
  WorkItemStatus,
  WorkItemUpdateInput,
  TaskInput,
} from '@/types/api';

const sourceLabels: Record<WorkItemSourceType, string> = {
  new_client_request: 'New client request',
  court_notice: 'Court notice',
  client_instruction: 'Client instruction',
  incoming_document: 'Incoming document',
  email: 'Email',
  approval_request: 'Approval request',
  other: 'Other',
};

const statusLabels: Record<WorkItemStatus, string> = {
  new: 'New',
  in_review: 'In review',
  waiting: 'Waiting',
  triaged: 'Triaged',
  dismissed: 'Dismissed',
};

const priorityLabels: Record<MatterPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

const getErrorMessage = (error: unknown) => {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || 'The request could not be completed.';
  }
  return error instanceof Error ? error.message : 'The request could not be completed.';
};

const dateLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export default function WorkQueuePage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const [sourceType, setSourceType] = useState('all');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [actionTarget, setActionTarget] = useState<WorkItemRecord | null>(null);
  const [taskTarget, setTaskTarget] = useState<WorkItemRecord | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState<WorkItemInput>({
    sourceType: 'client_instruction',
    title: '',
    description: '',
    priority: 'normal',
  });
  const [triageStatus, setTriageStatus] = useState<WorkItemStatus>('triaged');
  const [triageNote, setTriageNote] = useState('');

  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    priority: 'normal' as MatterPriority,
    dueAt: '',
  });

  const filters = useMemo(() => ({
    search: search.trim() || undefined,
    status: status === 'all' ? undefined : status === 'active' ? 'new' : status,
    sourceType: sourceType === 'all' ? undefined : sourceType,
  }), [search, status, sourceType]);

  const query = useQuery({
    queryKey: ['work-items', filters],
    queryFn: async () => (await workItemsApi.list(filters)).data.data,
  });

  const mattersQuery = useQuery({
    queryKey: ['matters', { search: undefined, status: undefined }],
    queryFn: async () => (await mattersApi.list()).data.data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['work-items'] });
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    await queryClient.invalidateQueries({ queryKey: ['matters'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: WorkItemInput) => workItemsApi.create(payload),
    onSuccess: async () => {
      await refresh();
      setIsCreateOpen(false);
      setForm({
        sourceType: 'client_instruction',
        title: '',
        description: '',
        priority: 'normal',
      });
      setFormError(null);
    },
    onError: (error: unknown) => setFormError(getErrorMessage(error)),
  });

  const triageMutation = useMutation({
    mutationFn: (payload: { id: string; data: WorkItemUpdateInput }) =>
      workItemsApi.update(payload.id, payload.data),
    onSuccess: async () => {
      await refresh();
      setActionTarget(null);
      setTriageNote('');
    },
    onError: (error: unknown) => setFormError(getErrorMessage(error)),
  });

  const taskMutation = useMutation({
    mutationFn: (payload: TaskInput) => tasksApi.create(payload),
    onSuccess: async () => {
      await refresh();
      setTaskTarget(null);
      setTaskForm({ title: '', description: '', priority: 'normal', dueAt: '' });
    },
    onError: (error: unknown) => setFormError(getErrorMessage(error)),
  });

  const workItems = query.data ?? [];
  const matters = mattersQuery.data ?? [];

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (form.title.trim().length < 3) {
      setFormError('Enter a title with at least three characters.');
      return;
    }
    createMutation.mutate({
      ...form,
      title: form.title.trim(),
      description: form.description?.trim() || undefined,
    });
  };

  const handleTriage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!actionTarget) return;
    setFormError(null);
    if (triageStatus === 'dismissed' && triageNote.trim().length < 3) {
      setFormError('A short note is required before dismissing an item.');
      return;
    }
    triageMutation.mutate({
      id: actionTarget.id,
      data: {
        status: triageStatus,
        triageNote: triageNote.trim() || (triageStatus === 'triaged' ? 'Reviewed and triaged.' : undefined),
      },
    });
  };

  const handleCreateTask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!taskTarget) return;
    setFormError(null);
    if (taskForm.title.trim().length < 3) {
      setFormError('Enter a task title with at least three characters.');
      return;
    }
    const payload: TaskInput = {
      title: taskForm.title.trim(),
      description: taskForm.description.trim() || undefined,
      priority: taskForm.priority,
      matterId: taskTarget.matter_id || undefined,
      sourceWorkItemId: taskTarget.id,
      dueAt: taskForm.dueAt ? new Date(taskForm.dueAt).toISOString() : undefined,
    };
    taskMutation.mutate(payload);
  };

  const openTriage = (item: WorkItemRecord) => {
    setFormError(null);
    setActionTarget(item);
    setTriageStatus('triaged');
    setTriageNote('');
  };

  const openTask = (item: WorkItemRecord) => {
    setFormError(null);
    setTaskTarget(item);
    setTaskForm({
      title: item.title,
      description: item.description || '',
      priority: item.priority,
      dueAt: '',
    });
  };

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Operations</p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Work Queue</h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            Capture incoming work before it becomes a task. Review it, connect it to a matter and assign the next action.
          </p>
        </div>
        <Button onClick={() => { setFormError(null); setIsCreateOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" /> Capture work
        </Button>
      </header>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 lg:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search queue"
            placeholder="Search incoming work"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <select
          aria-label="Filter by queue status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
        >
          <option value="active">Needs attention</option>
          <option value="all">All statuses</option>
          <option value="new">New</option>
          <option value="in_review">In review</option>
          <option value="waiting">Waiting</option>
          <option value="triaged">Triaged</option>
          <option value="dismissed">Dismissed</option>
        </select>
        <select
          aria-label="Filter by source type"
          value={sourceType}
          onChange={(event) => setSourceType(event.target.value)}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
        >
          <option value="all">All sources</option>
          {Object.entries(sourceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Incoming work</h2>
            <p className="mt-1 text-xs text-muted-foreground">{workItems.length} items visible to your account</p>
          </div>
          <ClipboardList className="h-5 w-5 text-muted-foreground" />
        </div>

        {query.isLoading ? (
          <div className="space-y-3 p-5" aria-label="Loading work queue">
            {[0, 1, 2, 3].map((item) => <div key={item} className="h-20 animate-pulse rounded-md bg-muted/60" />)}
          </div>
        ) : query.isError ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-foreground">Work Queue could not be loaded</p>
            <p className="mt-2 text-sm text-muted-foreground">{getErrorMessage(query.error)}</p>
            <Button className="mt-4" variant="outline" onClick={() => void query.refetch()}>Try again</Button>
          </div>
        ) : workItems.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <ListChecks className="mx-auto h-8 w-8 text-muted-foreground" />
            <h3 className="mt-4 text-base font-semibold text-foreground">
              {search || status !== 'active' || sourceType !== 'all' ? 'No matching work items' : 'Nothing waiting in the queue'}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              Capture a new client request, court notice or instruction when it arrives. It will remain visible until it is triaged.
            </p>
            <Button className="mt-5" onClick={() => setIsCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Capture work
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {workItems.map((item) => (
              <article key={item.id} className="space-y-3 px-5 py-4 transition-colors hover:bg-muted/10">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{sourceLabels[item.source_type]}</span>
                      <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-foreground">{statusLabels[item.status]}</span>
                      <span className="text-[11px] text-muted-foreground">{priorityLabels[item.priority]} priority</span>
                    </div>
                    <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                    {item.description && <p className="max-w-3xl whitespace-pre-wrap text-sm leading-5 text-muted-foreground">{item.description}</p>}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>Received {dateLabel(item.received_at)}</span>
                      {item.matters && (
                        <Link href={'/dashboard/matters/' + item.matters.id} className="font-medium text-primary hover:underline">
                          {item.matters.reference} · {item.matters.title}
                        </Link>
                      )}
                    </div>
                    {item.triage_note && <p className="text-xs text-muted-foreground">Triage note: {item.triage_note}</p>}
                  </div>
                  {['triaged', 'dismissed'].includes(item.status) ? (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {item.tasks?.length ? 'Task created' : 'Processed'}
                    </span>
                  ) : (
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => openTriage(item)}>Triage</Button>
                      <Button size="sm" onClick={() => openTask(item)}>Create task</Button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {isCreateOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-4 py-8 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="capture-work-title" className="max-h-full w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-start justify-between border-b border-border px-6 py-5">
              <div>
                <h2 id="capture-work-title" className="text-xl font-semibold text-foreground">Capture incoming work</h2>
                <p className="mt-1 text-sm text-muted-foreground">Record what arrived. The item can be linked and assigned during triage.</p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close" onClick={() => setIsCreateOpen(false)}><X className="h-4 w-4" /></Button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4 px-6 py-6">
              <div className="space-y-2">
                <label htmlFor="work-source" className="text-sm font-medium text-foreground">Source</label>
                <select id="work-source" value={form.sourceType} onChange={(event) => setForm((current) => ({ ...current, sourceType: event.target.value as WorkItemSourceType }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                  {Object.entries(sourceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <label htmlFor="work-title" className="text-sm font-medium text-foreground">Short title</label>
                <Input id="work-title" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} minLength={3} maxLength={180} required autoFocus placeholder="e.g. Client brought a new land dispute instruction" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="work-priority" className="text-sm font-medium text-foreground">Priority</label>
                  <select id="work-priority" value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value as MatterPriority }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                    <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label htmlFor="work-matter" className="text-sm font-medium text-foreground">Related matter <span className="font-normal text-muted-foreground">(optional)</span></label>
                  <select id="work-matter" value={form.matterId || ''} onChange={(event) => setForm((current) => ({ ...current, matterId: event.target.value || undefined }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                    <option value="">Not linked yet</option>
                    {matters.map((matter) => <option key={matter.id} value={matter.id}>{matter.reference} · {matter.title}</option>)}
                  </select>
                </div>
              </div>
              <div className="space-y-2">
                <label htmlFor="work-description" className="text-sm font-medium text-foreground">Notes <span className="font-normal text-muted-foreground">(optional)</span></label>
                <Textarea id="work-description" rows={4} maxLength={5000} value={form.description || ''} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} placeholder="Brief operational note. Avoid entering unnecessary confidential details." />
              </div>
              {mattersQuery.isError && <p className="text-xs text-muted-foreground">Matter list is unavailable; this item can be captured without a matter link.</p>}
              {formError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}
              <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)} disabled={createMutation.isPending}>Cancel</Button>
                <Button type="submit" disabled={createMutation.isPending}>{createMutation.isPending ? 'Saving…' : 'Add to queue'}</Button>
              </div>
            </form>
          </section>
        </div>
      )}

      {actionTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-4 py-8 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="triage-work-title" className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl">
            <div className="border-b border-border px-6 py-5">
              <h2 id="triage-work-title" className="text-lg font-semibold text-foreground">Triage work item</h2>
              <p className="mt-1 text-sm text-muted-foreground">{actionTarget.title}</p>
            </div>
            <form onSubmit={handleTriage} className="space-y-4 px-6 py-5">
              <div className="space-y-2">
                <label htmlFor="triage-status" className="text-sm font-medium text-foreground">New status</label>
                <select id="triage-status" value={triageStatus} onChange={(event) => setTriageStatus(event.target.value as WorkItemStatus)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                  <option value="triaged">Triaged</option><option value="in_review">In review</option><option value="waiting">Waiting</option><option value="dismissed">Dismissed</option>
                </select>
              </div>
              <div className="space-y-2">
                <label htmlFor="triage-note" className="text-sm font-medium text-foreground">{triageStatus === 'dismissed' ? 'Reason for dismissal' : 'Triage note'} {triageStatus === 'dismissed' && <span className="text-destructive">*</span>}</label>
                <Textarea id="triage-note" rows={3} maxLength={2000} value={triageNote} onChange={(event) => setTriageNote(event.target.value)} placeholder="Record what was decided or what is still outstanding." />
              </div>
              {formError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}
              <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setActionTarget(null)} disabled={triageMutation.isPending}>Cancel</Button>
                <Button type="submit" disabled={triageMutation.isPending}>{triageMutation.isPending ? 'Saving…' : 'Update item'}</Button>
              </div>
            </form>
          </section>
        </div>
      )}

      {taskTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-4 py-8 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="convert-task-title" className="max-h-full w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl">
            <div className="border-b border-border px-6 py-5">
              <h2 id="convert-task-title" className="text-lg font-semibold text-foreground">Create a task from this item</h2>
              <p className="mt-1 text-sm text-muted-foreground">The queue item will be marked triaged when the task is created.</p>
            </div>
            <form onSubmit={handleCreateTask} className="space-y-4 px-6 py-5">
              <div className="space-y-2">
                <label htmlFor="task-title-from-work" className="text-sm font-medium text-foreground">Task title</label>
                <Input id="task-title-from-work" value={taskForm.title} onChange={(event) => setTaskForm((current) => ({ ...current, title: event.target.value }))} minLength={3} maxLength={180} required />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="task-priority-from-work" className="text-sm font-medium text-foreground">Priority</label>
                  <select id="task-priority-from-work" value={taskForm.priority} onChange={(event) => setTaskForm((current) => ({ ...current, priority: event.target.value as MatterPriority }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                    <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label htmlFor="task-due-from-work" className="text-sm font-medium text-foreground">Due date <span className="font-normal text-muted-foreground">(optional)</span></label>
                  <Input id="task-due-from-work" type="datetime-local" value={taskForm.dueAt} onChange={(event) => setTaskForm((current) => ({ ...current, dueAt: event.target.value }))} />
                </div>
              </div>
              <div className="space-y-2">
                <label htmlFor="task-description-from-work" className="text-sm font-medium text-foreground">Task instructions <span className="font-normal text-muted-foreground">(optional)</span></label>
                <Textarea id="task-description-from-work" rows={3} maxLength={5000} value={taskForm.description} onChange={(event) => setTaskForm((current) => ({ ...current, description: event.target.value }))} />
              </div>
              {taskTarget.matters && <p className="text-xs text-muted-foreground">Matter: {taskTarget.matters.reference} · {taskTarget.matters.title}</p>}
              {formError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}
              <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setTaskTarget(null)} disabled={taskMutation.isPending}>Cancel</Button>
                <Button type="submit" disabled={taskMutation.isPending}>{taskMutation.isPending ? 'Creating…' : 'Create task'}</Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
