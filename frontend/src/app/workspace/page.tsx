'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Brand } from '@/components/Brand';
import { Button } from '@/components/ui/button';
import { Failed, FormDialog, Loading, Panel } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { firmsApi, invitationsApi, writeActiveFirm, readActiveFirm } from '@/lib/api';
import { getErrorMessage } from '@/lib/errors';
import { createClient } from '@/lib/supabase';
import { roleLabels } from '@/lib/workspace';

export default function WorkspacePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const firms = useQuery({ queryKey: ['firms'], queryFn: firmsApi.list });
  const invitations = useQuery({ queryKey: ['my-invitations'], queryFn: invitationsApi.mine });

  const open = (id: string) => {
    writeActiveFirm(id);
    queryClient.clear();
    router.push('/dashboard');
  };
  // With one firm and nothing to accept, there is no choice to make at sign-in.
  const only = firms.data?.length === 1 && invitations.data?.length === 0 ? firms.data[0]!.id : null;
  useEffect(() => {
    if (!only || readActiveFirm()) return;
    writeActiveFirm(only);
    queryClient.clear();
    router.replace('/dashboard');
  }, [only, queryClient, router]);
  const accept = async (id: string) => {
    try {
      open(await invitationsApi.accept(id));
    } catch (error) {
      toast(getErrorMessage(error), 'error');
    }
  };
  const signOut = async () => {
    await createClient().auth.signOut();
    writeActiveFirm(null);
    queryClient.clear();
    router.replace('/auth');
  };

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-10">
      <Brand />
      <h1 className="font-serif text-3xl">Your workspaces</h1>
      {Boolean(invitations.data?.length) && (
        <Panel title="Invitations">
          <ul className="divide-y divide-border">
            {invitations.data!.map((invitation) => (
              <li key={invitation.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div><p className="text-sm font-semibold">{invitation.firm_name}</p><p className="text-xs text-muted-foreground">{roleLabels[invitation.role]}</p></div>
                <Button size="sm" onClick={() => void accept(invitation.id)}>Accept</Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel>
        {firms.isLoading ? <Loading /> : firms.isError ? <Failed error={firms.error} retry={() => void firms.refetch()} />
          : !firms.data?.length ? <p className="p-5 text-sm text-muted-foreground">You are not in a firm yet. Create one, or ask your principal to invite the email you signed up with.</p>
          : (
            <ul className="divide-y divide-border">
              {firms.data.map((firm) => (
                <li key={firm.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div><p className="text-sm font-semibold">{firm.name}</p><p className="text-xs text-muted-foreground">{roleLabels[firm.membership.role]}</p></div>
                  <Button size="sm" onClick={() => open(firm.id)}>Open</Button>
                </li>
              ))}
            </ul>
          )}
      </Panel>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => setCreating(true)}>Create a firm</Button>
        <Button variant="ghost" onClick={() => void signOut()}>Sign out</Button>
      </div>
      {creating && (
        <FormDialog
          title="Create a firm workspace"
          description="You will be its principal."
          fields={[{ name: 'name', label: 'Firm or chambers name', required: true, minLength: 2, maxLength: 120 }]}
          initial={{ name: '' }}
          submitLabel="Create workspace"
          onSubmit={async (values) => open((await firmsApi.create(values.name!)).data.data.id)}
          onClose={() => setCreating(false)}
        />
      )}
    </main>
  );
}
