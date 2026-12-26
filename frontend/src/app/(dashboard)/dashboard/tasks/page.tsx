'use client';

import { useDeferredValue, useState } from 'react';
import { Plus } from 'lucide-react';
import { Incoming } from '@/components/records/incoming';
import { TaskDialog, TaskList, taskStatusLabels } from '@/components/records/tasks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Empty, Failed, Loading, LoadMore, PageHeader, Panel, Select, toOptions } from '@/components/ui/kit';
import { tasksApi } from '@/lib/api';
import { useList } from '@/lib/workspace';

export default function TasksPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const [due, setDue] = useState('');
  const [creating, setCreating] = useState(false);
  const term = useDeferredValue(search.trim());
  const list = useList(['tasks'], tasksApi.list, { search: term || undefined, status: status || undefined, due: due || undefined });

  return (
    <>
      <PageHeader title="Tasks" description="Assigned actions and due dates." action={<Button onClick={() => setCreating(true)}><Plus /> New task</Button>} />
      <div className="grid grid-cols-2 gap-2 [&>input]:col-span-2 sm:grid-cols-[1fr_12rem_12rem] sm:[&>input]:col-span-1">
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks" aria-label="Search tasks" className="h-10" />
        <Select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="active">Active</option>
          {toOptions(taskStatusLabels).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          <option value="">All statuses</option>
        </Select>
        <Select aria-label="Due date" value={due} onChange={(event) => setDue(event.target.value)}>
          <option value="">Any due date</option>
          <option value="overdue">Overdue</option>
          <option value="upcoming">Upcoming</option>
          <option value="unscheduled">No due date</option>
        </Select>
      </div>
      <Incoming />
      <Panel>
        {list.isLoading ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => void list.refetch()} />
          : list.rows.length === 0 ? <Empty title="No tasks here">Change the filters, or create a task.</Empty>
          : <><TaskList tasks={list.rows} /><LoadMore {...list.more} /></>}
      </Panel>
      {creating && <TaskDialog onClose={() => setCreating(false)} />}
    </>
  );
}
