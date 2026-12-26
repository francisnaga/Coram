'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { TaskList } from '@/components/records/tasks';
import { EventList } from '@/components/records/diary';
import { Empty, Failed, Loading, PageHeader, Panel } from '@/components/ui/kit';
import { diaryApi, tasksApi } from '@/lib/api';
import { dayKey, fromLocalInput } from '@/lib/format';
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
  const soonTo = new Date(Date.parse(to) + 7 * 86_400_000).toISOString();
  const soon = useQuery({ queryKey: ['diary', 'soon', today], queryFn: () => diaryApi.list({ from: new Date(Date.parse(to) + 60_000).toISOString(), to: soonTo, status: 'scheduled', limit: 20 }) });
  const overdue = useQuery({ queryKey: ['tasks', 'overdue'], queryFn: () => tasksApi.list({ due: 'overdue', limit: 5 }) });

  return (
    <>
      <PageHeader title="Today" />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Section title="Diary" href="/dashboard/diary" query={todays} empty="Nothing scheduled today">
          {(rows) => <EventList events={rows} days={false} />}
        </Section>
        <Section title="Overdue tasks" href="/dashboard/tasks" query={overdue} empty="Nothing overdue" hideIfEmpty>
          {(rows) => <TaskList tasks={rows} />}
        </Section>
        <Section title="Next 7 days" href="/dashboard/diary" query={soon} empty="Nothing in the next 7 days">
          {(rows) => <EventList events={rows} />}
        </Section>
      </div>
    </>
  );
}
