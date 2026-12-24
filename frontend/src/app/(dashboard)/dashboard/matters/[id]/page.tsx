'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, Check, Clock3, Plus, ShieldAlert, Users } from 'lucide-react';
import axios from 'axios';
import { firmsApi, mattersApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { MatterPartyInput, MatterStatus } from '@/types/api';

const statusLabel: Record<MatterStatus, string> = {
  open: 'Open',
  on_hold: 'On hold',
  completed: 'Completed',
  archived: 'Archived',
};

const dateLabel = (value: string | null | undefined) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const getErrorMessage = (error: unknown) => {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || 'The request could not be completed.';
  }
  return error instanceof Error ? error.message : 'The request could not be completed.';
};

export default function MatterDetailPage() {
  const params = useParams<{ id: string }>();
  const matterId = params.id;
  const queryClient = useQueryClient();
  const [isAddingParty, setIsAddingParty] = useState(false);
  const [partyError, setPartyError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [partyForm, setPartyForm] = useState<MatterPartyInput>({
    partyName: '',
    partyType: 'individual',
    relationshipRole: '',
    isPrimary: false,
  });

  const matterQuery = useQuery({
    queryKey: ['matter', matterId],
    queryFn: async () => (await mattersApi.get(matterId)).data.data,
    enabled: Boolean(matterId),
  });

  const firmsQuery = useQuery({
    queryKey: ['firms'],
    queryFn: async () => (await firmsApi.list()).data.data,
  });

  const matter = matterQuery.data;
  const activeFirm = firmsQuery.data?.length === 1 ? firmsQuery.data[0] : undefined;
  const isManager = Boolean(
    activeFirm &&
    matter &&
    (
      activeFirm.membership.role === 'principal' ||
      matter.matter_assignments.some((assignment) =>
        assignment.membership_id === activeFirm.membership.id &&
        assignment.access_level === 'manage' &&
        !assignment.revoked_at
      )
    )
  );

  const refreshMatter = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['matter', matterId] }),
      queryClient.invalidateQueries({ queryKey: ['matters'] }),
    ]);
  };

  const updateMutation = useMutation({
    mutationFn: (status: MatterStatus) => mattersApi.update(matterId, { status }),
    onSuccess: refreshMatter,
    onError: (error: unknown) => setActionError(getErrorMessage(error)),
  });

  const partyMutation = useMutation({
    mutationFn: (payload: MatterPartyInput) => mattersApi.addParty(matterId, payload),
    onSuccess: async () => {
      setIsAddingParty(false);
      setPartyForm({
        partyName: '',
        partyType: 'individual',
        relationshipRole: '',
        isPrimary: false,
      });
      setPartyError(null);
      await refreshMatter();
    },
    onError: (error: unknown) => setPartyError(getErrorMessage(error)),
  });

  const handleAddParty = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPartyError(null);
    if (!partyForm.partyName.trim() || !partyForm.relationshipRole.trim()) {
      setPartyError('Enter the party name and their role in this matter.');
      return;
    }
    partyMutation.mutate({
      ...partyForm,
      partyName: partyForm.partyName.trim(),
      relationshipRole: partyForm.relationshipRole.trim(),
    });
  };

  if (matterQuery.isLoading || firmsQuery.isLoading) {
    return (
      <div className="space-y-4" aria-label="Loading matter">
        <div className="h-4 w-32 animate-pulse rounded bg-muted" />
        <div className="h-10 max-w-lg animate-pulse rounded bg-muted" />
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
      </div>
    );
  }

  if (matterQuery.isError || !matter) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-border bg-card px-6 py-12 text-center">
        <ShieldAlert className="mx-auto h-8 w-8 text-muted-foreground" />
        <h1 className="mt-4 text-lg font-semibold text-foreground">Matter unavailable</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          This matter may not exist, or your account may not have permission to view it.
        </p>
        <Button asChild variant="outline" className="mt-5">
          <Link href="/dashboard/matters"><ArrowLeft className="mr-2 h-4 w-4" /> Back to matters</Link>
        </Button>
      </div>
    );
  }

  const parties = matter.matter_parties ?? [];
  const assignments = (matter.matter_assignments ?? []).filter((assignment) => !assignment.revoked_at);
  const activity = [...(matter.matter_activity ?? [])].sort(
    (first, second) => new Date(second.created_at).getTime() - new Date(first.created_at).getTime()
  );

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/dashboard/matters" className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
          Matter register
        </Link>
        <span className="font-mono text-xs font-semibold tracking-wide text-primary">{matter.reference}</span>
      </div>

      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-border px-2.5 py-1 text-xs font-medium text-foreground">
            {statusLabel[matter.status]}
          </span>
          <span className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
            {matter.matter_types?.name || 'Matter'}
          </span>
          <span className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
            {matter.priority.charAt(0).toUpperCase() + matter.priority.slice(1)} priority
          </span>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-3xl space-y-2">
            <h1 className="text-3xl font-semibold tracking-tight text-foreground">{matter.title}</h1>
            <p className="text-sm leading-6 text-muted-foreground">
              {matter.description || 'No matter description has been added.'}
            </p>
          </div>
          {isManager && matter.status !== 'archived' && (
            <div className="flex shrink-0 flex-wrap gap-2">
              {matter.status === 'open' && (
                <Button
                  variant="outline"
                  onClick={() => { setActionError(null); updateMutation.mutate('on_hold'); }}
                  disabled={updateMutation.isPending}
                >
                  <Clock3 className="mr-2 h-4 w-4" /> Put on hold
                </Button>
              )}
              {(matter.status === 'on_hold' || matter.status === 'completed') && (
                <Button
                  variant="outline"
                  onClick={() => { setActionError(null); updateMutation.mutate('open'); }}
                  disabled={updateMutation.isPending}
                >
                  Reopen
                </Button>
              )}
              {matter.status !== 'completed' && (
                <Button
                  onClick={() => { setActionError(null); updateMutation.mutate('completed'); }}
                  disabled={updateMutation.isPending}
                >
                  <Check className="mr-2 h-4 w-4" /> Mark completed
                </Button>
              )}
            </div>
          )}
        </div>
        {actionError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{actionError}</p>}
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(280px,0.8fr)]">
        <div className="space-y-6">
          <section className="rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Parties</h2>
                <p className="mt-1 text-xs text-muted-foreground">Clients and other participants linked to this matter.</p>
              </div>
              {isManager && (
                <Button size="sm" variant="outline" onClick={() => { setPartyError(null); setIsAddingParty(true); }}>
                  <Plus className="mr-1.5 h-4 w-4" /> Add party
                </Button>
              )}
            </div>
            {parties.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <Users className="mx-auto h-6 w-6 text-muted-foreground" />
                <p className="mt-3 text-sm font-medium text-foreground">No parties linked</p>
                <p className="mt-1 text-sm text-muted-foreground">Add the client, opposing party or another participant.</p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {parties.map((party) => (
                  <div key={party.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">{party.party_name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {party.relationship_role}
                        {party.is_primary ? ' · Primary party' : ''}
                      </p>
                    </div>
                    {party.clients && (
                      <span className="w-fit rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">Linked client record</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-border bg-card">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-sm font-semibold text-foreground">Activity history</h2>
              <p className="mt-1 text-xs text-muted-foreground">Recorded changes and matter events.</p>
            </div>
            {activity.length === 0 ? (
              <p className="px-5 py-8 text-sm text-muted-foreground">No activity has been recorded.</p>
            ) : (
              <ol className="divide-y divide-border">
                {activity.map((item) => (
                  <li key={item.id} className="flex gap-3 px-5 py-4">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-muted/40">
                      <Check className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground">{item.summary}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{item.action}</p>
                      <time className="mt-2 block text-xs text-muted-foreground" dateTime={item.created_at}>
                        {dateLabel(item.created_at)}
                      </time>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="text-sm font-semibold text-foreground">Matter information</h2>
            <dl className="mt-4 space-y-4">
              <div>
                <dt className="text-xs text-muted-foreground">Matter reference</dt>
                <dd className="mt-1 font-mono text-sm font-semibold text-foreground">{matter.reference}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Practice area</dt>
                <dd className="mt-1 text-sm text-foreground">{matter.matter_types?.name || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Opened</dt>
                <dd className="mt-1 flex items-center gap-2 text-sm text-foreground">
                  <CalendarDays className="h-4 w-4 text-muted-foreground" /> {dateLabel(matter.opened_at)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Last updated</dt>
                <dd className="mt-1 text-sm text-foreground">{dateLabel(matter.updated_at)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Closed</dt>
                <dd className="mt-1 text-sm text-foreground">{dateLabel(matter.closed_at)}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">Matter access</h2>
              <span className="text-xs text-muted-foreground">{assignments.length} active</span>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Matter access is granted through staff assignments. Firm membership alone does not expose this file.
            </p>
            <div className="mt-4 space-y-2">
              {assignments.map((assignment) => (
                <div key={assignment.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                  <span className="text-xs font-medium capitalize text-foreground">{assignment.assignment_role}</span>
                  <span className="text-xs capitalize text-muted-foreground">{assignment.access_level} access</span>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>

      {isAddingParty && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-4 py-8 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="add-party-title" className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl">
            <div className="border-b border-border px-6 py-5">
              <h2 id="add-party-title" className="text-lg font-semibold text-foreground">Add matter party</h2>
              <p className="mt-1 text-sm text-muted-foreground">Record a client, opposing party or other participant.</p>
            </div>
            <form onSubmit={handleAddParty} className="space-y-4 px-6 py-5">
              <div className="space-y-2">
                <label htmlFor="party-name" className="text-sm font-medium text-foreground">Party name</label>
                <Input
                  id="party-name"
                  value={partyForm.partyName}
                  onChange={(event) => setPartyForm((current) => ({ ...current, partyName: event.target.value }))}
                  maxLength={180}
                  required
                  autoFocus
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="party-type" className="text-sm font-medium text-foreground">Party type</label>
                  <select
                    id="party-type"
                    value={partyForm.partyType}
                    onChange={(event) => setPartyForm((current) => ({ ...current, partyType: event.target.value as MatterPartyInput['partyType'] }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                  >
                    <option value="individual">Individual</option>
                    <option value="organisation">Organisation</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label htmlFor="party-role" className="text-sm font-medium text-foreground">Role in matter</label>
                  <Input
                    id="party-role"
                    value={partyForm.relationshipRole}
                    onChange={(event) => setPartyForm((current) => ({ ...current, relationshipRole: event.target.value }))}
                    placeholder="e.g. Defendant"
                    maxLength={60}
                    required
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={partyForm.isPrimary}
                  onChange={(event) => setPartyForm((current) => ({ ...current, isPrimary: event.target.checked }))}
                  className="h-4 w-4 rounded border-input"
                />
                Mark as primary party
              </label>
              {partyError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{partyError}</p>}
              <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setIsAddingParty(false)} disabled={partyMutation.isPending}>Cancel</Button>
                <Button type="submit" disabled={partyMutation.isPending}>
                  {partyMutation.isPending ? 'Adding party…' : 'Add party'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
