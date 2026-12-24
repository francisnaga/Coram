'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  ClipboardList,
  Clock3,
  ListTodo,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { clientsApi, diaryApi, mattersApi, tasksApi, workItemsApi } from '@/lib/api';
import { useActiveFirm } from '@/hooks/useActiveFirm';
import {
  dateKeyInTimeZone,
  DEFAULT_TIMEZONE,
  eventTypeLabels,
  formatDateTime,
  formatEventTime,
  isTaskOverdue,
  matterStatusLabels,
  priorityLabels,
} from '@/lib/format';
import type { MatterPriority, MatterStatus } from '@/types/api';

const statusBadgeVariant = (status: MatterStatus) => {
  switch (status) {
    case 'open':
      return 'success' as const;
    case 'on_hold':
      return 'warning' as const;
    case 'completed':
      return 'default' as const;
    case 'archived':
      return 'outline' as const;
  }
};

const priorityBadgeVariant = (priority: MatterPriority) => {
  switch (priority) {
    case 'urgent':
      return 'danger' as const;
    case 'high':
      return 'warning' as const;
    default:
      return 'outline' as const;
  }
};

export default function DashboardPage() {
  const { activeFirm } = useActiveFirm();
  const timeZone = activeFirm?.timezone || DEFAULT_TIMEZONE;

  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: async () => (await clientsApi.list()).data.data,
  });
  const mattersQuery = useQuery({
    queryKey: ['matters', { dashboard: true }],
    queryFn: async () => (await mattersApi.list({ limit: 50 })).data.data,
  });
  const workQueueQuery = useQuery({
    queryKey: ['work-items', { status: 'active' }],
    queryFn: async () => (await workItemsApi.list({ status: 'active', limit: 50 })).data.data,
  });
  const tasksQuery = useQuery({
    queryKey: ['tasks', { status: 'active' }],
    queryFn: async () => (await tasksApi.list({ status: 'active', limit: 50 })).data.data,
  });
  const diaryQuery = useQuery({
    queryKey: ['diary', { status: 'scheduled' }],
    queryFn: async () => (await diaryApi.list({ status: 'scheduled', limit: 100 })).data.data,
  });

  const clients = clientsQuery.data ?? [];
  const matters = mattersQuery.data ?? [];
  const queueItems = workQueueQuery.data ?? [];
  const tasks = tasksQuery.data ?? [];
  const diaryEvents = diaryQuery.data ?? [];

  const todayKey = useMemo(() => dateKeyInTimeZone(new Date(), timeZone), [timeZone]);

  const activeMatters = useMemo(
    () => matters.filter((m) => m.status === 'open' || m.status === 'on_hold'),
    [matters],
  );
  const overdueTasks = useMemo(
    () => tasks.filter((t) => isTaskOverdue(t.due_at, t.status)),
    [tasks],
  );
  const todaysEvents = useMemo(
    () => diaryEvents.filter((e) => dateKeyInTimeZone(new Date(e.starts_at), e.timezone || timeZone) === todayKey),
    [diaryEvents, timeZone, todayKey],
  );
  const unverifiedDates = useMemo(
    () =>
      diaryEvents.filter(
        (e) =>
          (e.event_type === 'hearing' || e.event_type === 'filing_deadline') &&
          (e.verification_status === 'unverified' || e.verification_status === 'disputed'),
      ),
    [diaryEvents],
  );

  const upcomingDiary = useMemo(
    () =>
      diaryEvents
        .filter((e) => {
          const eventKey = dateKeyInTimeZone(new Date(e.starts_at), e.timezone || timeZone);
          return eventKey >= todayKey;
        })
        .slice(0, 5),
    [diaryEvents, timeZone, todayKey],
  );

  const kpis = [
    {
      label: 'Active matters',
      value: activeMatters.length,
      sub: `${clients.length} client${clients.length === 1 ? '' : 's'} visible`,
      href: '/dashboard/matters',
      icon: BriefcaseBusiness,
      loading: mattersQuery.isLoading,
      highlight: false,
    },
    {
      label: "Today's diary",
      value: todaysEvents.length,
      sub: `${timeZone}`,
      href: '/dashboard/diary',
      icon: CalendarDays,
      loading: diaryQuery.isLoading,
      highlight: todaysEvents.length > 0,
    },
    {
      label: 'Unverified dates',
      value: unverifiedDates.length,
      sub: unverifiedDates.length > 0 ? 'Awaiting lawyer review' : 'All legal dates checked',
      href: '/dashboard/diary',
      icon: AlertTriangle,
      loading: diaryQuery.isLoading,
      highlight: unverifiedDates.length > 0,
      tone: unverifiedDates.length > 0 ? 'warning' : 'neutral',
    },
    {
      label: 'Overdue tasks',
      value: overdueTasks.length,
      sub: `${tasks.length} open total`,
      href: '/dashboard/tasks',
      icon: ListTodo,
      loading: tasksQuery.isLoading,
      highlight: overdueTasks.length > 0,
      tone: overdueTasks.length > 0 ? 'danger' : 'neutral',
    },
    {
      label: 'Queue awaiting triage',
      value: queueItems.length,
      sub: 'Incoming items',
      href: '/dashboard/work-queue',
      icon: ClipboardList,
      loading: workQueueQuery.isLoading,
      highlight: false,
    },
  ];

  const todayFormatted = useMemo(
    () =>
      new Intl.DateTimeFormat('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone,
      }).format(new Date()),
    [timeZone],
  );

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brass">
            {activeFirm?.name || 'Chambers'} · {todayFormatted}
          </p>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Command Center
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Daily overview of matters, court dates, overdue actions and incoming instructions.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/dashboard/work-queue">
              <Plus className="h-3.5 w-3.5" /> Capture work
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/dashboard/diary">
              <CalendarDays className="h-3.5 w-3.5" /> Add date
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link href="/dashboard/matters">
              <BriefcaseBusiness className="h-3.5 w-3.5" /> Matters
            </Link>
          </Button>
        </div>
      </header>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {kpis.map((kpi) => (
          <Link
            key={kpi.label}
            href={kpi.href}
            className="group flex flex-col justify-between rounded-xl border border-border bg-card p-5 shadow-xs transition-colors hover:border-brass/45"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">{kpi.label}</span>
              <kpi.icon
                className={
                  kpi.tone === 'danger'
                    ? 'h-4 w-4 text-destructive'
                    : kpi.tone === 'warning'
                      ? 'h-4 w-4 text-amber-600 dark:text-amber-400'
                      : 'h-4 w-4 text-muted-foreground group-hover:text-foreground'
                }
              />
            </div>
            <div className="mt-4">
              {kpi.loading ? (
                <Skeleton className="h-9 w-14" />
              ) : (
                <p
                  className={
                    kpi.tone === 'danger'
                      ? 'font-serif text-4xl font-semibold tabular-nums text-destructive'
                      : kpi.tone === 'warning'
                        ? 'font-serif text-4xl font-semibold tabular-nums text-amber-700 dark:text-amber-300'
                        : 'font-serif text-4xl font-semibold tabular-nums text-foreground'
                  }
                >
                  {kpi.value}
                </p>
              )}
              <p className="mt-1 truncate text-xs text-muted-foreground">{kpi.sub}</p>
            </div>
          </Link>
        ))}
      </section>

      {/* Primary Two-Column Operational Split */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Upcoming Court Diary */}
        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs xl:col-span-7">
          <div className="flex items-center justify-between border-b border-border px-6 py-4">
            <div>
              <h2 className="font-serif text-lg font-semibold text-foreground">
                Upcoming court diary
              </h2>
              <p className="text-xs text-muted-foreground">
                Hearings, deadlines and appointments in {timeZone}
              </p>
            </div>
            <Link
              href="/dashboard/diary"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brass"
            >
              Open diary <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {diaryQuery.isLoading ? (
            <div className="space-y-3 p-6">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-16 rounded-lg" />
              ))}
            </div>
          ) : diaryQuery.isError ? (
            <p className="px-6 py-10 text-sm text-muted-foreground">
              Court diary entries could not be loaded right now.
            </p>
          ) : upcomingDiary.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <CalendarDays className="mx-auto h-7 w-7 text-muted-foreground/70" />
              <p className="mt-3 text-sm font-medium text-foreground">No upcoming scheduled dates</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Add hearings, filing deadlines or appointments from the Court Diary.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {upcomingDiary.map((event) => (
                <Link
                  key={event.id}
                  href="/dashboard/diary"
                  className="flex flex-col gap-2 px-6 py-4 transition-colors hover:bg-muted/35 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {eventTypeLabels[event.event_type]}
                      </span>
                      {event.verification_status === 'verified' && (
                        <Badge variant="success">
                          <ShieldCheck className="h-3 w-3" /> Verified
                        </Badge>
                      )}
                      {event.verification_status === 'unverified' && (
                        <Badge variant="warning">
                          <AlertTriangle className="h-3 w-3" /> Unverified
                        </Badge>
                      )}
                      {event.verification_status === 'disputed' && (
                        <Badge variant="danger">
                          <AlertTriangle className="h-3 w-3" /> Disputed
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold text-foreground">
                      {event.title}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                      {formatEventTime(event)}
                      {event.matters ? ` · ${event.matters.reference}` : ''}
                    </p>
                  </div>
                  <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Action Needed: Overdue & Urgent Tasks */}
        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs xl:col-span-5">
          <div className="flex items-center justify-between border-b border-border px-6 py-4">
            <div>
              <h2 className="font-serif text-lg font-semibold text-foreground">
                Tasks needing attention
              </h2>
              <p className="text-xs text-muted-foreground">
                Overdue and open work assigned to you or your matters
              </p>
            </div>
            <Link
              href="/dashboard/tasks"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brass"
            >
              All tasks <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {tasksQuery.isLoading ? (
            <div className="space-y-3 p-6">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14 rounded-lg" />
              ))}
            </div>
          ) : tasksQuery.isError ? (
            <p className="px-6 py-10 text-sm text-muted-foreground">
              Task list could not be loaded right now.
            </p>
          ) : tasks.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <ListTodo className="mx-auto h-7 w-7 text-muted-foreground/70" />
              <p className="mt-3 text-sm font-medium text-foreground">No open tasks</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Convert incoming Work Queue items into tasks to track ownership.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {tasks.slice(0, 5).map((task) => {
                const overdue = isTaskOverdue(task.due_at, task.status);
                return (
                  <Link
                    key={task.id}
                    href="/dashboard/tasks"
                    className="block px-6 py-3.5 transition-colors hover:bg-muted/35"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium text-foreground">{task.title}</p>
                      <Badge variant={overdue ? 'danger' : priorityBadgeVariant(task.priority)}>
                        {overdue ? 'Overdue' : priorityLabels[task.priority]}
                      </Badge>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                      <Clock3 className="h-3 w-3 shrink-0" />
                      {task.due_at ? formatDateTime(task.due_at, timeZone) : 'Unscheduled'}
                      {task.matters ? ` · ${task.matters.reference}` : ''}
                    </p>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Recently updated matters */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="font-serif text-lg font-semibold text-foreground">
              Recently updated matters
            </h2>
            <p className="text-xs text-muted-foreground">
              Latest activity across matters visible to your account
            </p>
          </div>
          <Link
            href="/dashboard/matters"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brass"
          >
            Full register <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {mattersQuery.isLoading ? (
          <div className="space-y-3 p-6">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12 rounded-lg" />
            ))}
          </div>
        ) : mattersQuery.isError ? (
          <p className="px-6 py-10 text-sm text-muted-foreground">
            Matter register could not be loaded right now. Check your workspace selection and try again.
          </p>
        ) : matters.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Users className="mx-auto h-7 w-7 text-muted-foreground/70" />
            <p className="mt-3 text-sm font-medium text-foreground">No matters recorded yet</p>
            <Button asChild size="sm" className="mt-4">
              <Link href="/dashboard/matters">Open matter register</Link>
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {matters.slice(0, 6).map((matter) => (
              <Link
                key={matter.id}
                href={`/dashboard/matters/${matter.id}`}
                className="flex flex-col gap-2 px-6 py-4 transition-colors hover:bg-muted/35 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-brass tabular-nums">
                      {matter.reference}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {matter.matter_types?.name || 'Matter'}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-sm font-semibold text-foreground">
                    {matter.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {matter.matter_parties?.[0]?.party_name || 'No party linked'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={priorityBadgeVariant(matter.priority)}>
                    {priorityLabels[matter.priority]}
                  </Badge>
                  <Badge variant={statusBadgeVariant(matter.status)}>
                    {matterStatusLabels[matter.status]}
                  </Badge>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
