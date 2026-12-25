'use client';

import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge, Empty, Failed, FormDialog, Loading, LoadMore, PageHeader, Panel, Select, toOptions } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { clientsApi, mattersApi } from '@/lib/api';
import { formatDate, priorityLabels, priorityTone } from '@/lib/format';
import { matterStatusLabels } from '@/lib/matters';
import { useList, useRefresh, useWorkspace } from '@/lib/workspace';
import type { MatterPriority } from '@/types/api';

function NewMatter({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const refresh = useRefresh();
  const toast = useToast();
  const types = useQuery({ queryKey: ['matter-types'], queryFn: mattersApi.types });
  const clients = useQuery({ queryKey: ['clients', 'options'], queryFn: () => clientsApi.list({ limit: 200 }) });

  return (
    <FormDialog
      title="Open a matter"
      description="The reference number is assigned automatically."
      fields={[
        { name: 'title', label: 'Title', required: true, minLength: 3, maxLength: 180, placeholder: 'e.g. Okafor v. Lagos State' },
        { name: 'matterTypeId', label: 'Matter type', type: 'select', required: true, options: [{ value: '', label: 'Choose a type' }, ...(types.data ?? []).map((type) => ({ value: type.id, label: type.name }))] },
        { name: 'priority', label: 'Priority', type: 'select', required: true, options: toOptions(priorityLabels) },
        { name: 'clientId', label: 'Client', type: 'select', options: [{ value: '', label: 'Add later' }, ...(clients.data?.data ?? []).map((client) => ({ value: client.id, label: client.name }))] },
        { name: 'description', label: 'Summary', type: 'textarea', maxLength: 5000 },
      ]}
      initial={{ title: '', matterTypeId: '', priority: 'normal', clientId: '', description: '' }}
      submitLabel="Open matter"
      onSubmit={async (values) => {
        const response = await mattersApi.create({
          title: values.title!, matterTypeId: values.matterTypeId!, priority: values.priority as MatterPriority,
          clientId: values.clientId || undefined, description: values.description || undefined,
        });
        await refresh();
        toast('Matter opened.');
        router.push(`/dashboard/matters/${response.data.data.id}`);
      }}
      onClose={onClose}
    />
  );
}

export default function MattersPage() {
  const { timezone, role } = useWorkspace();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const [creating, setCreating] = useState(false);
  const term = useDeferredValue(search.trim());
  const list = useList(['matters', 'list'], mattersApi.list, { search: term || undefined, status: status || undefined });
  const canCreate = role === 'principal' || role === 'lawyer';

  return (
    <>
      <PageHeader title="Matters" description="Files you have access to." action={canCreate && <Button onClick={() => setCreating(true)}><Plus /> New matter</Button>} />
      <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title or reference" aria-label="Search matters" className="h-10" />
        <Select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="active">Active</option>
          {toOptions(matterStatusLabels).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          <option value="">All statuses</option>
        </Select>
      </div>
      <Panel>
        {list.isLoading ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => void list.refetch()} />
          : list.rows.length === 0 ? <Empty title="No matters here">{canCreate ? 'Open a matter to get started.' : 'Ask a principal or lead lawyer to give you access.'}</Empty>
          : (
            <>
              <ul className="divide-y divide-border">
                {list.rows.map((matter) => (
                  <li key={matter.id}>
                    <Link href={`/dashboard/matters/${matter.id}`} className="block px-4 py-3 hover:bg-muted/50">
                      <p className="text-xs font-medium text-brass">{matter.reference}</p>
                      <p className="text-sm font-semibold">{matter.title}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <Badge>{matterStatusLabels[matter.status]}</Badge>
                        {matter.priority !== 'normal' && <Badge tone={priorityTone[matter.priority]}>{priorityLabels[matter.priority]}</Badge>}
                        <span>{matter.matter_types?.name}</span>
                        <span>{matter.matter_parties.find((party) => party.is_primary)?.party_name}</span>
                        <span>Updated {formatDate(matter.updated_at, timezone)}</span>
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
              <LoadMore {...list.more} />
            </>
          )}
      </Panel>
      {creating && <NewMatter onClose={() => setCreating(false)} />}
    </>
  );
}
