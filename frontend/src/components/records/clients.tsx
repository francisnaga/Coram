'use client';

import { useDeferredValue, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, CalendarDays, ChevronRight, ContactRound, Pencil, Plus, Search, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/dialog';
import { Badge, ConfirmDialog, Failed, FormDialog, Loading, LoadMore, Panel, type Confirmation } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { formatDate } from '@/lib/format';
import { useList } from '@/lib/workspace';
import type { ClientInput, ClientRecord, Page } from '@/types/api';

type ClientSource = {
  list: (filters: Record<string, string | number | undefined>) => Promise<Page<ClientRecord>>;
  create: (data: ClientInput) => Promise<unknown>;
  update: (id: string, data: Partial<ClientInput> & { archived?: boolean }) => Promise<unknown>;
};

function Initials({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words.at(-1) : ''].map(word => Array.from(word || '')[0]).join('');
  return <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold uppercase text-foreground">{initials}</span>;
}

export function ClientDirectory({ api, cacheKey, timezone, canManage, sample = false }: {
  api: ClientSource; cacheKey: string; timezone: string; canManage: boolean; sample?: boolean;
}) {
  const toast = useToast();
  const cache = useQueryClient();
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const [profile, setProfile] = useState<ClientRecord | null>(null);
  const [editing, setEditing] = useState<ClientRecord | 'new' | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const term = useDeferredValue(search.trim());
  const key = sample ? 'sample-clients' : 'clients';
  const list = useList([key, cacheKey], api.list, { search: term || undefined, archived: archived ? 'true' : undefined });
  const loading = list.isLoading || list.isPlaceholderData || search.trim() !== term;
  const current = editing && editing !== 'new' ? editing : null;
  const refresh = () => cache.invalidateQueries(sample ? { queryKey: [key, cacheKey] } : {});

  function toggleArchive(client: ClientRecord) {
    const archive = !client.archived_at;
    setProfile(null);
    setConfirmation({
      title: archive ? 'Archive client?' : 'Restore client?',
      body: archive ? client.name + ' will move to Archived. Their matters and contact details will be kept.' : client.name + ' will return to the active directory.',
      label: archive ? 'Archive client' : 'Restore client',
      run: async () => {
        await api.update(client.id, { archived: archive });
        await refresh();
        toast(archive ? 'Client archived.' : 'Client restored.');
      },
    });
  }

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Clients</h1>
          <p className="mt-1 text-sm text-muted-foreground">{sample ? 'Sample records · Changes reset on refresh' : 'People and organisations your firm represents.'}</p>
        </div>
        {canManage && <Button onClick={() => setEditing('new')}><Plus />Add client</Button>}
      </header>
      <Panel className="shadow-[0_12px_32px_-24px_rgba(61,40,22,0.28)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
          <div className="flex rounded-lg bg-muted p-1" role="group" aria-label="Client status">
            {[false, true].map(value => (
              <button type="button" key={String(value)} aria-pressed={archived === value} onClick={() => setArchived(value)}
                className="min-h-10 rounded-md px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm sm:min-h-8">
                {value ? 'Archived' : 'Active'}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by name" aria-label="Search clients" className="px-10 sm:h-10" />
            {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')} className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-md hover:bg-muted"><X className="size-4" /></button>}
          </div>
        </div>
        {list.isError ? <Failed error={list.error} retry={() => void list.refetch()} /> : loading ? <Loading /> : (
          <>
            <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-3 text-xs font-medium text-muted-foreground" role="status">
              <Users className="size-4" />{list.total} {term ? 'matching' : archived ? 'archived' : 'active'} {list.total === 1 ? 'client' : 'clients'}
            </div>
            {!list.rows.length ? (
              <div className="px-5 py-14 text-center">
                <ContactRound className="mx-auto mb-4 size-9 text-primary" />
                <h2 className="font-semibold">{term ? 'No matching clients' : archived ? 'No archived clients' : 'No active clients yet'}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{term ? 'Try another name or switch lists.' : archived ? 'Clients you archive can be restored here.' : canManage ? 'Add a person or organisation to start your directory.' : 'Clients you have access to will appear here.'}</p>
                {term && <Button variant="outline" className="mt-4" onClick={() => setSearch('')}>Clear search</Button>}
              </div>
            ) : (
              <ul className="divide-y">
                {list.rows.map(client => (
                  <li key={client.id}>
                    <button type="button" onClick={() => setProfile(client)} aria-haspopup="dialog"
                      className="group flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-muted/50 focus-visible:-outline-offset-2">
                      <Initials name={client.name} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{client.name}</span>
                        <span className="mt-1 block truncate text-xs text-muted-foreground">{client.contact_info || 'No contact details'}</span>
                      </span>
                      <span className="hidden text-xs text-muted-foreground sm:block">{client.archived_at ? 'Archived' : 'Added'} {formatDate(client.archived_at || client.created_at, timezone)}</span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <LoadMore {...list.more} />
          </>
        )}
      </Panel>
      {profile && (
        <Modal open title="Client profile" onClose={() => setProfile(null)}>
          <div className="flex items-center gap-3">
            <Initials name={profile.name} />
            <h2 className="min-w-0 flex-1 text-lg font-semibold wrap-anywhere">{profile.name}</h2>
            <Badge tone={profile.archived_at ? 'neutral' : 'success'}>{profile.archived_at ? 'Archived' : 'Active'}</Badge>
          </div>
          <dl className="my-5 space-y-4 rounded-lg bg-muted/60 p-4 text-sm">
            <div>
              <dt className="mb-1 flex items-center gap-2 font-medium"><ContactRound className="size-4" />Contact details</dt>
              <dd className="whitespace-pre-wrap wrap-anywhere">{profile.contact_info || 'No contact details'}</dd>
            </div>
            <div>
              <dt className="mb-1 flex items-center gap-2 font-medium"><CalendarDays className="size-4" />Added</dt>
              <dd>{formatDate(profile.created_at, timezone)}</dd>
            </div>
            {profile.archived_at && <div><dt className="font-medium">Archived</dt><dd>{formatDate(profile.archived_at, timezone)}</dd></div>}
          </dl>
          {canManage && <div className="flex flex-wrap justify-between gap-2 border-t pt-4">
            <Button variant="outline" onClick={() => toggleArchive(profile)}>
              {profile.archived_at ? <><ArchiveRestore />Restore client</> : <><Archive />Archive client</>}
            </Button>
            <Button onClick={() => { setEditing(profile); setProfile(null); }}><Pencil />Edit client</Button>
          </div>}
        </Modal>
      )}
      {editing && (
        <FormDialog title={current ? 'Edit client' : 'Add client'} description="Keep legal instructions and case notes in the matter file."
          fields={[
            { name: 'name', label: 'Full name or organisation', required: true, minLength: 2, maxLength: 180, placeholder: 'e.g. Cedar Holdings' },
            { name: 'contact_info', label: 'Contact details', type: 'textarea', maxLength: 500, placeholder: 'Phone, email or address', hint: 'Use a separate line for each contact detail.' },
          ]}
          initial={{ name: current?.name ?? '', contact_info: current?.contact_info ?? '' }}
          submitLabel={current ? 'Save changes' : 'Add client'}
          onSubmit={async (values, confirmed) => {
            const data = { name: values.name!, contact_info: values.contact_info! };
            if (data.name.length < 2) throw new Error('Enter at least two characters for the client name.');
            if (current) await api.update(current.id, data);
            else {
              await api.create({ ...data, confirmed });
              setArchived(false);
              setSearch('');
            }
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
