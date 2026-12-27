'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { TodaySummary } from '@/components/TodaySummary';
import { TaskDialog, TaskList } from '@/components/records/tasks';
import { EventList } from '@/components/records/diary';
import { Failed, Loading, Panel } from '@/components/ui/kit';
import { diaryApi, tasksApi, workItemsApi } from '@/lib/api';
import { dayKey, formatDateTime, fromLocalInput } from '@/lib/format';
import { useWorkspace } from '@/lib/workspace';
import type { Page } from '@/types/api';

type Result<T> = { data?: Page<T>; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown };
const count = (query: Result<unknown>) => query.isError ? undefined : query.data?.page.total;

function Section<T>({ id, title, href, query, empty, children }: {
  id: string;
  title: string;
  href: string;
  empty: string;
  query: Result<T>;
  children: (rows: T[]) => React.ReactNode;
}) {
  const rows = query.data?.data ?? [];
  return (
    <div id={id} tabIndex={-1} className="min-w-0 scroll-mt-20 rounded-lg target:ring-2 target:ring-primary/40">
      <Panel title={title} action={
        <Link href={href} aria-label={'View all ' + title.toLowerCase()} className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
          View all <ChevronRight className="size-4" />
        </Link>
      }>
        {query.isLoading ? <Loading /> : query.isError ? <Failed error={query.error} retry={() => void query.refetch()} />
          : !rows.length ? <p className="px-4 py-6 text-sm text-muted-foreground">{empty}</p> : children(rows)}
        {!query.isError && query.data && query.data.page.total > rows.length && (
          <p className="border-t px-4 py-2 text-xs text-muted-foreground">Showing {rows.length} of {query.data.page.total}</p>
        )}
      </Panel>
    </div>
  );
}

export default function OverviewPage() {
  const { timezone } = useWorkspace();
  const [creating, setCreating] = useState(false);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const today = dayKey(now, timezone);
  const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: timezone }).format(now);
  // Convert each local midnight separately so the week also works across clock changes.
  const midnight = (offset: number) => {
    const day = new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
    return fromLocalInput(day + 'T00:00', timezone);
  };
  const endBefore = (offset: number) => new Date(Date.parse(midnight(offset)) - 1).toISOString();
  const from = midnight(0);
  const todays = useQuery({ queryKey: ['diary', 'today', from], queryFn: () => diaryApi.list({ from, to: endBefore(1), status: 'scheduled' }) });
  const soon = useQuery({ queryKey: ['diary', 'soon', from], queryFn: () => diaryApi.list({ from: midnight(1), to: endBefore(8), status: 'scheduled', limit: 5 }) });
  const overdue = useQuery({ queryKey: ['tasks', 'overdue'], queryFn: () => tasksApi.list({ due: 'overdue', limit: 5 }), refetchInterval: 60000 });
  const review = useQuery({ queryKey: ['diary', 'unverified'], queryFn: () => diaryApi.list({ verificationStatus: 'unverified', status: 'scheduled', limit: 5 }) });
  const queue = useQuery({ queryKey: ['work-items', 'overview'], queryFn: () => workItemsApi.list({ status: 'active', limit: 5 }) });

  return (
    <>
      <TodaySummary date={date} onCreate={() => setCreating(true)}
        counts={{ schedule: count(todays), overdue: count(overdue), review: count(review), queue: count(queue) }} />
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Section id="schedule" title="Court diary" href="/dashboard/diary" query={todays} empty="Nothing scheduled today">
          {rows => <EventList events={rows} days={false} />}
        </Section>
        <Section id="overdue" title="Overdue tasks" href="/dashboard/tasks" query={overdue} empty="No overdue tasks">
          {rows => <TaskList tasks={rows} />}
        </Section>
        <Section id="review" title="Unverified dates" href="/dashboard/diary" query={review} empty="No dates awaiting verification">
          {rows => <EventList events={rows} />}
        </Section>
        <Section id="queue" title="Work queue" href="/dashboard/work-queue" query={queue} empty="No incoming work to triage">
          {rows => <ul className="divide-y">
            {rows.map(item => (
              <li key={item.id}>
                <Link href="/dashboard/work-queue" className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{item.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(item.received_at, timezone)}</p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>}
        </Section>
      </div>
      <Section id="week" title="Next 7 days" href="/dashboard/diary" query={soon} empty="Nothing scheduled in the next seven days">
        {rows => <EventList events={rows} />}
      </Section>
      {creating && <TaskDialog onClose={() => setCreating(false)} />}
    </>
  );
}
