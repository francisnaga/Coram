'use client';

import { useQuery } from '@tanstack/react-query';
import { SettingsView } from '@/components/SettingsView';
import { Failed, Loading } from '@/components/ui/kit';
import { firmsApi, membersApi } from '@/lib/api';
import { createClient } from '@/lib/supabase';
import { useMembers, useRefresh, useWorkspace } from '@/lib/workspace';

export default function SettingsPage() {
  const { firm, role, timezone, membershipId } = useWorkspace();
  const principal = role === 'principal';
  const members = useMembers();
  const invitations = useQuery({ queryKey: ['invitations'], queryFn: membersApi.invitations, enabled: principal });
  const refresh = useRefresh();

  return (
    <SettingsView key={membershipId} firm={firm} timezone={timezone} principal={principal} membershipId={membershipId}
      members={members.members} invitations={invitations.data ?? []}
      staffState={members.isLoading ? <Loading /> : members.isError ? <Failed error={members.error} retry={() => void members.refetch()} /> : null}
      inviteState={invitations.isLoading ? <Loading /> : invitations.isError ? <Failed error={invitations.error} retry={() => void invitations.refetch()} /> : null}
      saveName={async name => {
        const { error } = await createClient().auth.updateUser({ data: { full_name: name } });
        if (error) throw new Error(error.message);
      }}
      saveFirm={firmsApi.update} update={membersApi.update} invite={membersApi.invite}
      cancelInvitation={membersApi.cancelInvitation} refresh={refresh}
    />
  );
}
