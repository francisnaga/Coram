'use client';

import { Building2, Pencil, Search, UserMinus, UserPlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge, ConfirmDialog, Empty, Select, FormDialog, PageHeader, Panel, toOptions, type Confirmation } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';

import { formatDate } from '@/lib/format';
import { memberName, roleLabels } from '@/lib/workspace';
import type { MemberRecord, InvitationRecord } from '@/types/api';

const statuses = { active: 'Active', suspended: 'Suspended', revoked: 'Removed', invited: 'Invited' };

type Props = {
  firm: { name: string };
  timezone: string;
  membershipId: string;
  principal: boolean;
  members: MemberRecord[];
  invitations: InvitationRecord[];
  staffState?: ReactNode;
  inviteState?: ReactNode;
  saveName(name: string): Promise<void>;
  saveFirm(data: { name: string; timezone: string }): Promise<unknown>;
  update(id: string, data: { status?: string; role?: string }): Promise<unknown>;
  invite(data: { email: string; role: string }): Promise<unknown>;
  cancelInvitation(id: string): Promise<unknown>;
  refresh(): Promise<void>;
};

export function SettingsView({ firm, timezone, membershipId, principal, members, invitations, staffState, inviteState,
  saveName, saveFirm, update, invite, cancelInvitation, refresh }: Props) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [role, setRole] = useState('');
  const profile = members.find(item => item.membership_id === membershipId);
  const visible = members.filter(item =>
    (!status || item.status === status) && (!role || item.role === role) &&
    (memberName(item) + ' ' + item.email).toLowerCase().includes(search.trim().toLowerCase())
  );
  const filtered = !!(search || status || role);
  const toast = useToast();
  const [editingFirm, setEditingFirm] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [naming, setNaming] = useState(false);
  const [member, setMember] = useState<MemberRecord | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  return (
    <>

      <PageHeader title="Settings" description={principal ? 'Manage your profile, firm and team access.' : 'Update your profile and find colleagues in your firm.'} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Your profile" action={<Button size="sm" variant="outline" onClick={() => setNaming(true)}><Pencil /> Edit name</Button>}>
          <div className="flex items-start gap-3 p-5">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary font-semibold text-primary-foreground">
              {profile ? memberName(profile).split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase() : '?'}
            </span>
            <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
              <h3 className="font-semibold">{profile ? memberName(profile) : 'Your account'}</h3>
              {profile && <>
                <p className="text-sm text-muted-foreground">{profile.email}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
                  <Badge>{roleLabels[profile.role]}</Badge>
                  {profile.joined_at && <span>Joined {formatDate(profile.joined_at, timezone)}</span>}
                </div>
              </>}
            </div>
          </div>
        </Panel>
        <Panel title="Firm details" action={principal && <Button size="sm" variant="outline" onClick={() => setEditingFirm(true)}><Pencil /> Edit firm</Button>}>
          <div className="flex items-start gap-3 bg-gradient-to-br from-primary/5 to-card p-5">
            <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Building2 /></span>
            <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
              <h3 className="font-semibold">{firm.name}</h3>
              <p className="text-sm text-muted-foreground">Time zone · {timezone}</p>
              {!staffState && <p className="pt-2 text-xs font-medium">{members.filter(item => item.status === 'active').length} active staff</p>}
            </div>
          </div>
        </Panel>
      </div>

      {naming && (
        <FormDialog
          title="Your name"
          description="How colleagues and the Assistant refer to you."
          fields={[{ name: 'name', label: 'Full name and title', required: true, minLength: 2, maxLength: 80, placeholder: 'Barr. Ada Okafor' }]}
          initial={{ name: profile?.display_name ?? '' }}
          submitLabel="Save name"
          onSubmit={async (values) => {
            if (values.name.trim().length < 2) throw new Error('Enter at least two characters.');
            await saveName(values.name.trim());
            await refresh();
            toast('Name saved.');
          }}
          onClose={() => setNaming(false)}
        />
      )}


      <Panel title="Staff" action={principal && <Button size="sm" onClick={() => setInviting(true)}><UserPlus /> Invite</Button>}>
        {staffState ?? <>
          <div className="flex flex-wrap gap-2 border-b bg-muted/25 p-4">
            <div className="relative min-w-0 flex-[2_1_220px]">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input type="search" className="pl-9" aria-label="Search staff" placeholder="Name or email" value={search} onChange={event => setSearch(event.target.value)} />
            </div>
            <Select className="min-w-0 flex-[1_1_140px]" aria-label="Filter by role" value={role} onChange={event => setRole(event.target.value)}>
              <option value="">All roles</option>
              {Object.entries(roleLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
            <Select className="min-w-0 flex-[1_1_140px]" aria-label="Filter by access" value={status} onChange={event => setStatus(event.target.value)}>
              <option value="">All statuses</option>
              {Object.entries(statuses).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </div>
          {filtered && <div className="flex items-center justify-between px-4 pt-2 text-xs text-muted-foreground">
            <span role="status">{visible.length} of {members.length} shown</span>
            <Button variant="ghost" size="sm" onClick={() => { setSearch(''); setRole(''); setStatus(''); }}>Clear filters</Button>
          </div>}
          {!visible.length && <Empty title={filtered ? 'No matching staff' : 'No staff listed'} />}
          <ul className="divide-y divide-border">
            {visible.map((item) => (
              <li key={item.membership_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate text-sm font-semibold">{memberName(item)}{item.membership_id === membershipId && ' (you)'}</p>
                  <p className="truncate text-xs text-muted-foreground">{item.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>{roleLabels[item.role]}</Badge>
                  {<Badge tone={item.status === 'active' ? 'success' : item.status === 'revoked' ? 'danger' : 'warning'}>{statuses[item.status]}</Badge>}
                  {principal && item.membership_id !== membershipId && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setMember(item)}>Manage</Button>
                      {item.status !== 'revoked' && (
                        <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          aria-label={'Remove access for ' + memberName(item)}
                          onClick={() => setConfirmation({
                            title: 'Remove access to ' + firm.name + '?',
                            body: memberName(item) + ' (' + item.email + ') will immediately lose access to this firm and all assigned matters. Their account and existing records will remain. Restoring access requires assigning matters again.',
                            label: 'Remove access',
                            run: async () => {
                              await update(item.membership_id, { status: 'revoked' });
                              await refresh();
                              toast('Access removed for ' + memberName(item) + '.');
                            },
                          })}>
                          <UserMinus /> Remove access
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>}
      </Panel>

      {principal && (
        <Panel title="Pending invitations">
          {inviteState ?? (!invitations.length ? <Empty title="No pending invitations" /> : (
              <ul className="divide-y divide-border">
                {invitations.map((invitation) => (
                  <li key={invitation.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{invitation.email}</p>
                      <p className="text-xs text-muted-foreground">{roleLabels[invitation.role]}, expires {formatDate(invitation.expires_at, timezone)}</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmation({
                      title: 'Cancel invitation?', body: invitation.email, label: 'Cancel invitation',
                      run: async () => { await cancelInvitation(invitation.id); await refresh(); toast('Invitation cancelled.'); },
                    })}>Cancel</Button>
                  </li>
                ))}
              </ul>
            ))}
        </Panel>
      )}

      {principal && editingFirm && (
        <FormDialog
          title="Edit firm"
          fields={[
            { name: 'name', label: 'Firm name', required: true, minLength: 2, maxLength: 120 },
            { name: 'timezone', label: 'Timezone', type: 'select', required: true, options: Array.from(new Set([timezone, ...Intl.supportedValuesOf('timeZone')])).map((zone) => ({ value: zone, label: zone })) },
          ]}
          initial={{ name: firm.name, timezone }}
          submitLabel="Save"
          onSubmit={async (values) => { await saveFirm({ name: values.name, timezone: values.timezone }); await refresh(); toast('Firm updated.'); }}
          onClose={() => setEditingFirm(false)}
        />
      )}
      {principal && inviting && (
        <FormDialog
          title="Invite a colleague"
          description="Ask them to sign in with this confirmed address to see the invitation. No email is sent. Principals can manage staff and firm details."
          fields={[
            { name: 'email', label: 'Email', type: 'email', required: true, maxLength: 254 },
            { name: 'role', label: 'Role', type: 'select', required: true, options: toOptions(roleLabels) },
          ]}
          initial={{ email: '', role: 'lawyer' }}
          submitLabel="Create invitation"
          onSubmit={async (values) => { await invite({ email: values.email!, role: values.role! }); await refresh(); toast('Invitation created.'); }}
          onClose={() => setInviting(false)}
        />
      )}
      {principal && member && (
        <FormDialog
          title={`Manage ${memberName(member)}`}
          description={member.status === 'revoked' ? 'Reactivating this person will not restore previous matter assignments.' : 'Suspension temporarily blocks access to this firm.'}
          fields={[
            { name: 'role', label: 'Role', type: 'select', required: true, options: toOptions(roleLabels) },
            { name: 'status', label: 'Status', type: 'select', required: true, options: [{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, ...(member.status === 'revoked' ? [{ value: 'revoked', label: 'Removed' }] : [])] },
          ]}
          initial={{ role: member.role, status: member.status }}
          submitLabel="Save"
          onSubmit={async (values) => { await update(member.membership_id, { role: values.role, status: values.status }); await refresh(); toast('Staff member updated.'); }}
          onClose={() => setMember(null)}
        />
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
