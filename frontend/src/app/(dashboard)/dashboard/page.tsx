'use client';

import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Users, BriefcaseBusiness, ArrowRight } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { clientsApi, mattersApi } from '@/lib/api';

export default function DashboardPage() {
  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: async () => (await clientsApi.list()).data,
  });
  const mattersQuery = useQuery({
    queryKey: ['matters', { search: undefined, status: undefined }],
    queryFn: async () => (await mattersApi.list()).data.data,
  });

  const clients = clientsQuery.data ?? [];
  const matters = mattersQuery.data ?? [];
  const activeMatters = matters.filter((matter) => matter.status === 'open' || matter.status === 'on_hold');

  const stats = [
    { name: 'Clients visible to you', value: clients.length, icon: Users },
    { name: 'Active matters', value: activeMatters.length, icon: BriefcaseBusiness },
  ];

  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Chambers</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">Overview</h1>
        <p className="mt-2 text-sm text-muted-foreground">A view of the matters and client records available to your account.</p>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {stats.map((stat) => (
          <Card key={stat.name} className="border-border bg-card">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{stat.name}</CardTitle>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-semibold tabular-nums text-foreground">
                {clientsQuery.isLoading || mattersQuery.isLoading ? '—' : stat.value}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <section className="rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Recently updated matters</h2>
            <p className="mt-1 text-xs text-muted-foreground">Your latest matter activity.</p>
          </div>
          <Link href="/dashboard/matters" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
            All matters <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        {mattersQuery.isLoading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2].map((value) => <div key={value} className="h-12 animate-pulse rounded-md bg-muted/60" />)}
          </div>
        ) : mattersQuery.isError ? (
          <p className="px-5 py-8 text-sm text-muted-foreground">Matter information is unavailable. Check the database migration and active firm selection.</p>
        ) : matters.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-muted-foreground">No matters are available yet.</p>
            <Link href="/dashboard/matters" className="mt-3 inline-flex text-sm font-medium text-primary hover:underline">Open matter register</Link>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {matters.slice(0, 6).map((matter) => (
              <Link key={matter.id} href={'/dashboard/matters/' + matter.id} className="flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-muted/20 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-primary">{matter.reference}</p>
                  <p className="mt-1 truncate text-sm font-medium text-foreground">{matter.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {matter.matter_types?.name || 'Matter'} · {matter.matter_parties?.[0]?.party_name || 'No party linked'}
                  </p>
                </div>
                <span className="w-fit rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
                  {matter.status.replace('_', ' ')}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
