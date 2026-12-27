'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Pencil } from 'lucide-react';
import { ActivityTimeline, MatterHeading } from '@/components/records/matters';
import { DiaryDialog, EventList } from '@/components/records/diary';
import { TaskDialog, TaskList } from '@/components/records/tasks';
import { Button } from '@/components/ui/button';
import { Badge, Empty, Failed, FormDialog, Loading, LoadMore, Panel, Select, toOptions, ConfirmDialog, type Confirmation } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { clientsApi, diaryApi, mattersApi, tasksApi } from '@/lib/api';
import { formatDate, formatDateTime, priorityLabels } from '@/lib/format';
import { matterStatusLabels } from '@/lib/matters';
import { memberName, useList, useMembers, useRefresh, useWorkspace } from '@/lib/workspace';
import { cn } from '@/lib/utils';
import type { MatterDetailRecord, MatterPriority, MatterStatus, MatterPartyInput } from '@/types/api';

const tabs = ['Overview', 'Tasks', 'Diary', 'Parties', 'Access', 'Activity'] as const;
type Tab = (typeof tabs)[number];

function Tasks({ matterId }: { matterId: string }) {
  const [creating, setCreating] = useState(false);
  const list = useList(['tasks', 'matter', matterId], tasksApi.list, { matterId });
  return (
    <Panel title="Tasks" action={<Button size="sm" onClick={() => setCreating(true)}>New task</Button>}>
      {list.isLoading ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => void list.refetch()} />
        : list.rows.length === 0 ? <Empty title="No tasks on this matter" /> : <><TaskList tasks={list.rows} /><LoadMore {...list.more} /></>}
      {creating && <TaskDialog matterId={matterId} onClose={() => setCreating(false)} />}
    </Panel>
  );
}

function Diary({ matterId }: { matterId: string }) {
  const [creating, setCreating] = useState(false);
  const list = useList(['diary', 'matter', matterId], diaryApi.list, { matterId });
  return (
    <Panel title="Diary" action={<Button size="sm" onClick={() => setCreating(true)}>Add event</Button>}>
      {list.isLoading ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => void list.refetch()} />
        : list.rows.length === 0 ? <Empty title="No dates on this matter" /> : <><EventList events={list.rows} /><LoadMore {...list.more} /></>}
      {creating && <DiaryDialog matterId={matterId} onClose={() => setCreating(false)} />}
    </Panel>
  );
}

