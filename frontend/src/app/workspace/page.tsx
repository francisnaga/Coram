'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, ChevronRight, Plus } from 'lucide-react';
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
    <main className="mx-auto max-w-xl space-y-6 px-4 py-10 sm:py-20">
      <header className="flex items-center justify-between border-b pb-5">
        <Brand />
        <Button variant="ghost" onClick={() => void signOut()}>Sign out</Button>
      </header>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Your workspaces</h1>
        <p className="mt-2 text-sm text-muted-foreground">Choose a firm to continue or create a workspace for your chambers.</p>
      </div>
      {invitations.isError && <Panel title="Invitations"><Failed error={invitations.error} retry={() => void invitations.refetch()} /></Panel>}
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
      <Panel title="Your firms">
        {firms.isLoading ? <Loading /> : firms.isError ? <Failed error={firms.error} retry={() => void firms.refetch()} />
          : !firms.data?.length ? <p className="p-5 text-sm text-muted-foreground">You are not in a firm yet. Create one, or ask your principal to invite the email you signed up with.</p>
          : (
            <ul className="divide-y divide-border">
              {firms.data.map((firm) => (
                <li key={firm.id}>
                  <button type="button" onClick={() => open(firm.id)}
                    className="flex w-full items-center gap-4 p-4 text-left transition-colors hover:bg-muted/60 focus-visible:-outline-offset-2">
                    <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary/10 text-primary"><Building2 className="size-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold wrap-anywhere">{firm.name}</span>
                      <span className="text-xs text-muted-foreground">{roleLabels[firm.membership.role]}</span>
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          )}
      </Panel>
      <Button variant="outline" className="w-full sm:h-11" onClick={() => setCreating(true)}><Plus />Create a firm</Button>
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
