'use client';

import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, List, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Empty, Failed, Loading, LoadMore, Panel, Select, toOptions } from '@/components/ui/kit';
import { dayKey, fromLocalInput } from '@/lib/format';
import { useList } from '@/lib/workspace';
import { cn } from '@/lib/utils';
import type { diaryApi } from '@/lib/api';
import type { DiaryEventRecord } from '@/types/api';
import { eventTypeLabels } from './diary';

type Props = {
  timezone: string;
  load: typeof diaryApi.list;
  render: (rows: DiaryEventRecord[], days: boolean) => React.ReactNode;
  sample?: boolean;
  onAdd?: (date?: string) => void;
  sync?: React.ReactNode;
};

const monthStart = (month: string, step: number) => {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + step);
  return date.toISOString().slice(0, 10);
};
const before = (date: string) => new Date(Date.parse(date) - 1).toISOString();
const dateLabel = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));

async function loadMonth(load: Props['load'], month: string, timezone: string) {
  const from = fromLocalInput(month + '-01T00:00', timezone);
  const to = before(fromLocalInput(monthStart(month, 1) + 'T00:00', timezone));
  const events: DiaryEventRecord[] = [];
  for (;;) {
    const result = await load({ from, to, offset: events.length, limit: 200 });
    events.push(...result.data);
    if (events.length >= result.page.total) return events;
    if (!result.data.length) throw new Error('The diary changed while loading. Try again.');
  }
}

