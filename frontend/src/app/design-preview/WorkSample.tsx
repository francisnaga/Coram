import { useState } from 'react';
import { QueueRows } from '@/components/records/incoming';
import { isOpenTask, isOverdue, TaskRows } from '@/components/records/tasks';
import { WorkRegister } from '@/components/records/WorkRegister';
import { ConfirmDialog, type Confirmation } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import type { TaskRecord, WorkItemRecord } from '@/types/api';

const timezone = 'Africa/Lagos';
const owner = (id: string | null) => id === 'ada' ? 'Ada Bello' : 'T. Okafor';
const requests: WorkItemRecord[] = [
  { id: '1', title: 'Review new client enquiry', source_type: 'new_client_request', description: 'Arrange an initial consultation.', status: 'new', priority: 'high', received_at: '2026-12-10T10:00:00Z', matter_id: null, assigned_to_membership_id: 'ada', triage_note: null, triaged_at: null },
  { id: '2', title: 'Confirm hearing notice', source_type: 'court_notice', description: 'Compare the notice with the court diary.', status: 'in_review', priority: 'urgent', received_at: '2026-12-09T09:30:00Z', matter_id: null, assigned_to_membership_id: 'tola', triage_note: null, triaged_at: null },
];

type Props = {
  queue: boolean;
  tasks: string[];
  completed: number[];
  converted: Record<string, number>;
  mark: (index: number, done: boolean) => void;
  convert: (id: string, title: string) => void;
  add: () => void;
};

export function WorkSample({ queue, tasks, completed, converted, mark, convert, add }: Props) {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const toast = useToast();
  const match = <T extends WorkItemRecord | TaskRecord,>(rows: T[], filters: Record<string, string | number | undefined>) =>
    rows.filter(row => {
      const active = 'due_at' in row ? isOpenTask(row) : ['new', 'in_review', 'waiting'].includes(row.status);
      if (filters.status && (filters.status === 'active' ? !active : row.status !== filters.status)) return false;
      if (filters.priority && filters.priority !== row.priority) return false;
      if ('source_type' in row && filters.sourceType && filters.sourceType !== row.source_type) return false;
      if ('due_at' in row && filters.due && (!active || filters.due !== (!row.due_at ? 'unscheduled' : isOverdue(row) ? 'overdue' : 'upcoming'))) return false;
      return row.title.toLowerCase().includes(String(filters.search ?? '').toLowerCase());
    });
  const work: WorkItemRecord[] = requests.map(row => converted[row.id] === undefined ? row : { ...row, status: 'triaged' });
  const records: TaskRecord[] = tasks.map((title, index) => {
    const source = requests.find(row => converted[row.id] === index);
    return {
      id: String(index), title, status: completed.includes(index) ? 'completed' : index === 1 ? 'in_progress' : 'open',
      priority: source?.priority ?? (index === 0 ? 'urgent' : 'normal'),
      assigned_to_membership_id: source?.assigned_to_membership_id ?? (index === 1 ? 'tola' : 'ada'),
      description: source?.description ?? null, completed_at: null, matter_id: null, source_work_item_id: source?.id ?? null,
      due_at: index === 0 ? '2026-01-08T11:00:00Z' : index === 1 ? '2028-01-14T11:00:00Z' : null,
    };
  });
  function page<T extends TaskRecord | WorkItemRecord>(rows: T[]) {
    return async (filters: Record<string, string | number | undefined>) => {
      const matched = match(rows, filters);
      const offset = Number(filters.offset);
      const limit = Number(filters.limit);
      return { data: matched.slice(offset, offset + limit), page: { total: matched.length, offset, limit } };
    };
  }
  const finish = (task: TaskRecord, done: boolean) => {
    mark(Number(task.id), done);
    toast(done ? 'Sample task completed.' : 'Sample task reopened.', 'success', done ? {
      label: 'Undo', run: () => mark(Number(task.id), false),
    } : undefined);
  };
  return (
    <>
      {queue ? (
        <WorkRegister<WorkItemRecord> queue sampleVersion={JSON.stringify(converted)} load={page(work)}>
          {rows => <QueueRows rows={rows} timezone={timezone} owner={owner} onOpen={item => setConfirmation({
            title: item.title, body: item.status === 'triaged' ? 'This sample request already has a task.' : 'Create an assigned task in this preview?',
            label: item.status === 'triaged' ? 'Close' : 'Create task',
            run: async () => {
              if (item.status === 'triaged') return;
              convert(item.id, item.title);
              toast('Sample task created.');
            },
          })} />}
        </WorkRegister>
      ) : (
        <WorkRegister<TaskRecord> sampleVersion={JSON.stringify([tasks.length, completed, converted])} load={page(records)} onCreate={add}>
          {rows => <TaskRows tasks={rows} timezone={timezone} owner={owner} onComplete={task => finish(task, true)}
            onEdit={task => setConfirmation({
              title: task.title, body: 'Assigned to ' + owner(task.assigned_to_membership_id),
              label: isOpenTask(task) ? 'Complete task' : 'Reopen task',
              run: async () => finish(task, isOpenTask(task)),
            })} />}
        </WorkRegister>
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
