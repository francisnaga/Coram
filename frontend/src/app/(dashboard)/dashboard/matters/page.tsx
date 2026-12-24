'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BriefcaseBusiness, Plus, Search, X } from 'lucide-react';
import axios from 'axios';
import { mattersApi, clientsApi, firmsApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { MatterInput, MatterPriority, MatterStatus } from '@/types/api';

const priorityLabel: Record<MatterPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

const statusLabel: Record<MatterStatus, string> = {
  open: 'Open',
  on_hold: 'On hold',
  completed: 'Completed',
  archived: 'Archived',
};

const getErrorMessage = (error: unknown) => {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || 'The request could not be completed.';
  }
  return error instanceof Error ? error.message : 'The request could not be completed.';
};

export default function MattersPage() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState<MatterInput>({
    title: '',
    matterTypeId: '',
    priority: 'normal',
    description: '',
  });

  const filters = useMemo(() => ({
    search: search.trim() || undefined,
    status: status === 'all' ? undefined : status,
  }), [search, status]);

  const mattersQuery = useQuery({
    queryKey: ['matters', filters],
    queryFn: async () => (await mattersApi.list(filters)).data.data,
  });

  const typesQuery = useQuery({
    queryKey: ['matter-types'],
    queryFn: async () => (await mattersApi.types()).data.data,
  });

  const firmsQuery = useQuery({
    queryKey: ['firms'],
    queryFn: async () => (await firmsApi.list()).data.data,
  });

  const activeFirm = firmsQuery.data?.length === 1 ? firmsQuery.data[0] : undefined;
  const canCreateMatter = activeFirm?.membership.role === 'principal' || activeFirm?.membership.role === 'lawyer';

  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: async () => (await clientsApi.list()).data,
  });

  const createMutation = useMutation({
    mutationFn: (payload: MatterInput) => mattersApi.create(payload),
    onSuccess: async (response) => {
      await queryClient.invalidateQueries({ queryKey: ['matters'] });
      setIsCreateOpen(false);
      setForm({
        title: '',
        matterTypeId: typesQuery.data?.[0]?.id ?? '',
        priority: 'normal',
        description: '',
      });
      router.push('/dashboard/matters/' + response.data.data.id);
    },
    onError: (error: unknown) => setFormError(getErrorMessage(error)),
  });

  const openCreate = () => {
    setFormError(null);
    setForm((current) => ({
      ...current,
      matterTypeId: current.matterTypeId || typesQuery.data?.[0]?.id || '',
    }));
    setIsCreateOpen(true);
  };

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!form.title.trim() || !form.matterTypeId) {
      setFormError('Enter a matter title and choose a matter type.');
      return;
    }
    createMutation.mutate({
      ...form,
      title: form.title.trim(),
      description: form.description?.trim() || undefined,
      clientId: form.clientId || undefined,
    });
  };

  const matters = mattersQuery.data ?? [];
  const types = typesQuery.data ?? [];
  const clients = clientsQuery.data ?? [];

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Chambers</p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Matters</h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            Keep each client instruction, transaction or proceeding in one place.
          </p>
        </div>
        {canCreateMatter && <Button onClick={openCreate} disabled={typesQuery.isLoading || types.length === 0}>
          <Plus className="mr-2 h-4 w-4" />
          New matter
        </Button>}
      </header>

      {typesQuery.isError && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">Matter categories could not be loaded. Confirm that migration 002 has been applied to the connected database.</p>
      )}

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by matter reference or title"
            aria-label="Search matters"
            className="pl-9"
          />
        </div>
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          aria-label="Filter matters by status"
          className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="on_hold">On hold</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
        </select>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Matter register</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {matters.length} {matters.length === 1 ? 'matter' : 'matters'} visible to your account
            </p>
          </div>
          <BriefcaseBusiness className="h-5 w-5 text-muted-foreground" />
        </div>

        {mattersQuery.isLoading ? (
          <div className="space-y-3 p-5" aria-label="Loading matters">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="h-14 animate-pulse rounded-md bg-muted/60" />
            ))}
          </div>
        ) : mattersQuery.isError ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-foreground">Matters could not be loaded</p>
            <p className="mt-2 text-sm text-muted-foreground">{getErrorMessage(mattersQuery.error)}</p>
            <Button className="mt-4" variant="outline" onClick={() => void mattersQuery.refetch()}>
              Try again
            </Button>
          </div>
        ) : matters.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-border bg-muted/50">
              <BriefcaseBusiness className="h-5 w-5 text-muted-foreground" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-foreground">
              {search || status !== 'all' ? 'No matching matters' : 'No matters recorded yet'}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              {search || status !== 'all'
                ? 'Try another search or change the status filter.'
                : 'Create the first matter to start organising the firm’s legal work.'}
            </p>
            {!search && status === 'all' && canCreateMatter && (
              <Button className="mt-5" onClick={openCreate}>
                <Plus className="mr-2 h-4 w-4" /> Create first matter
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Matter</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Type</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Parties</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Priority</th>
                  <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground"> </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {matters.map((matter) => {
                  const primaryParty = matter.matter_parties?.find((party) => party.is_primary);
                  const partyText = primaryParty?.party_name
                    || matter.matter_parties?.[0]?.party_name
                    || 'No party linked';
                  return (
                    <tr key={matter.id} className="transition-colors hover:bg-muted/20">
                      <td className="px-5 py-4">
                        <Link href={'/dashboard/matters/' + matter.id} className="group block">
                          <span className="font-mono text-xs font-semibold text-primary">{matter.reference}</span>
                          <span className="mt-1 block text-sm font-medium text-foreground group-hover:text-primary">{matter.title}</span>
                        </Link>
                      </td>
                      <td className="px-5 py-4 text-sm text-muted-foreground">{matter.matter_types?.name || '—'}</td>
                      <td className="max-w-[220px] truncate px-5 py-4 text-sm text-muted-foreground">{partyText}</td>
                      <td className="px-5 py-4">
                        <span className="inline-flex rounded-full border border-border px-2.5 py-1 text-xs font-medium text-foreground">
                          {statusLabel[matter.status]}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-sm text-muted-foreground">{priorityLabel[matter.priority]}</td>
                      <td className="px-5 py-4 text-right">
                        <Link href={'/dashboard/matters/' + matter.id} aria-label={'Open ' + matter.reference}>
                          <ArrowRight className="ml-auto h-4 w-4 text-muted-foreground" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isCreateOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-4 py-8 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !createMutation.isPending) setIsCreateOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-matter-title"
            className="max-h-full w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-border px-6 py-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Matter register</p>
                <h2 id="create-matter-title" className="mt-1 text-xl font-semibold text-foreground">Create matter</h2>
                <p className="mt-1 text-sm text-muted-foreground">The system will generate the matter reference.</p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close dialog" onClick={() => setIsCreateOpen(false)} disabled={createMutation.isPending}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <form onSubmit={handleCreate} className="space-y-5 px-6 py-6">
              <div className="space-y-2">
                <label htmlFor="matter-title" className="text-sm font-medium text-foreground">Matter title</label>
                <Input
                  id="matter-title"
                  value={form.title}
                  onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                  placeholder="e.g. Estate of [Client] or [Party] v [Party]"
                  maxLength={180}
                  minLength={3}
                  required
                  autoFocus
                />
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="matter-type" className="text-sm font-medium text-foreground">Practice area</label>
                  <select
                    id="matter-type"
                    value={form.matterTypeId}
                    onChange={(event) => setForm((current) => ({ ...current, matterTypeId: event.target.value }))}
                    required
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Choose a matter type</option>
                    {types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
                  </select>
                </div>

                <div className="space-y-2">
                  <label htmlFor="matter-priority" className="text-sm font-medium text-foreground">Priority</label>
                  <select
                    id="matter-priority"
                    value={form.priority}
                    onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value as MatterPriority }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="matter-client" className="text-sm font-medium text-foreground">Existing client <span className="font-normal text-muted-foreground">(optional)</span></label>
                <select
                  id="matter-client"
                  value={form.clientId || ''}
                  onChange={(event) => setForm((current) => ({ ...current, clientId: event.target.value || undefined }))}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">No client linked yet</option>
                  {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
                </select>
                {clientsQuery.isError && <p className="text-xs text-muted-foreground">Client records are unavailable; you can add parties from the matter detail later.</p>}
              </div>

              <div className="space-y-2">
                <label htmlFor="matter-description" className="text-sm font-medium text-foreground">Brief description <span className="font-normal text-muted-foreground">(optional)</span></label>
                <Textarea
                  id="matter-description"
                  value={form.description || ''}
                  onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                  placeholder="Short operational description. Keep privileged instructions in the matter record, not here."
                  rows={4}
                  maxLength={5000}
                />
              </div>

              {formError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>}

              <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)} disabled={createMutation.isPending}>Cancel</Button>
                <Button type="submit" disabled={createMutation.isPending || types.length === 0}>
                  {createMutation.isPending ? 'Creating matter…' : 'Create matter'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
