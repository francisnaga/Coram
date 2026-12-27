'use client';

import { useState } from 'react';
import { QueueDialog, QueueRows } from '@/components/records/incoming';
import { WorkRegister } from '@/components/records/WorkRegister';
import { workItemsApi } from '@/lib/api';
import { useMembers, useWorkspace } from '@/lib/workspace';
import type { WorkItemRecord } from '@/types/api';

export default function WorkQueuePage() {
  const { timezone } = useWorkspace();
  const members = useMembers();
  const [dialog, setDialog] = useState<WorkItemRecord | 'new' | null>(null);
  return (
    <>
      <WorkRegister queue load={workItemsApi.list} onCreate={() => setDialog('new')}>
        {rows => <QueueRows rows={rows} timezone={timezone} owner={members.name} onOpen={setDialog} />}
      </WorkRegister>
      {dialog && <QueueDialog item={dialog === 'new' ? undefined : dialog} onClose={() => setDialog(null)} />}
    </>
  );
}
