'use client';

import Link from 'next/link';
import { ChevronRight, Mic } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { TaskList } from '@/components/records/tasks';
import { EventList } from '@/components/records/diary';
import { Empty, Failed, Loading, PageHeader, Panel } from '@/components/ui/kit';
import { diaryApi, tasksApi, workItemsApi } from '@/lib/api';
import { dayKey, formatDateTime, fromLocalInput } from '@/lib/format';
import { useWorkspace } from '@/lib/workspace';
import type { Page } from '@/types/api';

function Section<T>({ title, href, query, empty, hideIfEmpty, children }: {
  title: string;
  href: string;
  empty: string;
  hideIfEmpty?: boolean;
  query: { data?: Page<T>; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  children: (rows: T[]) => React.ReactNode;
}) {
  if (hideIfEmpty && query.data && query.data.data.length === 0) return null;
  return (
    <Panel
      title={title}
      action={
        <Link href={href} className="inline-flex items-center gap-0.5 text-xs font-medium text-muted-foreground hover:text-foreground">
          View all
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      }
    >
      {query.isLoading ? <Loading /> : query.isError ? <Failed error={query.error} retry={() => void query.refetch()} />
        : query.data!.data.length === 0 ? <Empty title={empty} /> : children(query.data!.data)}
    </Panel>
  );
}

export default function OverviewPage() {
  const { timezone } = useWorkspace();
  const today = dayKey(new Date(), timezone);
  const from = fromLocalInput(`${today}T00:00`, timezone);
  const to = fromLocalInput(`${today}T23:59`, timezone);

  const todays = useQuery({ queryKey: ['diary', 'today', today], queryFn: () => diaryApi.list({ from, to, status: 'scheduled' }) });
  const unverified = useQuery({ queryKey: ['diary', 'unverified'], queryFn: () => diaryApi.list({ from, verificationStatus: 'unverified', status: 'scheduled', limit: 5 }) });
  const overdue = useQuery({ queryKey: ['tasks', 'overdue'], queryFn: () => tasksApi.list({ due: 'overdue', limit: 5 }) });
  const todayRows = (todays.data as unknown as { data?: { id: string }[] } | { id: string }[] | undefined);
  const todayIds = new Set((Array.isArray(todayRows) ? todayRows : todayRows?.data ?? []).map((row) => row.id));
  const queue = useQuery({ queryKey: ['work-items', 'overview'], queryFn: () => workItemsApi.list({ status: 'active', limit: 5 }) });

  return (
    <>
      <PageHeader title="Today" />
      <Link href="/dashboard/capture" className="flex items-center gap-3 rounded-full border border-border bg-card px-4 py-3 text-sm text-muted-foreground hover:bg-muted">
        <Mic className="h-5 w-5 text-primary" aria-hidden="true" />
        Tell the Clerk, or ask it anything
      </Link>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Section title="Court diary" href="/dashboard/diary" query={todays} empty="Nothing scheduled today">
          {(rows) => <EventList events={rows} days={false} />}
        </Section>
        <Section title="Overdue tasks" href="/dashboard/tasks" query={overdue} empty="Nothing overdue" hideIfEmpty>
          {(rows) => <TaskList tasks={rows} />}
        </Section>
        <Section title="Unverified dates" href="/dashboard/diary" query={unverified} empty="No other unverified dates">
          {(rows) => rows.every((row) => todayIds.has(row.id)) ? <p className="p-4 text-sm text-muted-foreground">Today’s dates are in the court diary above.</p> : <EventList events={rows.filter((row) => !todayIds.has(row.id))} />}
        </Section>
        <Section title="Incoming" href="/dashboard/work-queue" query={queue} empty="" hideIfEmpty>
          {(rows) => (
            <ul className="divide-y divide-border">
              {rows.map((item) => (
                <li key={item.id}>
                  <Link href="/dashboard/work-queue" className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/60">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{item.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(item.received_at, timezone)}</p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
