'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarArrowDown, CalendarSync, Copy, Link2, RefreshCw } from 'lucide-react';
import { CourtDiary } from '@/components/records/CourtDiary';
import { DiaryDialog, EventList } from '@/components/records/diary';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Failed, Loading } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { diaryApi } from '@/lib/api';
import { downloadIcs, type CalendarEventInput } from '@/lib/calendar';
import { dayKey, fromLocalInput } from '@/lib/format';
import { useWorkspace } from '@/lib/workspace';
import { cn } from '@/lib/utils';
import type { DiaryEventRecord } from '@/types/api';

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
      <div className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          Subscribe once and new hearings appear in your phone calendar.
        </p>
        {feed.isLoading ? <Loading /> : feed.isError ? <Failed error={feed.error} retry={() => void feed.refetch()} /> : (
          <>
            <Input readOnly value={httpsUrl} aria-label="Private calendar subscription URL" className="font-mono text-xs" />
            <div className="flex flex-wrap gap-2">
              {webcalUrl && (
                <Button asChild size="sm">
                  <a href={webcalUrl}>
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Subscribe on iPhone
                  </a>
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => void copyUrl()}>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy link for Google
              </Button>
              <Button size="sm" variant="ghost" disabled={rotating} onClick={() => void rotate()}>
                <RefreshCw className={cn('h-3.5 w-3.5', rotating && 'animate-spin')} aria-hidden="true" />
                Reset link
              </Button>
            </div>
          </>
        )}
      </div>
  );
}

function CalendarSheet({ onClose }: { onClose: () => void }) {
  const { timezone } = useWorkspace();
  const from = fromLocalInput(`${dayKey(new Date(), timezone)}T00:00`, timezone);
  const upcoming = useQuery({ queryKey: ['diary', 'export', from], queryFn: () => diaryApi.list({ from, status: 'scheduled', limit: 200 }) });
  const events = upcoming.data?.data ?? [];
  return (
    <Modal open onClose={onClose} title="Phone calendar">
      <CalendarSyncPanel />
      <Button variant="outline" className="mt-4 w-full" disabled={!events.length} onClick={() => downloadIcs(events.map(toCalEvent), 'coram-diary.ics')}>
        <CalendarArrowDown aria-hidden="true" />
        Download upcoming dates
      </Button>
    </Modal>
  );
}

export default function DiaryPage() {
  const { timezone } = useWorkspace();
  const [creating, setCreating] = useState<{ date?: string } | null>(null);
  const [syncing, setSyncing] = useState(false);
  return (
    <>
      <CourtDiary timezone={timezone} load={diaryApi.list}
        onAdd={date => setCreating({ date })}
        render={(rows, days) => <EventList events={rows} days={days} />}
        sync={<Button variant="ghost" aria-label="Phone calendar" onClick={() => setSyncing(true)}>
          <CalendarSync /><span className="hidden sm:inline">Phone calendar</span>
        </Button>} />
      {syncing && <CalendarSheet onClose={() => setSyncing(false)} />}
      {creating && <DiaryDialog initialDay={creating.date} onClose={() => setCreating(null)} />}
    </>
  );
}
