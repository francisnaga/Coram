'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Inbox } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { TaskDialog } from '@/components/records/tasks';
import { Badge, Failed, FormDialog, Panel, toOptions, type Field, type FormValues } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { workItemsApi } from '@/lib/api';
import { formatDate, priorityLabels, priorityTone } from '@/lib/format';
import { useMatterOptions, useMembers, useRefresh, useWorkspace } from '@/lib/workspace';
import type { MatterPriority, WorkItemRecord, WorkItemSourceType, WorkItemStatus } from '@/types/api';

export const sourceLabels: Record<WorkItemSourceType, string> = {
  new_client_request: 'New client request', court_notice: 'Court notice', client_instruction: 'Client instruction',
  incoming_document: 'Incoming document', email: 'Email', approval_request: 'Approval request', other: 'Other',
};
export const statusLabels: Record<WorkItemStatus, string> = {
  new: 'New', in_review: 'In review', waiting: 'Waiting', triaged: 'Triaged', dismissed: 'Dismissed',
};

function ItemDialog({ item, onClose, onTask }: { item?: WorkItemRecord; onClose: () => void; onTask?: (values: FormValues) => void }) {
  const { membershipId } = useWorkspace();
  const matters = useMatterOptions();
  const members = useMembers();
  const refresh = useRefresh();
  const toast = useToast();
  const matterOptions = [...(item?.matter_id ? [] : [{ value: '', label: 'No matter yet' }]), ...(matters.data ?? [])];

  const fields: Field[] = [
    ...(!item ? [
      { name: 'title', label: 'What came in?', required: true, minLength: 3, maxLength: 180 },
      { name: 'sourceType', label: 'Source', type: 'select' as const, required: true, options: toOptions(sourceLabels) },
    ] : [
      { name: 'status', label: 'Status', type: 'select' as const, required: true, options: toOptions(statusLabels) },
    ]),
    { name: 'priority', label: 'Priority', type: 'select', required: true, options: toOptions(priorityLabels) },
    { name: 'matterId', label: 'Matter', type: 'select', options: matterOptions },
    { name: 'assignee', label: 'Assigned to', type: 'select', required: true, options: members.optionsWith(item?.assigned_to_membership_id, membershipId) },
    item
      ? { name: 'note', label: 'Note', type: 'textarea', maxLength: 2000, hint: 'Required when dismissing.' }
      : { name: 'description', label: 'Details', type: 'textarea', maxLength: 5000 },
  ];

  return (
    <FormDialog
      title={item ? 'Review request' : 'Add to work queue'}
      description={[item?.title, item?.description].filter(Boolean).join('. ') || undefined}
      fields={fields}
      initial={{
        title: '', sourceType: 'client_instruction', description: '', note: item?.triage_note ?? '',
        status: item?.status ?? 'new',
        priority: item?.priority ?? 'normal', matterId: item?.matter_id ?? '',
        assignee: item?.assigned_to_membership_id ?? membershipId,
      }}
      submitLabel={item ? 'Save changes' : 'Add to queue'}
      actions={onTask ? [{ label: 'Create task', run: onTask }] : undefined}
      onSubmit={async (values) => {
        const priority = values.priority as MatterPriority;
        if (item) {
          if (values.status === 'dismissed' && (values.note ?? '').length < 3) throw new Error('Add a short note before dismissing.');
          await workItemsApi.update(item.id, {
            status: values.status as WorkItemStatus, priority,
            matterId: values.matterId && values.matterId !== item.matter_id ? values.matterId : undefined,
            assignedToMembershipId: values.assignee !== item.assigned_to_membership_id ? values.assignee : undefined,
            triageNote: values.note || undefined,
          });
        } else {
          await workItemsApi.create({
            title: values.title!, sourceType: values.sourceType as WorkItemSourceType, priority,
            matterId: values.matterId || undefined, assignedToMembershipId: values.assignee,
            description: values.description || undefined,
          });
        }
        await refresh();
        toast(item ? 'Saved.' : 'Added.');
      }}
      onClose={onClose}
    />
  );
}

export function QueueDialog({ item, onClose }: { item?: WorkItemRecord; onClose: () => void }) {
  const [draft, setDraft] = useState<FormValues | null>(null);
  if (item && draft) return (
    <TaskDialog source={{
      id: item.id, title: item.title, matterId: item.matter_id || draft.matterId || null,
      priority: draft.priority as MatterPriority, assignee: draft.assignee!,
      description: [item.description, draft.note?.trim()].filter(Boolean).join('\n\n'),
    }} onClose={onClose} />
  );
  return <ItemDialog item={item} onClose={onClose}
    onTask={item && ['new', 'in_review', 'waiting'].includes(item.status) ? setDraft : undefined} />;
}

export function QueueRows({ rows, timezone, owner, onOpen }: {
  rows: WorkItemRecord[];
  timezone: string;
  owner: (id: string | null) => string;
  onOpen: (item: WorkItemRecord) => void;
}) {
  return (
    <ul className="divide-y">
      {rows.map(item => (
        <li key={item.id}>
          <button type="button" aria-haspopup="dialog" onClick={() => onOpen(item)}
            className="flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-muted/50 focus-visible:-outline-offset-2">
            <span className="hidden size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary sm:grid"><Inbox className="size-5" /></span>
            <span className="min-w-0 flex-1 space-y-1.5 wrap-anywhere">
              <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {sourceLabels[item.source_type]}
                <Badge tone={item.status === 'waiting' ? 'warning' : item.status === 'triaged' ? 'success' : 'neutral'}>{statusLabels[item.status]}</Badge>
                {item.priority !== 'normal' && <Badge tone={priorityTone[item.priority]}>{priorityLabels[item.priority]}</Badge>}
              </span>
              <span className="block text-sm font-semibold">{item.title}</span>
              {item.description && <span className="line-clamp-2 text-sm text-muted-foreground">{item.description}</span>}
              <span className="block text-xs text-muted-foreground">
                {['Received ' + formatDate(item.received_at, timezone), owner(item.assigned_to_membership_id), item.matters?.reference].filter(Boolean).join(' · ')}
              </span>
              {item.triage_note && <span className="block text-xs text-muted-foreground">Note: {item.triage_note}</span>}
              {item.tasks?.map(task => <span key={task.id} className="block text-xs text-success">Task: {task.title} ({task.status.replace('_', ' ')})</span>)}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Incoming() {
  const { timezone } = useWorkspace();
  const members = useMembers();
  const [item, setItem] = useState<WorkItemRecord | null>(null);
  const items = useQuery({ queryKey: ['work-items', 'incoming', 3], queryFn: () => workItemsApi.list({ status: 'active', limit: 3 }) });
  if (items.isError) return <Panel title="Incoming work"><Failed error={items.error} retry={() => void items.refetch()} /></Panel>;
  const rows = items.data?.data ?? [];
  if (!rows.length && !item) return null;
  return (
    <Panel title={'Incoming work (' + items.data?.page.total + ')'} action={<Link className="text-sm font-medium hover:underline" href="/dashboard/work-queue">View queue</Link>}>
      <QueueRows rows={rows} timezone={timezone} owner={members.name} onOpen={setItem} />
      {item && <QueueDialog item={item} onClose={() => setItem(null)} />}
    </Panel>
  );
}
