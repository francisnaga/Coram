'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { clientsApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { getErrorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import type { ClientInput, ClientRecord } from '@/types/api';

export default function ClientsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [form, setForm] = useState<ClientInput>({ name: '', contact_info: '' });
  const [formError, setFormError] = useState<string | null>(null);

  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: async () => (await clientsApi.list()).data.data,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['clients'] });
    await queryClient.invalidateQueries({ queryKey: ['matters'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: ClientInput) => clientsApi.create(payload),
    onSuccess: async () => {
      await refresh();
      setDialogOpen(false);
      setForm({ name: '', contact_info: '' });
      toast.success('Client added to register');
    },
    onError: (err) => setFormError(getErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<ClientInput> }) =>
      clientsApi.update(id, data),
    onSuccess: async () => {
      await refresh();
      setDialogOpen(false);
      setEditingClient(null);
      setForm({ name: '', contact_info: '' });
      toast.success('Client record updated');
    },
    onError: (err) => setFormError(getErrorMessage(err)),
  });

  const openCreate = () => {
    setEditingClient(null);
    setForm({ name: '', contact_info: '' });
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (client: ClientRecord) => {
    setEditingClient(client);
    setForm({ name: client.name, contact_info: client.contact_info || '' });
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const trimmedName = form.name.trim();
    if (trimmedName.length < 2) {
      setFormError('Client name must be at least 2 characters.');
      return;
    }

    const payload: ClientInput = {
      name: trimmedName,
      ...(form.contact_info !== undefined ? { contact_info: form.contact_info.trim() } : {}),
    };

    if (editingClient) {
      updateMutation.mutate({ id: editingClient.id, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const clients = clientsQuery.data ?? [];
  const filtered = clients.filter((client) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      client.name.toLowerCase().includes(q) ||
      (client.contact_info?.toLowerCase().includes(q) ?? false)
    );
  });

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brass">
            Practice
          </p>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Clients
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
            Searchable register of individuals and organisations represented by your chambers.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> Add client
        </Button>
      </header>

      <section className="rounded-xl border border-border bg-card p-3 shadow-xs">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by client name or contact details"
            aria-label="Search clients"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Client register</h2>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {filtered.length} {filtered.length === 1 ? 'client' : 'clients'} visible to your account
            </p>
          </div>
          <Users className="h-4 w-4 text-muted-foreground" />
        </div>

        {clientsQuery.isLoading ? (
          <div className="space-y-3 p-6">
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-12 rounded-lg" />
            ))}
          </div>
        ) : clientsQuery.isError ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-foreground">Clients could not be loaded</p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {getErrorMessage(clientsQuery.error)}
            </p>
            <Button variant="outline" size="sm" className="mt-4" onClick={() => void clientsQuery.refetch()}>
              Try again
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Users className="mx-auto h-7 w-7 text-muted-foreground/70" />
            <h3 className="mt-3 text-sm font-semibold text-foreground">
              {search ? 'No matching clients' : 'No clients recorded yet'}
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              {search
                ? 'Try a different search term.'
                : 'Add a client before linking them as a primary party on a new matter.'}
            </p>
            {!search && (
              <Button size="sm" className="mt-4" onClick={openCreate}>
                <Plus className="h-4 w-4" /> Add first client
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left">
              <thead>
                <tr className="border-b border-border bg-muted/35">
                  <th className="px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Name
                  </th>
                  <th className="px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Contact details
                  </th>
                  <th className="px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Added
                  </th>
                  <th className="px-6 py-3 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((client) => (
                  <tr key={client.id} className="transition-colors hover:bg-muted/25">
                    <td className="px-6 py-3.5 text-sm font-medium text-foreground">
                      {client.name}
                    </td>
                    <td className="px-6 py-3.5 text-sm text-muted-foreground">
                      {client.contact_info || '—'}
                    </td>
                    <td className="px-6 py-3.5 text-sm text-muted-foreground tabular-nums">
                      {formatDate(client.created_at)}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <Button variant="ghost" size="sm" onClick={() => openEdit(client)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingClient ? 'Edit client' : 'Add new client'}</DialogTitle>
            <DialogDescription>
              Client records are retained for audit continuity and cannot be hard-deleted.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit}>
            <div className="space-y-4 px-6 py-5">
              <div className="space-y-2">
                <label htmlFor="client-name" className="text-sm font-medium text-foreground">
                  Full name or organisation
                </label>
                <Input
                  id="client-name"
                  placeholder="e.g. Chidi Okonkwo & Sons Ltd"
                  value={form.name}
                  onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                  minLength={2}
                  maxLength={180}
                  required
                  autoFocus
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="client-contact" className="text-sm font-medium text-foreground">
                  Contact details <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input
                  id="client-contact"
                  placeholder="Phone, email or office address"
                  value={form.contact_info || ''}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, contact_info: event.target.value }))
                  }
                  maxLength={500}
                />
              </div>
              {formError && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {formError}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Saving…' : editingClient ? 'Save changes' : 'Add client'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
