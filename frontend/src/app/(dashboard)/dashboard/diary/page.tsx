'use client';

import { useDeferredValue, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarArrowDown, ChevronLeft, ChevronRight, Copy, Link2, Plus, RefreshCw } from 'lucide-react';
import { DiaryDialog, EventList, eventTypeLabels } from '@/components/records/diary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Empty, Failed, Loading, LoadMore, PageHeader, Panel, Select, toOptions } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { diaryApi } from '@/lib/api';
import { downloadIcs, type CalendarEventInput } from '@/lib/calendar';
import { dayKey, formatDate, fromLocalInput } from '@/lib/format';
import { useList, useWorkspace } from '@/lib/workspace';
import { cn } from '@/lib/utils';
import type { DiaryEventRecord } from '@/types/api';

const pad = (value: number) => String(value).padStart(2, '0');
const toCalEvent = (event: DiaryEventRecord): CalendarEventInput => ({
  id: event.id,
  title: event.title,
  startsAt: event.starts_at,
  endsAt: event.ends_at,
  allDay: event.all_day,
  location: event.location,
  description: event.description || event.source_note,
  matterReference: event.matters?.reference,
});

function CalendarSyncPanel() {
  const toast = useToast();
  const [rotating, setRotating] = useState(false);
  const feed = useQuery({ queryKey: ['diary', 'calendar-feed'], queryFn: diaryApi.calendarFeed });
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const token = feed.data?.token;
  const httpsUrl = token ? `${origin}/api/diary/feed.ics?token=${token}` : '';
  const webcalUrl = httpsUrl ? httpsUrl.replace(/^https?:/, 'webcal:') : '';

  const copyUrl = async () => {
    if (!httpsUrl) return;
    try {
      await navigator.clipboard.writeText(httpsUrl);
      toast('Calendar feed URL copied.');
    } catch {
      toast('Select and copy the URL below.');
    }
  };

  const rotate = async () => {
    setRotating(true);
    try {
      await diaryApi.rotateCalendarFeed();
      await feed.refetch();
      toast('New private link generated. Old links stopped working.');
    } finally {
      setRotating(false);
    }
  };

  return (
    <Panel title="Auto-sync to phone calendar">
      <div className="space-y-3 p-4 text-sm">
        <p className="text-xs text-muted-foreground">
          Subscribe once in Apple Calendar, Google Calendar, or Outlook. New hearings and diary events sync automatically.
        </p>
        {feed.isLoading ? <Loading /> : feed.isError ? <Failed error={feed.error} retry={() => void feed.refetch()} /> : (
          <>
            <Input readOnly value={httpsUrl} aria-label="Private calendar subscription URL" className="font-mono text-xs" />
            <div className="flex flex-wrap gap-2">
              {webcalUrl && (
                <Button asChild size="sm">
                  <a href={webcalUrl}>
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Subscribe (Apple)
                  </a>
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => void copyUrl()}>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy URL (Google)
              </Button>
              <Button size="sm" variant="ghost" disabled={rotating} onClick={() => void rotate()}>
                <RefreshCw className={cn('h-3.5 w-3.5', rotating && 'animate-spin')} aria-hidden="true" />
                Reset link
              </Button>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}

function Month() {
  const { timezone } = useWorkspace();
  const today = dayKey(new Date(), timezone);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1;
  const days = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(year, index, 1)).getUTCDay() + 6) % 7; // Monday first

  const query = useQuery({
    queryKey: ['diary', 'month', month, timezone],
    queryFn: () => diaryApi.list({ from: fromLocalInput(`${month}-01T00:00`, timezone), to: fromLocalInput(`${month}-${pad(days)}T23:59`, timezone), limit: 200 }),
  });
  const byDay = new Map<string, DiaryEventRecord[]>();
  for (const event of query.data?.data ?? []) {
    const key = dayKey(event.starts_at, timezone);
    byDay.set(key, [...(byDay.get(key) ?? []), event]);
  }
  const move = (step: number) => {
    const next = new Date(Date.UTC(year, index + step, 1)).toISOString().slice(0, 7);
    setMonth(next);
    setSelected(`${next}-01`);
  };
  const title = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, index, 1)));
  const monthEvents = (query.data?.data ?? []).filter((e) => e.status === 'scheduled');

  return (
    <>
      <Panel>
        <div className="flex items-center justify-between border-b border-border px-2 py-2">
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft /></Button>
          <div className="flex items-center gap-2">
            <h2 className="font-serif text-lg">{title}</h2>
            {monthEvents.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => downloadIcs(monthEvents.map(toCalEvent), `coram-${month}.ics`)}
                aria-label="Export month to calendar"
              >
                <CalendarArrowDown className="h-4 w-4" />
                <span className="hidden sm:inline">Export .ics</span>
              </Button>
            )}
          </div>
          <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => move(1)}><ChevronRight /></Button>
        </div>
        <div className="grid grid-cols-7 gap-px p-2 text-center text-sm">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((name) => <span key={name} className="py-1 text-xs text-muted-foreground">{name}</span>)}
          {Array.from({ length: lead }, (_, item) => <span key={`lead-${item}`} />)}
          {Array.from({ length: days }, (_, item) => {
            const key = `${month}-${pad(item + 1)}`;
            const count = byDay.get(key)?.length ?? 0;
            return (
              <button key={key} type="button" onClick={() => setSelected(key)} aria-pressed={selected === key}
                aria-label={`${formatDate(`${key}T12:00:00Z`, 'UTC')}, ${count} events`}
                className={cn('flex h-12 flex-col items-center justify-center rounded-md hover:bg-muted', selected === key && 'bg-muted ring-1 ring-ring', key === today && 'font-bold text-brass')}>
                {item + 1}
                <span className="h-4 text-[10px] leading-4 text-muted-foreground">{count ? `${count} •` : ''}</span>
              </button>
            );
          })}
        </div>
      </Panel>
      <Panel title={formatDate(`${selected}T12:00:00Z`, 'UTC')}>
        {query.isLoading ? <Loading /> : query.isError ? <Failed error={query.error} retry={() => void query.refetch()} />
          : byDay.get(selected) ? <EventList events={byDay.get(selected)!} /> : <Empty title="Nothing on this day" />}
      </Panel>
    </>
  );
}

