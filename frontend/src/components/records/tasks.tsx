'use client';

import { useState } from 'react';
import { Check, Clock3, UserRound, X } from 'lucide-react';
import { Badge, FormDialog, toOptions, type Field, type FormValues } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { tasksApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/errors';
import { formatDateTime, fromLocalInput, priorityLabels, priorityTone, toLocalInput } from '@/lib/format';
import { useMatterOptions, useMembers, useRefresh, useWorkspace } from '@/lib/workspace';
import type { MatterPriority, TaskRecord, TaskStatus } from '@/types/api';

export const taskStatusLabels: Record<TaskStatus, string> = {
  open: 'Open', in_progress: 'In progress', blocked: 'Blocked', completed: 'Completed', cancelled: 'Cancelled',
};
export const isOpenTask = (task: TaskRecord) => task.status !== 'completed' && task.status !== 'cancelled';
export const isOverdue = (task: TaskRecord) => isOpenTask(task) && Boolean(task.due_at) && Date.parse(task.due_at!) < Date.now();

/** Create a task, or edit one when `task` is given. */
export function TaskDialog({ task, matterId, source, onClose }: {
  task?: TaskRecord;
  matterId?: string;
  source?: { id: string; title: string; matterId: string | null; priority: MatterPriority; assignee: string; description: string };
  onClose: () => void;
}) {
  const { timezone, membershipId } = useWorkspace();
  const matters = useMatterOptions();
  const members = useMembers();
  const refresh = useRefresh();
  const toast = useToast();
  const lockedMatter = source?.matterId ?? matterId;

  const fields: Field[] = [
    { name: 'title', label: 'Task', required: true, minLength: 3, maxLength: 180 },
    ...(!task && !lockedMatter ? [{ name: 'matterId', label: 'Matter', type: 'select' as const, options: [{ value: '', label: 'No matter' }, ...(matters.data ?? [])] }] : []),
    { name: 'assignee', label: 'Assigned to', type: 'select', required: true, options: members.optionsWith(task?.assigned_to_membership_id ?? source?.assignee, membershipId) },
    { name: 'priority', label: 'Priority', type: 'select', required: true, options: toOptions(priorityLabels) },
    ...(task ? [{ name: 'status', label: 'Status', type: 'select' as const, required: true, options: toOptions(taskStatusLabels) }] : []),
    { name: 'dueAt', label: 'Due', type: 'datetime-local', hint: `Firm time (${timezone}).` },
    { more: true, name: 'description', label: 'Notes', type: 'textarea', maxLength: 5000 },
  ];
  const initial: FormValues = {
    title: task?.title ?? source?.title ?? '',
    matterId: '',
    assignee: task?.assigned_to_membership_id ?? source?.assignee ?? membershipId,
    priority: task?.priority ?? source?.priority ?? 'normal',
    status: task?.status ?? 'open',
    dueAt: toLocalInput(task?.due_at, timezone),
    description: task?.description ?? source?.description ?? '',
  };

  const save = async (values: FormValues) => {
    const dueAt = values.dueAt ? fromLocalInput(values.dueAt, timezone) : undefined;
    const priority = values.priority as MatterPriority;
    if (task) {
      await tasksApi.update(task.id, {
        title: values.title, description: values.description, priority,
        dueAt: dueAt ?? (task.due_at ? null : undefined),
        status: values.status as TaskStatus,
        // Reassignment has its own permission rule, so only send a real change.
        assignedToMembershipId: values.assignee !== task.assigned_to_membership_id ? values.assignee : undefined,
      });
    } else {
      await tasksApi.create({
        title: values.title!, description: values.description || undefined, priority, dueAt,
        matterId: lockedMatter || values.matterId || undefined,
        assignedToMembershipId: values.assignee,
        sourceWorkItemId: source?.id,
      });
    }
    await refresh();
    toast(task ? 'Task updated.' : 'Task created.');
  };

  return <FormDialog title={task ? 'Edit task' : source ? 'Create task from request' : 'New task'} description={source ? 'Creating this task will mark the original request as triaged.' : undefined} fields={fields} initial={initial} submitLabel={task ? 'Save changes' : 'Create task'} onSubmit={save} onClose={onClose} />;
}

export function TaskList({ tasks }: { tasks: TaskRecord[] }) {
  const { timezone } = useWorkspace();
  const members = useMembers();
  const refresh = useRefresh();
  const toast = useToast();
  const [editing, setEditing] = useState<TaskRecord | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const complete = async (task: TaskRecord) => {
    if (busy) return;
    setBusy(task.id);
    try {
      await tasksApi.update(task.id, { status: 'completed' });
      await refresh();
      toast(`Completed “${task.title}”.`, 'success', {
        label: 'Undo',
        run: async () => {
          try {
            await tasksApi.update(task.id, { status: task.status });
            await refresh();
          } catch (error) {
            toast(getErrorMessage(error), 'error');
          }
        },
      });
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <TaskRows tasks={tasks} timezone={timezone} owner={members.name} busy={busy} onComplete={complete} onEdit={setEditing} />
      {editing && <TaskDialog task={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

export function TaskRows({ tasks, timezone, owner, busy, onComplete, onEdit }: {
  tasks: TaskRecord[];
  timezone: string;
  owner: (id: string) => string;
  busy?: string | null;
  onComplete: (task: TaskRecord) => void;
  onEdit: (task: TaskRecord) => void;
}) {
  return (
    <ul className="divide-y">
      {tasks.map(task => {
        const overdue = isOverdue(task);
        const done = !isOpenTask(task);
        return (
          <li key={task.id} className="flex items-start transition-colors hover:bg-muted/40">
            <button type="button" aria-label={done ? taskStatusLabels[task.status] : 'Complete ' + task.title}
              disabled={done || Boolean(busy)} onClick={() => onComplete(task)} className="group grid min-h-14 w-12 shrink-0 place-items-center focus-visible:-outline-offset-2">
              <span className={'grid size-5 place-items-center rounded-full border-2 transition-colors ' +
                (task.status === 'completed' ? 'border-success bg-success text-card' : 'border-muted-foreground/60 group-hover:border-success') +
                (busy === task.id ? ' animate-pulse bg-muted' : '')}>
                {task.status === 'completed' ? <Check className="size-3" /> : task.status === 'cancelled' ? <X className="size-3" /> : null}
              </span>
            </button>
            <button type="button" aria-haspopup="dialog" onClick={() => onEdit(task)}
              className="min-w-0 flex-1 space-y-2 py-4 pr-4 text-left focus-visible:-outline-offset-2">
              <span className="flex flex-wrap items-center gap-2">
                <span className={'text-sm font-semibold wrap-anywhere ' + (done ? 'text-muted-foreground line-through' : '')}>{task.title}</span>
                {task.priority !== 'normal' && <Badge tone={priorityTone[task.priority]}>{priorityLabels[task.priority]}</Badge>}
                {task.status !== 'open' && <Badge tone={task.status === 'blocked' ? 'warning' : task.status === 'completed' ? 'success' : 'neutral'}>{taskStatusLabels[task.status]}</Badge>}
              </span>
              <span className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                <span className={'inline-flex items-center gap-1.5 ' + (overdue ? 'font-medium text-destructive' : '')}>
                  <Clock3 className="size-3.5 shrink-0" />
                  {task.due_at ? (overdue ? 'Overdue · ' : 'Due ') + formatDateTime(task.due_at, timezone) : 'No due date'}
                </span>
                <span className="inline-flex min-w-0 items-center gap-1.5 wrap-anywhere"><UserRound className="size-3.5 shrink-0" />{owner(task.assigned_to_membership_id)}</span>
                {task.matters?.reference && <span>{task.matters.reference}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
