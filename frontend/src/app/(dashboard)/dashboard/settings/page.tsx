'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Building2,
  LockKeyhole,
  Moon,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { NativeSelect } from '@/components/ui/select-native';
import { Skeleton } from '@/components/ui/skeleton';
import { useTheme } from '@/components/ThemeProvider';
import { formatMemberLabel, useActiveFirm, useFirmMembers } from '@/hooks/useActiveFirm';
import { firmsApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/errors';
import { COMMON_TIMEZONES, formatDate, roleLabels } from '@/lib/format';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { activeFirm, role, membershipId, firms, isLoading } = useActiveFirm();
  const membersQuery = useFirmMembers(Boolean(activeFirm));
  const { theme, setTheme } = useTheme();

  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('Africa/Lagos');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeFirm) {
      setName(activeFirm.name);
      setTimezone(activeFirm.timezone);
    }
  }, [activeFirm]);

  const isPrincipal = role === 'principal';

  const updateFirmMutation = useMutation({
    mutationFn: () =>
      firmsApi.updateCurrent({
        name: name.trim(),
        timezone,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['firms'] });
      toast.success('Firm settings saved');
      setError(null);
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Firm name must be at least 2 characters.');
      return;
    }
    updateFirmMutation.mutate();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brass">
          Workspace
        </p>
        <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Settings
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Manage your firm profile, timezone, staff directory and interface preferences.
        </p>
      </header>

      {/* Firm profile */}
      <section className="rounded-2xl border border-border bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-4 w-4 text-muted-foreground" />
            <h2 className="font-serif text-lg font-semibold text-foreground">Firm profile</h2>
          </div>
          {activeFirm && (
            <Badge variant="outline">{roleLabels[activeFirm.membership.role]}</Badge>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-4 p-6">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-1/2" />
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-5 p-6">
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="settings-firm-name" className="text-sm font-medium text-foreground">
                  Firm or chambers name
                </label>
                <Input
                  id="settings-firm-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  disabled={!isPrincipal || updateFirmMutation.isPending}
                  minLength={2}
                  maxLength={120}
                  required
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="settings-timezone" className="text-sm font-medium text-foreground">
                  Default firm timezone
                </label>
                <NativeSelect
                  id="settings-timezone"
                  value={timezone}
                  onChange={(event) => setTimezone(event.target.value)}
                  disabled={!isPrincipal || updateFirmMutation.isPending}
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>

            {!isPrincipal && (
              <p className="text-xs text-muted-foreground">
                Only a firm Principal can modify the workspace name or default timezone.
              </p>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <Button variant="outline" size="sm" asChild>
                <Link href="/workspace">
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  {firms.length > 1 ? 'Switch workspace' : 'Manage workspaces'}
                </Link>
              </Button>
              {isPrincipal && (
                <Button type="submit" size="sm" disabled={updateFirmMutation.isPending}>
                  {updateFirmMutation.isPending ? 'Saving…' : 'Save changes'}
                </Button>
              )}
            </div>
          </form>
        )}
      </section>

      {/* Appearance */}
      <section className="rounded-2xl border border-border bg-card shadow-xs">
        <div className="border-b border-border px-6 py-4">
          <h2 className="font-serif text-lg font-semibold text-foreground">Appearance</h2>
          <p className="text-xs text-muted-foreground">
            Choose between Parchment (light) and Obsidian (dark) interface themes.
          </p>
        </div>
        <div className="grid gap-3 p-6 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`flex items-center gap-3.5 rounded-xl border p-4 text-left transition-colors ${
              theme === 'light'
                ? 'border-primary bg-muted/50 ring-1 ring-primary'
                : 'border-border hover:bg-muted/30'
            }`}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-[#F6F4EF] text-[#0B111A]">
              <Sun className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Parchment</p>
              <p className="text-xs text-muted-foreground">Bright daylight reading surface</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`flex items-center gap-3.5 rounded-xl border p-4 text-left transition-colors ${
              theme === 'dark'
                ? 'border-brass bg-muted/50 ring-1 ring-brass'
                : 'border-border hover:bg-muted/30'
            }`}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#232F42] bg-[#0B111A] text-[#F4F1E9]">
              <Moon className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Obsidian</p>
              <p className="text-xs text-muted-foreground">Low-glare evening chambers theme</p>
            </div>
          </button>
        </div>
      </section>

      {/* Staff directory */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-4 w-4 text-muted-foreground" />
            <div>
              <h2 className="font-serif text-lg font-semibold text-foreground">Staff directory</h2>
              <p className="text-xs text-muted-foreground">Active members in this workspace</p>
            </div>
          </div>
          <Badge variant="outline">Invites coming soon</Badge>
        </div>
        {membersQuery.isLoading ? (
          <div className="space-y-3 p-6">
            <Skeleton className="h-12 w-full" />
          </div>
        ) : (membersQuery.data ?? []).length === 0 ? (
          <p className="px-6 py-8 text-sm text-muted-foreground">
            No member records are visible for this workspace.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {(membersQuery.data ?? []).map((member) => (
              <div
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5"
              >
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {formatMemberLabel(member, membershipId)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Joined {formatDate(member.joined_at)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={member.role === 'principal' ? 'brass' : 'default'}>
                    {roleLabels[member.role]}
                  </Badge>
                  <Badge variant={member.status === 'active' ? 'success' : 'outline'}>
                    {member.status}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Security & Module status */}
      <section className="rounded-2xl border border-border bg-card p-6 shadow-xs">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-4 w-4 text-brass" />
          <h2 className="font-serif text-lg font-semibold text-foreground">
            Security & module status
          </h2>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <p className="text-xs font-semibold text-foreground">Tenant isolation</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Every query executes with your personal session token under PostgreSQL Row-Level
              Security.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <LockKeyhole className="h-3.5 w-3.5 text-brass" /> Disabled modules
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Document uploads and AI research remain disabled until private storage and audit
              gates pass.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
