'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Building2,
  Loader2,
  LogOut,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { CoramLogo } from '@/components/brand/CoramLogo';
import { firmsApi } from '@/lib/api';
import { createClient } from '@/lib/supabase';
import { clearActiveFirmId, setActiveFirmId } from '@/lib/activeFirm';
import { getErrorMessage } from '@/lib/errors';
import { roleLabels } from '@/lib/format';
import type { FirmRecord } from '@/types/api';

type WorkspaceState = 'loading' | 'create' | 'select' | 'error';

export default function WorkspacePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [state, setState] = useState<WorkspaceState>('loading');
  const [firms, setFirms] = useState<FirmRecord[]>([]);
  const [firmName, setFirmName] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const loadWorkspaces = async () => {
      try {
        const response = await firmsApi.list();
        if (!mounted) return;

        const available = response.data.data;
        setFirms(available);

        if (available.length === 1) {
          setActiveFirmId(available[0].id);
          router.replace('/dashboard');
          return;
        }

        if (available.length > 1) {
          setState('select');
          return;
        }

        setState('create');
      } catch (loadError) {
        if (!mounted) return;
        setError(getErrorMessage(loadError, 'Unable to load your workspaces.'));
        setState('error');
      }
    };

    void loadWorkspaces();

    return () => {
      mounted = false;
    };
  }, [router]);

  const enterWorkspace = (firmId: string) => {
    setActiveFirmId(firmId);
    queryClient.clear();
    router.replace('/dashboard');
    router.refresh();
  };

  const handleCreateWorkspace = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (firmName.trim().length < 2 || isCreating) return;

    setIsCreating(true);
    setError(null);

    try {
      const response = await firmsApi.create(firmName.trim());
      enterWorkspace(response.data.data.id);
    } catch (createError) {
      setError(getErrorMessage(createError, 'Unable to create workspace.'));
    } finally {
      setIsCreating(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await createClient().auth.signOut();
    } finally {
      clearActiveFirmId();
      queryClient.clear();
      router.replace('/auth');
      router.refresh();
    }
  };

  if (state === 'loading') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6">
        <CoramLogo markClassName="h-6 w-6" />
        <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Opening your workspace…
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-5 py-12">
      <section className="w-full max-w-xl">
        <div className="mb-8 flex items-center justify-between">
          <CoramLogo markClassName="h-6 w-6" />
          <Button variant="ghost" size="sm" onClick={handleSignOut} className="text-muted-foreground">
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>

        {(state === 'create' || (state === 'select' && showCreateForm)) && (
          <div className="space-y-6 rounded-2xl border border-border bg-card p-7 shadow-xs sm:p-8">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brass">
                Firm setup
              </p>
              <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground">
                Create your firm workspace
              </h1>
              <p className="text-sm leading-6 text-muted-foreground">
                Your workspace keeps your firm&apos;s clients, matters, work queue and court diary
                strictly isolated. You will be added as its Principal.
              </p>
            </div>

            <form onSubmit={handleCreateWorkspace} className="space-y-5">
              <div className="space-y-2">
                <label htmlFor="firm-name" className="text-sm font-medium text-foreground">
                  Firm or chambers name
                </label>
                <Input
                  id="firm-name"
                  value={firmName}
                  onChange={(event) => setFirmName(event.target.value)}
                  placeholder="e.g. Ejike Efobi & Co."
                  autoComplete="organization"
                  maxLength={120}
                  minLength={2}
                  required
                  autoFocus
                  className="h-11"
                />
                <p className="text-xs text-muted-foreground">
                  You can update the display name and timezone anytime in Settings.
                </p>
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/25 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
                >
                  {error}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                {state === 'select' && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowCreateForm(false);
                      setError(null);
                    }}
                  >
                    Back to workspaces
                  </Button>
                )}
                <Button
                  type="submit"
                  className={state === 'create' ? 'w-full' : ''}
                  disabled={isCreating || firmName.trim().length < 2}
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Creating workspace…
                    </>
                  ) : (
                    <>
                      Create workspace <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              </div>
            </form>

            <div className="flex items-start gap-2.5 border-t border-border pt-5 text-xs leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brass" />
              <p>
                Workspace membership is verified on the server for every request. Creating a
                workspace never grants access to another firm&apos;s records.
              </p>
            </div>
          </div>
        )}

        {state === 'select' && !showCreateForm && (
          <div className="space-y-6 rounded-2xl border border-border bg-card p-7 shadow-xs sm:p-8">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brass">
                Workspaces
              </p>
              <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground">
                Select a firm workspace
              </h1>
              <p className="text-sm leading-6 text-muted-foreground">
                Switching clears cached records immediately so each firm stays cleanly separated.
              </p>
            </div>

            <div className="space-y-2.5">
              {firms.map((firm) => (
                <button
                  key={firm.id}
                  type="button"
                  onClick={() => enterWorkspace(firm.id)}
                  className="group flex w-full items-center justify-between gap-4 rounded-xl border border-border bg-background px-4 py-3.5 text-left transition-colors hover:border-brass/50 hover:bg-muted/40"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{firm.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{firm.timezone}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <Badge variant="outline">{roleLabels[firm.membership.role]}</Badge>
                    <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                </button>
              ))}
            </div>

            <div className="border-t border-border pt-5">
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  setShowCreateForm(true);
                  setError(null);
                }}
              >
                <Plus className="h-4 w-4" /> Create another workspace
              </Button>
            </div>
          </div>
        )}

        {state === 'error' && (
          <div className="space-y-5 rounded-2xl border border-border bg-card p-7 shadow-xs sm:p-8">
            <div className="space-y-2">
              <h1 className="font-serif text-2xl font-semibold text-foreground">
                Workspace could not be loaded
              </h1>
              <p className="text-sm leading-6 text-muted-foreground">
                We couldn&apos;t connect to your workspace list. Check your session or try again in
                a moment.
              </p>
            </div>
            {error && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/25 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
              >
                {error}
              </p>
            )}
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Button onClick={() => window.location.reload()} className="flex-1">
                Try again
              </Button>
              <Button variant="outline" onClick={handleSignOut} className="flex-1">
                Sign out
              </Button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
