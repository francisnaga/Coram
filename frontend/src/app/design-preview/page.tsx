'use client';

import { Suspense, useState } from 'react';
import { notFound, useSearchParams } from 'next/navigation';
import { CalendarDays, Plus } from 'lucide-react';
import { TodaySummary } from '@/components/TodaySummary';
import { SettingsSample } from './SettingsSample';
import { DiarySample } from './DiarySample';
import { WorkSample } from './WorkSample';
import { MatterSample, samples } from './MatterSample';
import { ClientDirectory } from '@/components/records/clients';
import type { ClientInput, ClientRecord } from '@/types/api';
import { ClerkWelcome } from '@/components/capture/ClerkWelcome';
import { Mark } from '@/components/Brand';
import { WorkspaceFrame, navigation } from '@/components/AppShell';
import { Badge, Panel, Select } from '@/components/ui/kit';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Modal } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';

const entries = [
  { time: '09:00', title: 'Okoro v. Vale', detail: 'Hearing · Court 3, Ikeja', verified: false },
  { time: '11:30', title: 'Cedar Holdings', detail: 'Client meeting · Chambers', verified: true },
  { time: '14:00', title: 'Adebayo Estate', detail: 'Conference · Chambers', verified: true },
];

function useSampleClients() {
  const [source] = useState(() => {
    const records: ClientRecord[] = ['Ada Okoro', 'Cedar Holdings', 'Emeka Adebayo', 'Harbour Estates', 'Tola Adeyemi'].map((name, index) => ({
      name, id: String(index), firm_id: 'sample', created_at: '2026-12-10T12:00:00Z',
      contact_info: index === 2 ? null : name.toLowerCase().replace(' ', '.') + '@example.com',
      archived_at: index === 4 ? '2026-12-20T12:00:00Z' : null,
    }));
    return {
      async list(filters: Record<string, string | number | undefined>) {
        const term = String(filters.search ?? '').toLowerCase();
        const rows = records.filter(row => Boolean(row.archived_at) === (filters.archived === 'true')
          && row.name.toLowerCase().includes(term)).sort((a, b) => a.name.localeCompare(b.name));
        const offset = Number(filters.offset);
        const limit = Number(filters.limit);
        return { data: rows.slice(offset, offset + limit), page: { offset, limit, total: rows.length } };
      },
      async create(data: ClientInput) {
        records.push({ id: crypto.randomUUID(), firm_id: 'sample', name: data.name, contact_info: data.contact_info || null,
          created_at: new Date().toISOString(), archived_at: null });
      },
      async update(id: string, data: Partial<ClientInput> & { archived?: boolean }) {
        const row = records.find(record => record.id === id);
        if (!row) throw new Error('Sample client unavailable.');
        if (data.name !== undefined) row.name = data.name;
        if (data.contact_info !== undefined) row.contact_info = data.contact_info;
        if (data.archived !== undefined) row.archived_at = data.archived ? new Date().toISOString() : null;
      },
    };
  });
  return source;
}

function ClerkSample() {
  const [prompt, setPrompt] = useState('');
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between border-b pb-4">
        <h1 className="text-2xl font-semibold tracking-tight">Clerk</h1>
        <Badge>Sample replies</Badge>
      </div>
      {prompt ? (
        <div className="space-y-5" aria-live="polite">
          <p className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-sm border border-primary/10 bg-primary/10 px-4 py-3">{prompt}</p>
          <p className="flex items-center gap-2 text-sm font-semibold"><Mark className="size-5 text-primary" />Clerk</p>
          <p>{prompt.includes('overdue') ? 'One task is overdue. Review the witness statement for Okoro v. Vale.' :
            prompt.includes('court') ? 'Okoro v. Vale is listed for 09:00 at Court 3, Ikeja. The hearing is unverified. Check the source before relying on it.' :
            'Your first hearing is Okoro v. Vale at 09:00. Confirm the date before leaving for court. Your meeting with Cedar Holdings follows at 11:30.'}</p>
          <Button variant="outline" onClick={() => setPrompt('')}>Try another prompt</Button>
        </div>
      ) : <ClerkWelcome mail={false} onAsk={setPrompt} />}
    </div>
  );
}

export default function DesignPreview() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <Suspense><Preview /></Suspense>;
}

