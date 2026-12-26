'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { FormDialog, toOptions, type Field, type FormValues } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { tasksApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/errors';
import { formatDateTime, fromLocalInput, priorityLabels, toLocalInput } from '@/lib/format';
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
  source?: { id: string; title: string; matterId: string | null };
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
    { name: 'assignee', label: 'Assigned to', type: 'select', required: true, options: members.optionsWith(task?.assigned_to_membership_id, membershipId) },
    { name: 'priority', label: 'Priority', type: 'select', required: true, options: toOptions(priorityLabels) },
    ...(task ? [{ name: 'status', label: 'Status', type: 'select' as const, required: true, options: toOptions(taskStatusLabels) }] : []),
    { name: 'dueAt', label: 'Due', type: 'datetime-local', hint: `Firm time (${timezone}).` },
    { more: true, name: 'description', label: 'Notes', type: 'textarea', maxLength: 5000 },
  ];
  const initial: FormValues = {
    title: task?.title ?? source?.title ?? '',
    matterId: '',
    assignee: task?.assigned_to_membership_id ?? membershipId,
    priority: task?.priority ?? 'normal',
    status: task?.status ?? 'open',
    dueAt: toLocalInput(task?.due_at, timezone),
    description: task?.description ?? '',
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

  return <FormDialog title={task ? 'Edit task' : 'New task'} fields={fields} initial={initial} submitLabel={task ? 'Save changes' : 'Create task'} onSubmit={save} onClose={onClose} />;
}

export function TaskList({ tasks }: { tasks: TaskRecord[] }) {
  const { timezone } = useWorkspace();
  const members = useMembers();
  const refresh = useRefresh();
  const toast = useToast();
  const [editing, setEditing] = useState<TaskRecord | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const complete = async (task: TaskRecord) => {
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
      <ul className="divide-y divide-border">
        {tasks.map((task) => {
          const done = !isOpenTask(task);
          const meta = [
            task.due_at ? `Due ${formatDateTime(task.due_at, timezone)}` : null,
            members.name(task.assigned_to_membership_id),
            task.matters?.reference,
            task.status !== 'open' ? taskStatusLabels[task.status] : null,
          ].filter(Boolean).join(', ');
          return (
            <li key={task.id} className="flex items-start">
              <button type="button" aria-label={`Complete ${task.title}`} disabled={done || busy === task.id} onClick={() => void complete(task)} className="group py-3 pl-4 pr-3">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${done ? 'border-success bg-success text-card' : 'border-muted-foreground/60 group-hover:border-foreground'} ${busy === task.id ? 'animate-pulse bg-muted' : ''}`}>
                  {done && <Check className="h-3 w-3" aria-hidden="true" />}
                </span>
              </button>
              <button type="button" onClick={() => setEditing(task)} className="min-w-0 flex-1 py-3 pr-4 text-left hover:bg-muted/50 active:bg-muted">
                <span className={`block text-sm font-semibold break-words ${done ? 'text-muted-foreground line-through' : ''}`}>{task.title}</span>
                <span className={`block text-xs ${isOverdue(task) ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {isOverdue(task) ? 'Overdue. ' : ''}{task.priority === 'high' || task.priority === 'urgent' ? `${priorityLabels[task.priority]} priority. ` : ''}{meta}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {editing && <TaskDialog task={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