function Agenda() {
  const { timezone } = useWorkspace();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [verification, setVerification] = useState('');
  const [when, setWhen] = useState('upcoming');
  const term = useDeferredValue(search.trim());
  const startOfToday = fromLocalInput(`${dayKey(new Date(), timezone)}T00:00`, timezone);
  const list = useList(['diary', 'agenda'], diaryApi.list, {
    search: term || undefined, eventType: type || undefined, verificationStatus: verification || undefined,
    from: when === 'upcoming' ? startOfToday : undefined,
    to: when === 'past' ? startOfToday : undefined,
  });
  const exportable = list.rows.filter((e) => e.status === 'scheduled');

  return (
    <>
      <div className="grid grid-cols-2 gap-2 [&>input]:col-span-2 sm:grid-cols-4 sm:[&>input]:col-span-1">
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search diary" aria-label="Search diary" className="h-10" />
        <Select aria-label="Period" value={when} onChange={(event) => setWhen(event.target.value)}>
          <option value="upcoming">Today onwards</option><option value="past">Before today</option><option value="">All dates</option>
        </Select>
        <Select aria-label="Type" value={type} onChange={(event) => setType(event.target.value)}>
          <option value="">All types</option>
          {toOptions(eventTypeLabels).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </Select>
        <Select aria-label="Verification" value={verification} onChange={(event) => setVerification(event.target.value)}>
          <option value="">Any verification</option><option value="unverified">Unverified</option><option value="verified">Verified</option><option value="disputed">Disputed</option>
        </Select>
      </div>
      {exportable.length > 0 && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => downloadIcs(exportable.map(toCalEvent), 'coram-diary.ics')}>
            <CalendarArrowDown className="h-4 w-4" />
            Export {exportable.length} to Calendar (.ics)
          </Button>
        </div>
      )}
      <Panel>
        {list.isLoading ? <Loading /> : list.isError ? <Failed error={list.error} retry={() => void list.refetch()} />
          : list.rows.length === 0 ? <Empty title="No diary events">Change the filters, or add an event.</Empty>
          : <><EventList events={list.rows} /><LoadMore {...list.more} /></>}
      </Panel>
    </>
  );
}

export default function DiaryPage() {
  const [view, setView] = useState<'agenda' | 'month'>('agenda');
  const [creating, setCreating] = useState(false);
  const [showSync, setShowSync] = useState(false);
  return (
    <>
      <PageHeader title="Diary" description="Hearings, deadlines and appointments." action={<Button onClick={() => setCreating(true)}><Plus /> Add event</Button>} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {(['agenda', 'month'] as const).map((item) => (
            <Button key={item} size="sm" variant={view === item ? 'default' : 'outline'} aria-pressed={view === item} onClick={() => setView(item)}>
              {item === 'agenda' ? 'Agenda' : 'Month'}
            </Button>
          ))}
        </div>
        <Button size="sm" variant={showSync ? 'default' : 'outline'} aria-pressed={showSync} onClick={() => setShowSync((v) => !v)}>
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
          Sync calendar
        </Button>
      </div>
      {showSync && <CalendarSyncPanel />}
      {view === 'agenda' ? <Agenda /> : <Month />}
      {creating && <DiaryDialog onClose={() => setCreating(false)} />}
    </>
  );
}
