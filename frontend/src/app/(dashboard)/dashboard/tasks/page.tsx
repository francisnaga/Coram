'use client';

import { useState } from 'react';
import { Incoming } from '@/components/records/incoming';
import { TaskDialog, TaskList } from '@/components/records/tasks';
import { WorkRegister } from '@/components/records/WorkRegister';
import { tasksApi } from '@/lib/api';

export default function TasksPage() {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <WorkRegister load={tasksApi.list} onCreate={() => setCreating(true)}>
        {rows => <TaskList tasks={rows} />}
      </WorkRegister>
      <Incoming />
      {creating && <TaskDialog onClose={() => setCreating(false)} />}
    </>
  );
}
