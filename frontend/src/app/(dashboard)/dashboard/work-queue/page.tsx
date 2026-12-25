'use client';

import { useDeferredValue, useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { TaskDialog } from '@/components/records/tasks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Empty, Failed, FormDialog, Loading, LoadMore, PageHeader, Panel, Select, toOptions, type Field } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { workItemsApi } from '@/lib/api';
import { formatDate, priorityLabels } from '@/lib/format';
import { useList, useMatterOptions, useMembers, useRefresh, useWorkspace } from '@/lib/workspace';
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
      ? { name: 'note', label: 'Triage note', type: 'textarea', maxLength: 2000, hint: 'Required when dismissing.' }
      : { name: 'description', label: 'Details', type: 'textarea', maxLength: 5000 },
  ];

  return (
    <FormDialog
      title={item ? 'Triage' : 'New work item'}
      description={[item?.title, item?.description].filter(Boolean).join('. ') || undefined}
      fields={fields}
      initial={{
        title: '', sourceType: 'client_instruction', description: '', note: '',
        status: item ? (item.status === 'new' ? 'triaged' : item.status) : 'new',
        priority: item?.priority ?? 'normal', matterId: item?.matter_id ?? '',
        assignee: item?.assigned_to_membership_id ?? membershipId,
      }}
      submitLabel={item ? 'Save' : 'Add to queue'}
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
        toast(item ? 'Work item updated.' : 'Added to the queue.');
      }}
      onClose={onClose}
    />
  );
}

export default function WorkQueuePage() {
  const { timezone } = useWorkspace();
  const members = useMembers();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const [dialog, setDialog] = useState<{ item?: WorkItemRecord; task?: boolean } | null>(null);
  const term = useDeferredValue(search.trim());
  const list = useList(['work-items'], workItemsApi.list, { search: term || undefined, status: status || undefined });

  return (
    <>
      <PageHeader title="Work queue" description="Everything that has come in and needs a decision." action={<Button onClick={() => setDialog({})}><Plus /> Add item</Button>} />
      <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search the queue" aria-label="Search the queue" className="h-10" />
        <Select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="active">Needs attention</option>
          {toOptions(statusLabels).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          <option value="">Everything</option>
        </Select>
      </div>
      <Panel>
        {list.isLoading ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => void list.refetch()} />
          : list.rows.length === 0 ? <Empty title="Nothing waiting">New instructions, notices and requests go here.</Empty>
          : (
            <>
              <ul className="divide-y divide-border">
                {list.rows.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => setDialog({ item })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50 active:bg-muted">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold break-words">{item.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {[sourceLabels[item.source_type], formatDate(item.received_at, timezone), members.name(item.assigned_to_membership_id), item.matters?.reference, item.status !== 'new' ? statusLabels[item.status] : null].filter(Boolean).join(', ')}
                        </span>
                        {(item.priority === 'high' || item.priority === 'urgent') && <span className="block text-xs text-warning">{priorityLabels[item.priority]} priority</span>}
                        {item.description && <span className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item.description}</span>}
                        {item.triage_note && <span className="block text-xs text-muted-foreground">Note: {item.triage_note}</span>}
                        {item.tasks?.map((task) => <span key={task.id} className="block text-xs text-muted-foreground">Task: {task.title} ({task.status.replace('_', ' ')})</span>)}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <LoadMore {...list.more} />
            </>
          )}
      </Panel>
      {dialog && (dialog.task && dialog.item
        ? <TaskDialog source={{ id: dialog.item.id, title: dialog.item.title, matterId: dialog.item.matter_id }} onClose={() => setDialog(null)} />
        : <ItemDialog item={dialog.item} onClose={() => setDialog(null)}
            onTask={dialog.item && ['new', 'in_review', 'waiting'].includes(dialog.item.status) ? () => setDialog({ item: dialog.item, task: true }) : undefined} />)}
    </>
  );
}
