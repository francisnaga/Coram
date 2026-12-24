'use client';

import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Clock3, ListTodo, Plus, Search, X } from 'lucide-react';
import axios from 'axios';
import { mattersApi, tasksApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { MatterPriority, TaskInput, TaskRecord, TaskStatus, TaskUpdateInput } from '@/types/api';

const statusLabels: Record<TaskStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  blocked: 'Blocked',
  completed: 'Completed',
  cancelled: 'Cancelled',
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

const dateLabel = (value: string | null) => {
  if (!value) return 'Unscheduled';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export default function TasksPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const [due, setDue] = useState('all');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'normal' as MatterPriority,
    matterId: '',
    dueAt: '',
  });

  const filters = useMemo(() => ({
    search: search.trim() || undefined,
    status: status === 'all' ? undefined : status === 'active' ? 'open' : status,
    due: due === 'all' ? undefined : due,
  }), [search, status, due]);

  const query = useQuery({
    queryKey: ['tasks', filters],
    queryFn: async () => (await tasksApi.list(filters)).data.data,
  });

  const mattersQuery = useQuery({
    queryKey: ['matters', { search: undefined, status: undefined }],
    queryFn: async () => (await mattersApi.list()).data.data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    await queryClient.invalidateQueries({ queryKey: ['work-items'] });
    await queryClient.invalidateQueries({ queryKey: ['matters'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: TaskInput) => tasksApi.create(payload),
    onSuccess: async () => {
      await refresh();
      setIsCreateOpen(false);
      setForm({ title: '', description: '', priority: 'normal', matterId: '', dueAt: '' });
      setFormError(null);
    },
    onError: (error: unknown) => setFormError(getErrorMessage(error)),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; data: TaskUpdateInput }) => tasksApi.update(payload.id, payload.data),
    onSuccess: refresh,
    onError: (error: unknown) => setFormError(getErrorMessage(error)),
  });

  const tasks = query.data ?? [];
  const matters = mattersQuery.data ?? [];

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (form.title.trim().length < 3) {
      setFormError('Enter a task title with at least three characters.');
      return;
    }
    createMutation.mutate({
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      priority: form.priority,
      matterId: form.matterId || undefined,
      dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : undefined,
    });
  };

  const updateStatus = (task: TaskRecord, nextStatus: TaskStatus) => {
    setFormError(null);
    updateMutation.mutate({ id: task.id, data: { status: nextStatus } });
  };

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Operations</p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Tasks</h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            Track assigned actions, due dates and completion. Tasks without a due date remain visible as unscheduled work.
          </p>
        </div>
        <Button onClick={() => { setFormError(null); setIsCreateOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" /> New task
        </Button>
      </header>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 xl:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search tasks"
            placeholder="Search tasks"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <select aria-label="Filter tasks by status" value={status} onChange={(event) => setStatus(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
          <option value="active">Open tasks</option>
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="blocked">Blocked</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select aria-label="Filter tasks by due date" value={due} onChange={(event) => setDue(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground">
          <option value="all">All due states</option>
          <option value="overdue">Overdue</option>
          <option value="upcoming">Upcoming</option>
          <option value="unscheduled">Unscheduled</option>
        </select>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Task register</h2>
            <p className="mt-1 text-xs text-muted-foreground">{tasks.length} tasks visible to your account</p>
          </div>
          <ListTodo className="h-5 w-5 text-muted-foreground" />
        </div>

        {query.isLoading ? (
          <div className="space-y-3 p-5" aria-label="Loading tasks">
            {[0, 1, 2, 3].map((item) => <div key={item} className="h-20 animate-pulse rounded-md bg-muted/60" />)}
          </div>
        ) : query.isError ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-foreground">Tasks could not be loaded</p>
            <p className="mt-2 text-sm text-muted-foreground">{getErrorMessage(query.error)}</p>
            <Button className="mt-4" variant="outline" onClick={() => void query.refetch()}>Try again</Button>
          </div>
        ) : tasks.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <ListTodo className="mx-auto h-8 w-8 text-muted-foreground" />
            <h3 className="mt-4 text-base font-semibold text-foreground">
              {search || status !== 'active' || due !== 'all' ? 'No matching tasks' : 'No open tasks'}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              Create a task directly, or convert an incoming Work Queue item into an assigned action.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button onClick={() => setIsCreateOpen(true)}><Plus className="mr-2 h-4 w-4" /> Create task</Button>
              <Button asChild variant="outline"><Link href="/dashboard/work-queue">Open Work Queue <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {tasks.map((task) => (
              <article key={task.id} className="flex flex-col gap-4 px-5 py-4 transition-colors hover:bg-muted/10 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-foreground">{statusLabels[task.status]}</span>
                    <span className="text-[11px] text-muted-foreground">{priorityLabels[task.priority]} priority</span>
                    {task.work_items && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">From Work Queue</span>}
                  </div>
                  <h3 className="text-sm font-semibold text-foreground">{task.title}</h3>
                  {task.description && <p className="max-w-3xl whitespace-pre-wrap text-sm leading-5 text-muted-foreground">{task.description}</p>}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" /> Due: {dateLabel(task.due_at)}</span>
                    {task.matters && <Link href={'/dashboard/matters/' + task.matters.id} className="font-medium text-primary hover:underline">{task.matters.reference} · {task.matters.title}</Link>}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {task.status === 'open' && (
                    <Button size="sm" variant="outline" onClick={() => updateStatus(task, 'in_progress')} disabled={updateMutation.isPending}>Start</Button>
                  )}
                  {['open', 'in_progress', 'blocked'].includes(task.status) && (
                    <Button size="sm" onClick={() => updateStatus(task, 'completed')} disabled={updateMutation.isPending}><Check className="mr-1.5 h-4 w-4" /> Complete</Button>
                  )}
                  {['completed', 'cancelled'].includes(task.status) && (
                    <Button size="sm" variant="outline" onClick={() => updateStatus(task, 'open')} disabled={updateMutation.isPending}>Reopen</Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {formError && !isCreateOpen && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}

      {isCreateOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-4 py-8 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="create-task-title" className="max-h-full w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-start justify-between border-b border-border px-6 py-5">
              <div>
                <h2 id="create-task-title" className="text-xl font-semibold text-foreground">Create task</h2>
                <p className="mt-1 text-sm text-muted-foreground">Tasks are assigned to you by default. Principal and administrator users can assign to other staff through the API.</p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close" onClick={() => setIsCreateOpen(false)}><X className="h-4 w-4" /></Button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4 px-6 py-6">
              <div className="space-y-2">
                <label htmlFor="task-title" className="text-sm font-medium text-foreground">Task title</label>
                <Input id="task-title" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} minLength={3} maxLength={180} required autoFocus placeholder="e.g. Review title documents" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="task-priority" className="text-sm font-medium text-foreground">Priority</label>
                  <select id="task-priority" value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value as MatterPriority }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                    <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label htmlFor="task-due" className="text-sm font-medium text-foreground">Due date <span className="font-normal text-muted-foreground">(optional)</span></label>
                  <Input id="task-due" type="datetime-local" value={form.dueAt} onChange={(event) => setForm((current) => ({ ...current, dueAt: event.target.value }))} />
                </div>
              </div>
              <div className="space-y-2">
                <label htmlFor="task-matter" className="text-sm font-medium text-foreground">Related matter <span className="font-normal text-muted-foreground">(optional)</span></label>
                <select id="task-matter" value={form.matterId} onChange={(event) => setForm((current) => ({ ...current, matterId: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                  <option value="">Unlinked task</option>
                  {matters.map((matter) => <option key={matter.id} value={matter.id}>{matter.reference} · {matter.title}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <label htmlFor="task-description" className="text-sm font-medium text-foreground">Instructions <span className="font-normal text-muted-foreground">(optional)</span></label>
                <Textarea id="task-description" rows={3} maxLength={5000} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} />
              </div>
              {mattersQuery.isError && <p className="text-xs text-muted-foreground">Matter list unavailable; an unlinked task can still be created.</p>}
              {formError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}
              <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)} disabled={createMutation.isPending}>Cancel</Button>
                <Button type="submit" disabled={createMutation.isPending}>{createMutation.isPending ? 'Creating…' : 'Create task'}</Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (form.title.trim().length < 3) {
      setFormError('Enter a task title with at least three characters.');
      return;
    }
    createMutation.mutate({
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      priority: form.priority,
      matterId: form.matterId || undefined,
      dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : undefined,
    });
  }
}
