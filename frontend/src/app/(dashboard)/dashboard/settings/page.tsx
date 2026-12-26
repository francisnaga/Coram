'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge, ConfirmDialog, Empty, Failed, FormDialog, Loading, PageHeader, Panel, toOptions, type Confirmation } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { firmsApi, membersApi } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { createClient } from '@/lib/supabase';
import { memberName, roleLabels, useMembers, useRefresh, useWorkspace } from '@/lib/workspace';
import type { MemberRecord } from '@/types/api';

export default function SettingsPage() {
  const { firm, role, timezone, membershipId } = useWorkspace();
  const principal = role === 'principal';
  const members = useMembers();
  const invitations = useQuery({ queryKey: ['invitations'], queryFn: membersApi.invitations, enabled: principal });
  const refresh = useRefresh();
  const toast = useToast();
  const [editingFirm, setEditingFirm] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [naming, setNaming] = useState(false);
  const [member, setMember] = useState<MemberRecord | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  return (
    <>
      <PageHeader title="Settings" description="Firm details and staff." />
      <Panel title="Firm" action={principal && <Button size="sm" variant="outline" onClick={() => setEditingFirm(true)}>Edit</Button>}>
        <dl className="grid gap-4 p-4 text-sm sm:grid-cols-2">
          <div><dt className="text-muted-foreground">Name</dt><dd>{firm.name}</dd></div>
          <div><dt className="text-muted-foreground">Timezone</dt><dd>{timezone}</dd></div>
        </dl>
      </Panel>

      <Panel title="Your name" action={<Button size="sm" variant="outline" onClick={() => setNaming(true)}>Change</Button>}>
        <p className="p-4 text-sm">{members.name(membershipId)}</p>
      </Panel>

      {naming && (
        <FormDialog
          title="Your name"
          description="How colleagues and the Assistant refer to you."
          fields={[{ name: 'name', label: 'Full name and title', required: true, minLength: 2, maxLength: 80, placeholder: 'Barr. Ada Okafor' }]}
          initial={{ name: members.name(membershipId) }}
          submitLabel="Save name"
          onSubmit={async (values) => {
            const { error } = await createClient().auth.updateUser({ data: { full_name: values.name } });
            if (error) throw new Error(error.message);
            await refresh();
            toast('Name saved.');
          }}
          onClose={() => setNaming(false)}
        />
      )}

      <Panel title="Staff" action={principal && <Button size="sm" onClick={() => setInviting(true)}>Invite</Button>}>
        {members.isLoading ? <Loading /> : members.isError ? <Failed error={members.error} retry={() => void members.refetch()} /> : (
          <ul className="divide-y divide-border">
            {members.members.map((item) => (
              <li key={item.membership_id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{memberName(item)}{item.membership_id === membershipId && ' (you)'}</p>
                  <p className="truncate text-xs text-muted-foreground">{item.email}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge>{roleLabels[item.role]}</Badge>
                  {item.status !== 'active' && <Badge tone="warning">{item.status}</Badge>}
                  {principal && <Button size="sm" variant="outline" onClick={() => setMember(item)}>Manage</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {principal && (
        <Panel title="Pending invitations">
          {invitations.isLoading ? <Loading /> : invitations.isError ? <Failed error={invitations.error} retry={() => void invitations.refetch()} />
            : !invitations.data?.length ? <Empty title="No pending invitations" /> : (
              <ul className="divide-y divide-border">
                {invitations.data.map((invitation) => (
                  <li key={invitation.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{invitation.email}</p>
                      <p className="text-xs text-muted-foreground">{roleLabels[invitation.role]}, expires {formatDate(invitation.expires_at, timezone)}</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmation({
                      title: 'Cancel invitation?', body: invitation.email, label: 'Cancel invitation',
                      run: async () => { await membersApi.cancelInvitation(invitation.id); await refresh(); toast('Invitation cancelled.'); },
                    })}>Cancel</Button>
                  </li>
                ))}
              </ul>
            )}
        </Panel>
      )}

      {editingFirm && (
        <FormDialog
          title="Edit firm"
          fields={[
            { name: 'name', label: 'Firm name', required: true, minLength: 2, maxLength: 120 },
            { name: 'timezone', label: 'Timezone', type: 'select', required: true, options: Array.from(new Set([timezone, ...Intl.supportedValuesOf('timeZone')])).map((zone) => ({ value: zone, label: zone })) },
          ]}
          initial={{ name: firm.name, timezone }}
          submitLabel="Save"
          onSubmit={async (values) => { await firmsApi.update({ name: values.name, timezone: values.timezone }); await refresh(); toast('Firm updated.'); }}
          onClose={() => setEditingFirm(false)}
        />
      )}
      {inviting && (
        <FormDialog
          title="Invite a colleague"
          description="No email is sent. Ask them to sign up with this address; the invitation appears when they sign in."
          fields={[
            { name: 'email', label: 'Email', type: 'email', required: true, maxLength: 254 },
            { name: 'role', label: 'Role', type: 'select', required: true, options: toOptions(roleLabels) },
          ]}
          initial={{ email: '', role: 'lawyer' }}
          submitLabel="Create invitation"
          onSubmit={async (values) => { await membersApi.invite({ email: values.email!, role: values.role! }); await refresh(); toast('Invitation created.'); }}
          onClose={() => setInviting(false)}
        />
      )}
      {member && (
        <FormDialog
          title={`Manage ${memberName(member)}`}
          description="Suspended or removed staff lose access immediately."
          fields={[
            { name: 'role', label: 'Role', type: 'select', required: true, options: toOptions(roleLabels) },
            { name: 'status', label: 'Status', type: 'select', required: true, options: [{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'revoked', label: 'Removed' }] },
          ]}
          initial={{ role: member.role, status: member.status }}
          submitLabel="Save"
          onSubmit={async (values) => { await membersApi.update(member.membership_id, { role: values.role, status: values.status }); await refresh(); toast('Staff member updated.'); }}
          onClose={() => setMember(null)}
        />
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
