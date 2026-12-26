'use client';

import { useDeferredValue, useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmDialog, Empty, Failed, FormDialog, Loading, LoadMore, PageHeader, Panel, Select, type Confirmation } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { clientsApi } from '@/lib/api';
import { useList, useRefresh, useWorkspace } from '@/lib/workspace';
import type { ClientRecord } from '@/types/api';

export default function ClientsPage() {
  const { role } = useWorkspace();
  const refresh = useRefresh();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState('');
  const [editing, setEditing] = useState<ClientRecord | 'new' | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const term = useDeferredValue(search.trim());
  const list = useList(['clients'], clientsApi.list, { search: term || undefined, archived: archived || undefined });
  const current = editing && editing !== 'new' ? editing : null;
  const canAdd = role === 'principal' || role === 'lawyer' || role === 'administrator' || role === 'clerk';

  const toggleArchive = (client: ClientRecord) => {
    const archive = !client.archived_at;
    setConfirmation({
      title: archive ? 'Archive client?' : 'Restore client?',
      body: archive ? `${client.name} will leave the active list. Matter records are kept.` : `${client.name} will return to the active list.`,
      label: archive ? 'Archive' : 'Restore',
      run: async () => { await clientsApi.update(client.id, { archived: archive }); await refresh(); toast(archive ? 'Client archived.' : 'Client restored.'); },
    });
  };

  return (
    <>
      <PageHeader title="Clients" description="People and organisations the firm acts for." action={canAdd && <Button onClick={() => setEditing('new')}><Plus /> Add client</Button>} />
      <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name" aria-label="Search clients" className="h-10" />
        <Select aria-label="Show" value={archived} onChange={(event) => setArchived(event.target.value)}>
          <option value="">Active</option><option value="true">Archived</option>
        </Select>
      </div>
      <Panel>
        {list.isLoading ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => void list.refetch()} />
          : list.rows.length === 0 ? <Empty title="No clients here">{canAdd ? 'Add your first client.' : 'You see clients linked to matters you can access.'}</Empty>
          : (
            <>
              <ul className="divide-y divide-border">
                {list.rows.map((client) => (
                  <li key={client.id}>
                    <button type="button" onClick={() => setEditing(client)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50 active:bg-muted">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">{client.name}</span>
                        {client.contact_info && <span className="block break-words text-xs text-muted-foreground">{client.contact_info}</span>}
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
      {editing && (
        <FormDialog
          title={current ? 'Edit client' : 'Add client'}
          fields={[
            { name: 'name', label: 'Name', required: true, minLength: 2, maxLength: 180 },
            { name: 'contact_info', label: 'Contact details', type: 'textarea', maxLength: 500, placeholder: 'Phone, email or address' },
          ]}
          initial={{ name: current?.name ?? '', contact_info: current?.contact_info ?? '' }}
          submitLabel={current ? 'Save changes' : 'Add client'}
          actions={current ? [{ label: current.archived_at ? 'Restore client' : 'Archive client', run: () => { setEditing(null); toggleArchive(current); } }] : undefined}
          onSubmit={async (values, confirmed) => {
            const data = { name: values.name!, contact_info: values.contact_info! };
            if (current) await clientsApi.update(current.id, data);
            else await clientsApi.create({ ...data, confirmed });
            await refresh();
            toast(current ? 'Client updated.' : 'Client added.');
          }}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
