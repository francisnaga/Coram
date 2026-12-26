'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { TaskDialog } from '@/components/records/tasks';
import { FormDialog, Panel, toOptions, type Field } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { workItemsApi } from '@/lib/api';
import { formatDate, priorityLabels } from '@/lib/format';
import { useMatterOptions, useMembers, useRefresh, useWorkspace } from '@/lib/workspace';
import type { MatterPriority, WorkItemRecord, WorkItemSourceType, WorkItemStatus } from '@/types/api';

const sourceLabels: Record<WorkItemSourceType, string> = {
  new_client_request: 'New client request', court_notice: 'Court notice', client_instruction: 'Client instruction',
  incoming_document: 'Incoming document', email: 'Email', approval_request: 'Approval request', other: 'Other',
};
const statusLabels: Record<WorkItemStatus, string> = {
  new: 'New', in_review: 'In review', waiting: 'Waiting', triaged: 'Triaged', dismissed: 'Dismissed',
};

function ItemDialog({ item, onClose, onTask }: { item?: WorkItemRecord; onClose: () => void; onTask?: () => void }) {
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
      title={item ? 'Incoming item' : 'New incoming item'}
      description={[item?.title, item?.description].filter(Boolean).join('. ') || undefined}
      fields={fields}
      initial={{
        title: '', sourceType: 'client_instruction', description: '', note: '',
        status: item ? (item.status === 'new' ? 'triaged' : item.status) : 'new',
        priority: item?.priority ?? 'normal', matterId: item?.matter_id ?? '',
        assignee: item?.assigned_to_membership_id ?? membershipId,
      }}
      submitLabel={item ? 'Save' : 'Add'}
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

/** Court notices and requests nobody has turned into work yet. Hidden when there is nothing waiting. */
export function Incoming() {
  const { timezone } = useWorkspace();
  const [dialog, setDialog] = useState<{ item: WorkItemRecord; task?: boolean } | null>(null);
  const items = useQuery({ queryKey: ['work-items', 'incoming'], queryFn: () => workItemsApi.list({ status: 'active', limit: 20 }) });
  const rows = items.data?.data ?? [];
  if (!rows.length && !dialog) return null;

  return (
    <>
      <Panel title="Incoming">
        <ul className="divide-y divide-border">
          {rows.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => setDialog({ item })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50 active:bg-muted">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold break-words">{item.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {[sourceLabels[item.source_type], formatDate(item.received_at, timezone), item.matters?.reference].filter(Boolean).join(', ')}
                  </span>
                  {(item.priority === 'high' || item.priority === 'urgent') && <span className="block text-xs text-warning">{priorityLabels[item.priority]} priority</span>}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </Panel>
      {dialog && (dialog.task
        ? <TaskDialog source={{ id: dialog.item.id, title: dialog.item.title, matterId: dialog.item.matter_id }} onClose={() => setDialog(null)} />
        : <ItemDialog item={dialog.item} onClose={() => setDialog(null)}
            onTask={['new', 'in_review', 'waiting'].includes(dialog.item.status) ? () => setDialog({ item: dialog.item, task: true }) : undefined} />)}
    </>
  );
}