function Preview() {
  const sampleClients = useSampleClients();
  const pathname = useSearchParams().get('page') || '/dashboard';
  const title = navigation.find(item => item.href === pathname)?.name;
  const [open, setOpen] = useState(false);
  const [converted, setConverted] = useState<Record<string, number>>({});
  const [completed, setCompleted] = useState<number[]>([]);
  const [tasks, setTasks] = useState(['Review witness statement', 'Prepare conference notes']);
  const toast = useToast();
  const today = pathname === '/dashboard';
  const showTasks = today;
  const showDiary = today;

  return (
    <WorkspaceFrame
      role="Design preview"
      firmControl={<p className="truncate text-sm font-semibold">Ade &amp; Co. Chambers</p>}
      preview={{
        pathname,
        linkTo: href => '/design-preview?page=' + encodeURIComponent(href),
        matters: samples.map(file => ({ value: file.id, label: file.title })),
      }}
    >
      {pathname === '/dashboard/settings' ? <SettingsSample /> : pathname === '/dashboard/diary' ? <DiarySample /> : pathname === '/dashboard/tasks' || pathname === '/dashboard/work-queue' ? (
        <WorkSample key={pathname} queue={pathname === '/dashboard/work-queue'} completed={completed} tasks={tasks} converted={converted}
          add={() => setOpen(true)}
          mark={(index, done) => setCompleted(previous => done ? [...previous, index] : previous.filter(id => id !== index))}
          convert={(id, title) => {
            setConverted(previous => ({ ...previous, [id]: tasks.length }));
            setTasks(previous => [...previous, title]);
          }} />
      ) : pathname.startsWith('/dashboard/matters') ? <MatterSample pathname={pathname} /> :
        pathname === '/dashboard/clients' ? <ClientDirectory api={sampleClients} cacheKey="sample" timezone="Africa/Lagos" canManage sample /> : pathname === '/dashboard/capture' ? <ClerkSample /> : <>
        {today ? <TodaySummary date="Monday, 11 January 2027 · Sample workspace" onCreate={() => setOpen(true)}
          counts={{ schedule: entries.length, overdue: completed.includes(0) ? 0 : 1, review: entries.filter(entry => !entry.verified).length, queue: 2 - Object.keys(converted).length }} /> :
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{title ?? 'Preview'}</h1>
            <p className="mt-1 text-sm text-muted-foreground">Sample workspace · Changes reset on refresh</p>
          </div>
          {showTasks && <Button onClick={() => setOpen(true)}><Plus />Add task</Button>}
        </div>}
        <div className={today ? "grid items-start gap-6 md:grid-cols-[3fr_2fr]" : ""}>
          {!showDiary && !showTasks && (
            <Panel title="Navigation preview">
              <p className="p-4 text-sm text-muted-foreground">This section is outside the shell preview. Explore Today, Matters, Diary or Tasks for sample records.</p>
            </Panel>
          )}
          {showDiary && <div id="schedule" className="min-w-0 scroll-mt-20"><Panel title="Court diary" action={<CalendarDays className="size-4 text-muted-foreground" />}>
            <ul className="divide-y">
              {entries.map(entry => (
                <li key={entry.time} className="flex flex-wrap items-baseline gap-x-4 gap-y-2 p-4">
                  <time className="text-sm font-semibold">{entry.time}</time>
                  <div className="flex-1 basis-40">
                    <p className="font-semibold">{entry.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{entry.detail}</p>
                  </div>
                  <Badge tone={entry.verified ? 'success' : 'warning'}>{entry.verified ? 'Verified' : 'Unverified'}</Badge>
                </li>
              ))}
            </ul>
          </Panel></div>}
          {showTasks && <div id="overdue" className="min-w-0 scroll-mt-20"><Panel title="My tasks" action={<Badge>{tasks.length}</Badge>}>
            {tasks.map((task, index) => (
              <label key={index} className="flex cursor-pointer items-center gap-3 border-b p-4 text-sm last:border-0 hover:bg-muted/60">
                <input className="peer size-4 shrink-0" type="checkbox" checked={completed.includes(index)}
                  onChange={event => setCompleted(event.target.checked ? [...completed, index] : completed.filter(id => id !== index))} />
                <span className="min-w-0 wrap-anywhere peer-checked:text-muted-foreground peer-checked:line-through">{task}</span>
                {index === 0 && !completed.includes(index) && <Badge tone="danger">Overdue</Badge>}
              </label>
            ))}
          </Panel></div>}
          {today && <>
            <div id="review" className="scroll-mt-20"><Panel title="Unverified dates">
              <p className="p-4 text-sm">Okoro v. Vale · 11 Jan, 09:00</p>
            </Panel></div>
            <div id="queue" className="scroll-mt-20"><Panel title="Work queue">
              {converted['1'] === undefined && <p className="p-4 text-sm">Review new client enquiry</p>}
              {converted['2'] === undefined && <p className="p-4 text-sm">Confirm hearing notice</p>}
              {Object.keys(converted).length === 2 && <p className="p-4 text-sm">Nothing waiting</p>}
            </Panel></div>
          </>}
        </div>
        {today && <Panel title="Next 7 days"><p className="p-4 text-sm">14 Jan · Cedar Holdings · Contract review</p></Panel>}
      </>}
      <Modal open={open} onClose={() => setOpen(false)} title="Add task" description="This task stays in the preview.">
        <form className="space-y-4 text-sm" onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const title = String(data.get('title')).trim();
          const notes = String(data.get('notes')).trim();
          setTasks(current => [...current, [title, data.get('matter'), notes].filter(Boolean).join(' · ')]);
          setOpen(false);
          toast('Task added to preview');
        }}>
          <label className="grid gap-1.5">Task<Input required pattern=".*\S.*" name="title" placeholder="Review case file" /></label>
          <label className="grid gap-1.5">Matter<Select name="matter">
            {entries.map(entry => <option key={entry.title}>{entry.title}</option>)}
          </Select></label>
          <label className="grid gap-1.5">Notes (optional)<Textarea name="notes" /></label>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Add task</Button>
          </div>
        </form>
      </Modal>
    </WorkspaceFrame>
  );
}
