'use client';

import { useEffect, useState, type FormEvent } from 'react';
import axios from 'axios';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Building2, Loader2, ArrowRight, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { firmsApi } from '@/lib/api';
import type { FirmRecord } from '@/types/api';

type WorkspaceState = 'loading' | 'create' | 'multiple' | 'error';

const getApiError = (error: unknown) => {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || error.message;
  }
  return error instanceof Error ? error.message : 'An unexpected error occurred.';
};

export default function WorkspacePage() {
  const router = useRouter();
  const [state, setState] = useState<WorkspaceState>('loading');
  const [firms, setFirms] = useState<FirmRecord[]>([]);
  const [firmName, setFirmName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const loadWorkspaces = async () => {
      try {
        const response = await firmsApi.list();
        if (!mounted) return;

        const availableFirms = response.data.data;
        setFirms(availableFirms);

        if (availableFirms.length === 1) {
          window.localStorage.setItem('chambers.activeFirmId', availableFirms[0].id);
          router.replace('/dashboard');
          return;
        }

        if (availableFirms.length > 1) {
          setState('multiple');
          return;
        }

        setState('create');
      } catch (loadError) {
        if (!mounted) return;
        setError(getApiError(loadError));
        setState('error');
      }
    };

    void loadWorkspaces();

    return () => {
      mounted = false;
    };
  }, [router]);

  const handleCreateWorkspace = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (firmName.trim().length < 2 || isCreating) return;

    setIsCreating(true);
    setError(null);

    try {
      const response = await firmsApi.create(firmName.trim());
      const firmId = response.data.data.id;
      window.localStorage.setItem('chambers.activeFirmId', firmId);
      router.replace('/dashboard');
      router.refresh();
    } catch (createError) {
      setError(getApiError(createError));
    } finally {
      setIsCreating(false);
    }
  };

  if (state === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center px-6">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Checking your firm workspace...
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <section className="w-full max-w-xl">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
            <Building2 className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Chambers workspace</p>
            <p className="text-xs text-muted-foreground">Firm setup</p>
          </div>
        </div>

        {state === 'create' && (
          <div className="space-y-7">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Initial setup</p>
              <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                Create your firm workspace
              </h1>
              <p className="max-w-lg text-sm leading-6 text-muted-foreground">
                This workspace will hold your firm&apos;s clients, matters, staff activity and office records.
                You will be its principal administrator.
              </p>
            </div>

            <form onSubmit={handleCreateWorkspace} className="space-y-5 rounded-2xl border border-border bg-card p-6">
              <div className="space-y-2">
                <label htmlFor="firm-name" className="text-sm font-medium text-foreground">Firm or chambers name</label>
                <Input
                  id="firm-name"
                  value={firmName}
                  onChange={(event) => setFirmName(event.target.value)}
                  placeholder="e.g. Ejike Efobi & Co."
                  autoComplete="organization"
                  maxLength={120}
                  minLength={2}
                  required
                  className="h-11"
                />
                <p className="text-xs text-muted-foreground">You can update the display name later.</p>
              </div>

              {error && (
                <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}

              <Button type="submit" className="w-full" disabled={isCreating || firmName.trim().length < 2}>
                {isCreating ? (
                  <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating workspace</>
                ) : (
                  <>Create workspace <ArrowRight className="ml-2 h-4 w-4" /></>
                )}
              </Button>
            </form>

            <div className="flex items-start gap-3 text-xs leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p>Workspace membership is verified by the server. Creating a workspace does not automatically grant access to another firm&apos;s records.</p>
            </div>
          </div>
        )}

        {state === 'multiple' && (
          <div className="space-y-5 rounded-2xl border border-border bg-card p-6">
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold text-foreground">Multiple workspaces found</h1>
              <p className="text-sm leading-6 text-muted-foreground">
                This build does not yet support safely switching between firms. The matter and document APIs
                must enforce firm and matter-level permissions before multi-firm switching is enabled.
              </p>
            </div>
            <div className="space-y-2">
              {firms.map((firm) => (
                <div key={firm.id} className="rounded-lg border border-border px-4 py-3">
                  <p className="text-sm font-medium text-foreground">{firm.name}</p>
                  <p className="text-xs text-muted-foreground">{firm.membership.role}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Sign out and use the account associated with the workspace you need, or contact the workspace administrator.</p>
            <Button asChild variant="outline" className="w-full">
              <Link href="/auth">Return to sign in</Link>
            </Button>
          </div>
        )}

        {state === 'error' && (
          <div className="space-y-5 rounded-2xl border border-border bg-card p-6">
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold text-foreground">Workspace could not be loaded</h1>
              <p className="text-sm leading-6 text-muted-foreground">
                Check your session and API configuration. The firm foundation migration must also be applied
                to the connected database before workspace setup is available.
              </p>
            </div>
            {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
            <Button onClick={() => window.location.reload()} className="w-full">Try again</Button>
            <Button asChild variant="outline" className="w-full">
              <Link href="/auth">Return to sign in</Link>
            </Button>
          </div>
        )}
      </section>
    </main>
  );
}