function Parties({ matter, canEdit }: { matter: MatterDetailRecord; canEdit: boolean }) {
  const [adding, setAdding] = useState(false);
  const refresh = useRefresh();
  const toast = useToast();
  const clients = useQuery({ queryKey: ['clients', 'options'], queryFn: () => clientsApi.list({ limit: 200 }), enabled: adding });
  return (
    <Panel title="Parties" action={canEdit && <Button size="sm" onClick={() => setAdding(true)}>Add party</Button>}>
      {matter.matter_parties.length === 0 ? <Empty title="No parties recorded" /> : (
        <ul className="divide-y divide-border">
          {matter.matter_parties.map((party) => (
            <li key={party.id} className="px-4 py-3 wrap-anywhere">
              <p className="text-sm font-semibold">{party.party_name} {party.is_primary && <Badge>Primary</Badge>}</p>
              <p className="text-xs text-muted-foreground">
                {[party.relationship_role, party.party_type, party.clients ? `client record ${party.clients.name}` : null, party.clients?.contact_info].filter(Boolean).join(', ')}
              </p>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <FormDialog
          title="Add party"
          fields={[
            { name: 'partyName', label: 'Name', required: true, minLength: 2, maxLength: 180 },
            { name: 'relationshipRole', label: 'Role in matter', required: true, minLength: 2, maxLength: 60, placeholder: 'e.g. Defendant' },
            { name: 'partyType', label: 'Type', type: 'select', required: true, options: [{ value: 'individual', label: 'Individual' }, { value: 'organisation', label: 'Organisation' }, { value: 'other', label: 'Other' }] },
            { name: 'clientId', label: 'Link to client record', type: 'select', options: [{ value: '', label: 'Not a client' }, ...(clients.data?.data ?? []).map((client) => ({ value: client.id, label: client.name }))] },
            { name: 'isPrimary', label: 'Primary party', type: 'checkbox' },
          ]}
          initial={{ partyName: '', relationshipRole: '', partyType: 'individual', clientId: '', isPrimary: '' }}
          submitLabel="Add party"
          onSubmit={async (values) => {
            await mattersApi.addParty(matter.id, {
              partyName: values.partyName!, relationshipRole: values.relationshipRole!,
              partyType: values.partyType as MatterPartyInput['partyType'],
              clientId: values.clientId || undefined, isPrimary: values.isPrimary === 'yes',
            });
            await refresh();
            toast('Party added.');
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </Panel>
  );
}

const accessLabels = { read: 'Read', work: 'Work', manage: 'Manage' };

function Access({ matter, canManage }: { matter: MatterDetailRecord; canManage: boolean }) {
  const members = useMembers();
  const refresh = useRefresh();
  const toast = useToast();
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  return (
    <Panel title="Who can open this matter">
      <p className="border-b border-border px-4 py-3 text-xs text-muted-foreground">Principals see every matter. Everyone else needs access here.</p>
      {members.isLoading ? <Loading /> : members.isError ? <Failed error={members.error} retry={() => void members.refetch()} /> : (
        <ul className="divide-y divide-border">
          {members.active.map((member) => {
            const assignment = matter.matter_assignments.find((item) => item.membership_id === member.membership_id && !item.revoked_at);
            const isLead = member.membership_id === matter.lead_membership_id;
            const principal = member.role === 'principal';
            return (
              <li key={member.membership_id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{memberName(member)}</p>
                  <p className="text-xs capitalize text-muted-foreground">{member.role}{isLead ? ', lead' : ''}</p>
                </div>
                {!canManage || (isLead && assignment) || principal ? (
                  <Badge>{principal ? 'All matters' : assignment ? accessLabels[assignment.access_level] : 'No access'}</Badge>
                ) : (
                  <Select aria-label={`Access for ${memberName(member)}`} className="w-32 shrink-0" value={assignment?.access_level ?? ''}
                    onChange={(event) => {
                      const level = event.target.value;
                      setConfirmation({
                        title: level ? 'Change matter access?' : 'Remove access?',
                        body: level
                          ? memberName(member) + ' will have ' + accessLabels[level as keyof typeof accessLabels] + ' access to ' + matter.reference + '.'
                          : memberName(member) + ' will lose access to ' + matter.reference + '.',
                        label: level ? 'Confirm access' : 'Remove access',
                        run: async () => {
                          await mattersApi.setAccess(matter.id, member.membership_id, level || null);
                          await refresh();
                          toast(level ? 'Access updated.' : 'Access removed.');
                        },
                      });
                    }}>
                    <option value="">No access</option>
                    {toOptions(accessLabels).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </Select>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </Panel>
  );
}

export default function MatterPage() {
  const { id } = useParams<{ id: string }>();
  const { role, membershipId, timezone } = useWorkspace();
  const members = useMembers();
  const refresh = useRefresh();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('Overview');
  const [archivePrompt, setArchivePrompt] = useState<Confirmation | null>(null);
  const [editing, setEditing] = useState(false);
  const query = useQuery({ queryKey: ['matter', id], queryFn: () => mattersApi.get(id) });
  const types = useQuery({ queryKey: ['matter-types'], queryFn: mattersApi.types, enabled: editing });

  if (query.isLoading) return <Loading />;
  const matter = query.data;
  if (!matter) return <Panel><Failed error={query.error} retry={() => void query.refetch()} /></Panel>;

  const archived = matter.status === 'archived';
  const primary = matter.matter_parties.find(party => party.is_primary);
  const own = matter.matter_assignments.find((item) => item.membership_id === membershipId && !item.revoked_at);
  const canManage = role === 'principal' || own?.access_level === 'manage';

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
        <Link href="/dashboard/matters" className="hover:underline">Matters</Link> / <span aria-current="page">{matter.reference}</span>
      </nav>
      <MatterHeading matter={matter}>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setArchivePrompt({
              title: archived ? 'Reopen matter?' : 'Archive matter?',
              body: matter.reference + ' will ' + (archived ? 'return to the active list with Open status.' : 'move to Archived. Its records will be kept.'),
              label: archived ? 'Reopen matter' : 'Archive matter',
              run: async () => {
                await mattersApi.update(id, { status: archived ? 'open' : 'archived' });
                await refresh();
                toast(archived ? 'Matter reopened.' : 'Matter archived.');
              },
            })}>
              {archived ? <><ArchiveRestore />Reopen</> : <><Archive />Archive</>}
            </Button>
            <Button onClick={() => setEditing(true)}><Pencil />Edit matter</Button>
          </div>
        )}
      </MatterHeading>
      <ConfirmDialog confirmation={archivePrompt} onClose={() => setArchivePrompt(null)} />
      <div role="tablist" aria-label="Matter sections" className="flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((item) => (
          <button key={item} id={'tab-' + item} role="tab" aria-controls="matter-content" type="button"
            tabIndex={tab === item ? 0 : -1}
            onKeyDown={event => {
              const i = tabs.indexOf(item);
              const next = { ArrowLeft: (i + tabs.length - 1) % tabs.length, ArrowRight: (i + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              setTab(tabs[next]);
              document.getElementById('tab-' + tabs[next])?.focus();
            }} aria-selected={tab === item} onClick={() => setTab(item)}
            className={cn('whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium hover:bg-muted focus-visible:-outline-offset-2', tab === item ? 'border-brass text-foreground' : 'border-transparent text-muted-foreground')}>
            {item}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="matter-content" aria-labelledby={"tab-" + tab} tabIndex={0}>
        {tab === 'Overview' && (
          <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <Panel title="File details">
              <dl className="grid gap-5 p-5 text-sm wrap-anywhere sm:grid-cols-2 [&_dt]:mb-1 [&_dt]:text-xs [&_dt]:text-muted-foreground">
                <div><dt>Primary party</dt><dd>{primary?.party_name || 'None recorded'}</dd></div>
                <div><dt>Lead</dt><dd>{members.isLoading ? 'Loading...' : members.isError ? 'Unavailable' : members.name(matter.lead_membership_id)}</dd></div>
                <div><dt>Opened</dt><dd>{formatDate(matter.opened_at, timezone)}</dd></div>
                <div><dt>Updated</dt><dd>{formatDateTime(matter.updated_at, timezone)}</dd></div>
                {matter.closed_at && <div><dt>Closed</dt><dd>{formatDate(matter.closed_at, timezone)}</dd></div>}
                <div className="border-t pt-4 sm:col-span-2"><dt>Summary</dt><dd className="whitespace-pre-wrap leading-6">{matter.description || 'No summary yet.'}</dd></div>
              </dl>
            </Panel>
            <Panel title="Recent activity" action={<Button variant="ghost" size="sm" onClick={() => setTab('Activity')}>View activity</Button>}>
              <ActivityTimeline entries={matter.matter_activity.slice(0, 3)} timezone={timezone} />
            </Panel>
          </div>
        )}
        {tab === 'Tasks' && <Tasks matterId={id} />}
        {tab === 'Diary' && <Diary matterId={id} />}
        {tab === 'Parties' && <Parties matter={matter} canEdit={canManage} />}
        {tab === 'Access' && <Access matter={matter} canManage={canManage} />}
        {tab === 'Activity' && (
          <Panel title="Activity">
            <ActivityTimeline entries={matter.matter_activity} timezone={timezone} />
          </Panel>
        )}
      </div>
      {editing && (
        <FormDialog
          title="Edit matter"
          fields={[
            { name: 'title', label: 'Title', required: true, minLength: 3, maxLength: 180 },
            { name: 'matterTypeId', label: 'Matter type', type: 'select', required: true, options: (types.data ?? []).map((type) => ({ value: type.id, label: type.name })) },
            { name: 'status', label: 'Status', type: 'select', required: true, options: toOptions(matterStatusLabels).filter(option => archived === (option.value === 'archived')) },
            { name: 'priority', label: 'Priority', type: 'select', required: true, options: toOptions(priorityLabels) },
            { name: 'description', label: 'Summary', type: 'textarea', maxLength: 5000 },
          ]}
          initial={{ title: matter.title, matterTypeId: matter.matter_types?.id ?? '', status: matter.status, priority: matter.priority, description: matter.description ?? '' }}
          submitLabel="Save changes"
          onSubmit={async (values) => {
            await mattersApi.update(id, {
              title: values.title, matterTypeId: values.matterTypeId || undefined, status: values.status === matter.status ? undefined : values.status as MatterStatus,
              priority: values.priority as MatterPriority, description: values.description,
            });
            await refresh();
            toast('Matter updated.');
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