function Month({ timezone, load, selected, select, today, sample, render }: Props & {
  selected: string; select: (value: string) => void; today: string;
}) {
  const schedule = useRef<HTMLDivElement>(null);
  const showDay = (key: string) => {
    select(key);
    if (window.matchMedia('(max-width: 767px)').matches) {
      requestAnimationFrame(() => schedule.current?.scrollIntoView({
        block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      }));
    }
  };
  const month = selected.slice(0, 7);
  const first = month + '-01';
  const days = (Date.parse(monthStart(month, 1)) - Date.parse(first)) / 86400000;
  const lead = (new Date(first).getUTCDay() + 6) % 7;
  const query = useQuery({
    queryKey: [sample ? 'sample-diary' : 'diary', 'month-events', month, timezone],
    queryFn: () => loadMonth(load, month, timezone),
  });
  const byDay = new Map<string, DiaryEventRecord[]>();
  for (const event of query.data ?? []) {
    const key = dayKey(event.starts_at, timezone);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key)!.push(event);
  }
  const rows = byDay.get(selected) ?? [];
  const scheduled = query.data?.filter(row => row.status === 'scheduled') ?? [];
  const pending = scheduled.filter(row => row.verification_status === 'unverified' || row.verification_status === 'disputed');
  return (
    <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <Panel>
        <div className="flex items-center justify-between gap-1 border-b px-2 py-3 sm:px-4">
          <h2 aria-live="polite" className="text-base font-semibold tracking-tight sm:text-xl">{dateLabel(first, { month: 'long', year: 'numeric' })}</h2>
          <div className="flex items-center">
            <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => select(monthStart(month, -1))}><ChevronLeft /></Button>
            <Button size="sm" variant="outline" onClick={() => select(today)}>Today</Button>
            <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => select(monthStart(month, 1))}><ChevronRight /></Button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1 p-2 text-center text-sm sm:p-4">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(name => <span key={name} className="py-2 text-xs font-medium text-muted-foreground">{name}</span>)}
          {Array.from({ length: lead }, (_, i) => <span key={i} />)}
          {Array.from({ length: days }, (_, i) => {
            const key = month + '-' + String(i + 1).padStart(2, '0');
            const entries = byDay.get(key) ?? [];
            const review = entries.some(e => e.status === 'scheduled' && ['unverified', 'disputed'].includes(e.verification_status));
            const active = selected === key;
            return (
              <button key={key} type="button" aria-pressed={active} aria-current={key === today ? 'date' : undefined} onClick={() => showDay(key)}
                aria-label={[dateLabel(key, { dateStyle: 'full' }), query.isSuccess && entries.length + ' events', review && 'Needs review'].filter(Boolean).join(', ')}
                className={cn('flex h-12 flex-col items-center justify-center gap-1 rounded-md transition-colors sm:h-14',
                  active ? 'bg-primary font-semibold text-primary-foreground shadow-sm' : 'hover:bg-muted',
                  !active && key === today && 'font-bold ring-1 ring-primary ring-inset')}>
                {i + 1}
                <span aria-hidden="true" className="flex h-1.5 items-center gap-0.5">
                  {entries.slice(0, 3).map((event, n) => <span key={event.id} className={cn('size-1.5', review && n === 0 ? 'rotate-45' : 'rounded-full', active ? 'bg-current' : review && n === 0 ? 'bg-warning' : 'bg-muted-foreground')} />)}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-muted-foreground" />Event</span>
          <span className="flex items-center gap-2"><span className="size-2 rotate-45 bg-warning" />Needs review</span>
        </div>
      </Panel>
      <div className="min-w-0 space-y-4">
        {query.isSuccess && <div className="grid grid-cols-2 divide-x rounded-lg border bg-card py-4 shadow-xs">
          <div className="px-4"><p className="text-2xl font-semibold">{scheduled.length}</p><p className="text-xs text-muted-foreground">Scheduled this month</p></div>
          <button disabled={!pending.length} onClick={() => showDay(dayKey(pending[0].starts_at, timezone))}
            className="px-4 text-left enabled:hover:underline" title="Go to the first date needing review">
            <span className="block text-2xl font-semibold text-warning">{pending.length}</span>
            <span className="block text-xs text-muted-foreground">Needs review</span>
          </button>
        </div>}
        <div ref={schedule} className="scroll-mt-20" aria-live="polite">
          <Panel title={dateLabel(selected, { weekday: 'long', day: 'numeric', month: 'short' })}>
          {query.isError ? <Failed error={query.error} retry={() => void query.refetch()} /> : query.isLoading ? <Loading /> :
            rows.length ? render(rows, false) : <Empty title="No events on this date" />}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Agenda({ today, timezone, sample, load, render }: Props & { today: string }) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [verification, setVerification] = useState('');
  const [when, setWhen] = useState('upcoming');
  const [filtering, setFiltering] = useState(false);
  const term = useDeferredValue(search.trim());
  const start = fromLocalInput(today + 'T00:00', timezone);
  const list = useList([sample ? 'sample-diary' : 'diary', 'agenda'], load, {
    search: term || undefined, eventType: type || undefined, verificationStatus: verification || undefined,
    from: when === 'upcoming' ? start : undefined, to: when === 'past' ? before(start) : undefined,
  });
  const count = [type, verification, when !== 'upcoming'].filter(Boolean).length;
  return (
    <Panel>
      <div className="space-y-3 border-b p-4">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search diary" aria-label="Search diary" className="pl-9" />
          </div>
          <Button variant="outline" aria-expanded={filtering} onClick={() => setFiltering(!filtering)}><SlidersHorizontal />Filters{count ? ' (' + count + ')' : ''}</Button>
        </div>
        {filtering && <div className="grid gap-2 sm:grid-cols-3">
          <Select aria-label="Period" value={when} onChange={e => setWhen(e.target.value)}>
            <option value="upcoming">Today onwards</option><option value="past">Before today</option><option value="">All dates</option>
          </Select>
          <Select aria-label="Type" value={type} onChange={e => setType(e.target.value)}>
            <option value="">All types</option>
            {toOptions(eventTypeLabels).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </Select>
          <Select aria-label="Verification" value={verification} onChange={e => setVerification(e.target.value)}>
            <option value="">Any verification</option><option value="unverified">Unverified</option><option value="verified">Verified</option><option value="disputed">Disputed</option>
          </Select>
        </div>}
        {Boolean(count || search) && <Button size="sm" variant="ghost" onClick={() => { setSearch(''); setWhen('upcoming'); setType(''); setVerification(''); }}>Reset filters</Button>}
      </div>
      {list.isError ? <Failed error={list.error} retry={() => void list.refetch()} /> : list.isLoading || list.isPlaceholderData || search.trim() !== term ? <Loading /> :
        !list.rows.length ? <Empty title="No matching events">Try another date range or filter.</Empty> : <>{render(list.rows, true)}<LoadMore {...list.more} /></>}
    </Panel>
  );
}

export function CourtDiary(props: Props) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const today = dayKey(now, props.timezone);
  const [selected, select] = useState(today);
  const [month, setMonth] = useState(true);
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Court diary</h1>
          <p className="mt-1 text-sm text-muted-foreground">{props.sample ? 'Sample events · ' : 'Firm time · '}{props.timezone}</p>
        </div>
        {props.onAdd && <Button onClick={() => props.onAdd?.(month ? selected : undefined)}><Plus />Add event</Button>}
      </header>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-lg bg-muted p-1" role="group" aria-label="Diary view">
          <Button size="sm" variant="ghost" aria-pressed={month} className="aria-pressed:bg-card aria-pressed:shadow-sm" onClick={() => setMonth(true)}><CalendarDays />Month</Button>
          <Button size="sm" variant="ghost" aria-pressed={!month} className="aria-pressed:bg-card aria-pressed:shadow-sm" onClick={() => setMonth(false)}><List />Agenda</Button>
        </div>
        {props.sync}
      </div>
      {month ? <Month {...props} today={today} selected={selected} select={select} /> : <Agenda {...props} today={today} />}
    </>
  );
}
