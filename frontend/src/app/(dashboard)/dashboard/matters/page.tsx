'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BriefcaseBusiness, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { clientsApi, mattersApi } from '@/lib/api';
import { useActiveFirm } from '@/hooks/useActiveFirm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { NativeSelect } from '@/components/ui/select-native';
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
import { matterStatusLabels, priorityLabels } from '@/lib/format';
import type { MatterInput, MatterPriority, MatterStatus } from '@/types/api';

const statusBadgeVariant = (status: MatterStatus) => {
  switch (status) {
    case 'open':
      return 'success' as const;
    case 'on_hold':
      return 'warning' as const;
    case 'completed':
      return 'default' as const;
    case 'archived':
      return 'outline' as const;
  }
};

const priorityBadgeVariant = (priority: MatterPriority) => {
  switch (priority) {
    case 'urgent':
      return 'danger' as const;
    case 'high':
      return 'warning' as const;
    default:
      return 'outline' as const;
  }
};

export default function MattersPage() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { role } = useActiveFirm();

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

  const filters = useMemo(
    () => ({
      search: search.trim() || undefined,
      status: status === 'all' ? undefined : status,
    }),
    [search, status],
  );

  const mattersQuery = useQuery({
    queryKey: ['matters', filters],
    queryFn: async () => (await mattersApi.list(filters)).data.data,
  });

  const typesQuery = useQuery({
    queryKey: ['matter-types'],
    queryFn: async () => (await mattersApi.types()).data.data,
  });

  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: async () => (await clientsApi.list()).data.data,
  });

  const canCreateMatter = role === 'principal' || role === 'lawyer';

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
      toast.success('Matter opened');
      router.push(`/dashboard/matters/${response.data.data.id}`);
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
    if (form.title.trim().length < 3 || !form.matterTypeId) {
      setFormError('Enter a matter title (at least 3 characters) and select a practice area.');
      return;
    }
    createMutation.mutate({
      title: form.title.trim(),
      matterTypeId: form.matterTypeId,
      priority: form.priority,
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
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brass">
            Practice
          </p>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Matters
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
            Every client instruction, dispute, conveyance or advisory file organised in one register.
          </p>
        </div>
        {canCreateMatter && (
          <Button onClick={openCreate} disabled={typesQuery.isLoading || types.length === 0}>
            <Plus className="h-4 w-4" /> New matter
          </Button>
        )}
      </header>

      {typesQuery.isError && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          Practice areas could not be loaded right now. Please refresh or contact your workspace administrator.
        </p>
      )}

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 shadow-xs sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by matter reference or title"
            aria-label="Search matters"
            className="pl-9"
          />
        </div>
        <div className="sm:w-48">
          <NativeSelect
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            aria-label="Filter matters by status"
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="on_hold">On hold</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
          </NativeSelect>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Matter register</h2>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {matters.length} {matters.length === 1 ? 'matter' : 'matters'} visible to your account
            </p>
          </div>
          <BriefcaseBusiness className="h-4 w-4 text-muted-foreground" />
        </div>

        {mattersQuery.isLoading ? (
          <div className="space-y-3 p-6">
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-14 rounded-lg" />
            ))}
          </div>
        ) : mattersQuery.isError ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-foreground">Matters could not be loaded</p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {getErrorMessage(mattersQuery.error)}
            </p>
            <Button className="mt-4" size="sm" variant="outline" onClick={() => void mattersQuery.refetch()}>
              Try again
            </Button>
          </div>
        ) : matters.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <BriefcaseBusiness className="mx-auto h-7 w-7 text-muted-foreground/70" />
            <h3 className="mt-3 text-sm font-semibold text-foreground">
              {search || status !== 'all' ? 'No matching matters' : 'No matters recorded yet'}
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              {search || status !== 'all'
                ? 'Try a different search term or status filter.'
                : 'Open your first matter to begin organising client work and court dates.'}
            </p>
            {!search && status === 'all' && canCreateMatter && (
              <Button size="sm" className="mt-4" onClick={openCreate}>
                <Plus className="h-4 w-4" /> Create first matter
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="border-b border-border bg-muted/35">
                  <th className="px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Matter
                  </th>
                  <th className="px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Practice area
                  </th>
                  <th className="px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Primary party
                  </th>
                  <th className="px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Status
                  </th>
                  <th className="px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Priority
                  </th>
                  <th className="px-6 py-3 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {matters.map((matter) => {
                  const primaryParty =
                    matter.matter_parties?.find((p) => p.is_primary)?.party_name ||
                    matter.matter_parties?.[0]?.party_name ||
                    'No party linked';
                  return (
                    <tr key={matter.id} className="transition-colors hover:bg-muted/25">
                      <td className="px-6 py-4">
                        <Link href={`/dashboard/matters/${matter.id}`} className="group block">
                          <span className="font-mono text-xs font-semibold text-brass tabular-nums">
                            {matter.reference}
                          </span>
                          <span className="mt-0.5 block text-sm font-medium text-foreground group-hover:underline">
                            {matter.title}
                          </span>
                        </Link>
                      </td>
                      <td className="px-6 py-4 text-sm text-muted-foreground">
                        {matter.matter_types?.name || '—'}
                      </td>
                      <td className="max-w-[220px] truncate px-6 py-4 text-sm text-muted-foreground">
                        {primaryParty}
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant={statusBadgeVariant(matter.status)}>
                          {matterStatusLabels[matter.status]}
                        </Badge>
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant={priorityBadgeVariant(matter.priority)}>
                          {priorityLabels[matter.priority]}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <Link
                          href={`/dashboard/matters/${matter.id}`}
                          aria-label={`Open ${matter.reference}`}
                          className="inline-flex text-muted-foreground transition-colors hover:text-foreground"
                        >
                          <ArrowRight className="h-4 w-4" />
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

      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Open new matter</DialogTitle>
            <DialogDescription>
              A sequential matter reference is assigned automatically when the file is created.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate}>
            <div className="space-y-4 px-6 py-5">
              <div className="space-y-2">
                <label htmlFor="matter-title" className="text-sm font-medium text-foreground">
                  Matter title
                </label>
                <Input
                  id="matter-title"
                  value={form.title}
                  onChange={(event) => setForm((c) => ({ ...c, title: event.target.value }))}
                  placeholder="e.g. Okonkwo & Sons v. Meridian Haulage Ltd"
                  maxLength={180}
                  minLength={3}
                  required
                  autoFocus
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="matter-type" className="text-sm font-medium text-foreground">
                    Practice area
                  </label>
                  <NativeSelect
                    id="matter-type"
                    value={form.matterTypeId}
                    onChange={(event) =>
                      setForm((c) => ({ ...c, matterTypeId: event.target.value }))
                    }
                    required
                  >
                    <option value="">Choose practice area</option>
                    {types.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>

                <div className="space-y-2">
                  <label htmlFor="matter-priority" className="text-sm font-medium text-foreground">
                    Priority
                  </label>
                  <NativeSelect
                    id="matter-priority"
                    value={form.priority}
                    onChange={(event) =>
                      setForm((c) => ({ ...c, priority: event.target.value as MatterPriority }))
                    }
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </NativeSelect>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="matter-client" className="text-sm font-medium text-foreground">
                  Link existing client <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <NativeSelect
                  id="matter-client"
                  value={form.clientId || ''}
                  onChange={(event) =>
                    setForm((c) => ({ ...c, clientId: event.target.value || undefined }))
                  }
                >
                  <option value="">No client linked yet</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="space-y-2">
                <label htmlFor="matter-description" className="text-sm font-medium text-foreground">
                  Brief description <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Textarea
                  id="matter-description"
                  value={form.description || ''}
                  onChange={(event) =>
                    setForm((c) => ({ ...c, description: event.target.value }))
                  }
                  placeholder="Short operational summary of the instruction or dispute."
                  rows={4}
                  maxLength={5000}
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
                onClick={() => setIsCreateOpen(false)}
                disabled={createMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending || types.length === 0}>
                {createMutation.isPending ? 'Opening matter…' : 'Open matter'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
