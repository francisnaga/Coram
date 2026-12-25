'use client';

import Link from 'next/link';
import { Camera, Mic } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { TaskList } from '@/components/records/tasks';
import { EventList } from '@/components/records/diary';
import { Empty, Failed, Loading, PageHeader, Panel } from '@/components/ui/kit';
import { diaryApi, mattersApi, tasksApi, workItemsApi } from '@/lib/api';
import { dayKey, formatDateTime, fromLocalInput } from '@/lib/format';
import { useWorkspace } from '@/lib/workspace';
import type { Page } from '@/types/api';

function Section<T>({ title, href, query, empty, children }: {
  title: string; href: string; empty: string;
  query: { data?: Page<T>; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  children: (rows: T[]) => React.ReactNode;
}) {
  return (
    <Panel title={query.data ? `${title} (${query.data.page.total})` : title} action={<Link href={href} className="text-xs font-medium text-brass hover:underline">View all</Link>}>
      {query.isLoading ? <Loading /> : query.isError ? <Failed error={query.error} retry={() => void query.refetch()} />
        : query.data!.data.length === 0 ? <Empty title={empty} /> : children(query.data!.data)}
    </Panel>
  );
}

export default function OverviewPage() {
  const { timezone, firm } = useWorkspace();
  const today = dayKey(new Date(), timezone);
  const from = fromLocalInput(`${today}T00:00`, timezone);
  const to = fromLocalInput(`${today}T23:59`, timezone);

  const todays = useQuery({ queryKey: ['diary', 'today', today], queryFn: () => diaryApi.list({ from, to, status: 'scheduled' }) });
  const unverified = useQuery({ queryKey: ['diary', 'unverified'], queryFn: () => diaryApi.list({ verificationStatus: 'unverified', status: 'scheduled', limit: 5 }) });
  const overdue = useQuery({ queryKey: ['tasks', 'overdue'], queryFn: () => tasksApi.list({ due: 'overdue', limit: 5 }) });
  const queue = useQuery({ queryKey: ['work-items', 'overview'], queryFn: () => workItemsApi.list({ status: 'active', limit: 5 }) });
  const matters = useQuery({ queryKey: ['matters', 'count'], queryFn: () => mattersApi.list({ status: 'active', limit: 1 }) });

  return (
    <>
      <PageHeader title="Today" description={`${firm.name}${matters.data ? ` · ${matters.data.page.total} active ${matters.data.page.total === 1 ? 'matter' : 'matters'}` : ''}`} />
      <Link href="/dashboard/capture" className="flex items-center gap-4 rounded-3xl bg-primary p-4 text-primary-foreground">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-ribbon text-white"><Mic className="h-6 w-6" aria-hidden="true" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold">Say it or snap it</span>
          <span className="block text-sm opacity-85">Tasks and dates get filled in and assigned.</span>
        </span>
        <Camera className="h-6 w-6 shrink-0" aria-hidden="true" />
      </Link>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Section title="Today’s diary" href="/dashboard/diary" query={todays} empty="Nothing scheduled today">{(rows) => <EventList events={rows} />}</Section>
        <Section title="Overdue tasks" href="/dashboard/tasks" query={overdue} empty="Nothing overdue">{(rows) => <TaskList tasks={rows} />}</Section>
        <Section title="Unverified legal dates" href="/dashboard/diary" query={unverified} empty="No dates waiting for verification">{(rows) => <EventList events={rows} />}</Section>
        <Section title="Work queue" href="/dashboard/work-queue" query={queue} empty="The queue is clear">
          {(rows) => (
            <ul className="divide-y divide-border">
              {rows.map((item) => (
                <li key={item.id} className="px-4 py-3">
                  <Link href="/dashboard/work-queue" className="text-sm font-semibold hover:underline">{item.title}</Link>
                  <p className="mt-1 text-xs text-muted-foreground">Received {formatDateTime(item.received_at, timezone)}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
