'use client';

import { useState } from 'react';
import { api, diaryApi, tasksApi } from '@/lib/api';
import { fromLocalInput, toLocalInput } from '@/lib/format';
import { useMatterOptions, useMembers, useRefresh, useWorkspace } from '@/lib/workspace';
import { Button } from '@/components/ui/button';

type Item = { id: string; kind: string; title: string; date?: string; time?: string; assignee?: string; matter?: string; source: string; memberId: string; matterId: string; error?: string };
type Speech = { lang: string; continuous: boolean; start(): void; stop(): void; onresult: (e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void; onend: () => void };

const field = 'w-full rounded-md border border-border bg-card px-3 py-2 text-base';
const kinds = ['task', 'hearing', 'filing_deadline', 'appointment', 'meeting', 'follow_up'];

async function shrink(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width * scale; canvas.height = bitmap.height * scale;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { mediaType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.85).split(',')[1] };
}

export default function CapturePage() {
  const { timezone } = useWorkspace();
  const { active } = useMembers();
  const matters = useMatterOptions().data ?? [];
  const refresh = useRefresh();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [recorder, setRecorder] = useState<Speech | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const dictate = () => {
    if (recorder) return recorder.stop();
    const w = window as unknown as { SpeechRecognition?: new () => Speech; webkitSpeechRecognition?: new () => Speech };
    const Api = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Api) return setMessage('This browser cannot record speech. Use your keyboard’s microphone instead.');
    const next = new Api();
    next.lang = 'en-NG'; next.continuous = true;
    next.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) setText((t) => `${t} ${e.results[i][0].transcript}`.trim());
    };
    next.onend = () => setRecorder(null);
    next.start(); setRecorder(next);
  };

  // Only fill a person or matter when exactly one record matches.
  const only = <T,>(list: T[], label: (x: T) => string, said?: string) => {
    const found = said ? list.filter((x) => label(x).toLowerCase().includes(said.toLowerCase())) : [];
    return found.length === 1 ? found[0] : undefined;
  };

  const read = async () => {
    setBusy(true); setMessage('');
    try {
      const { data } = await api.post<{ data: Item[] }>('/capture', { text, image: photo ? await shrink(photo) : undefined, today: `${toLocalInput(new Date(), timezone)} (${new Date().toLocaleDateString('en-GB', { weekday: 'long', timeZone: timezone })})` });
      setItems(data.data.map((x) => ({ ...x, id: crypto.randomUUID(),
        memberId: only(active, (m) => m.display_name || m.email, x.assignee)?.membership_id ?? '',
        matterId: only(matters, (m) => m.label, x.matter)?.value ?? '' })));
      if (!data.data.length) setMessage('No tasks or dates found.');
    } catch { setMessage('Could not read that. Check your connection and that AI capture is set up.'); }
    setBusy(false);
  };

  const edit = (id: string, patch: Partial<Item>) => setItems((all) => all.map((x) => (x.id === id ? { ...x, ...patch, error: undefined } : x)));

  const confirm = async (x: Item) => {
    const when = x.date ? fromLocalInput(x.time ? `${x.date}T${x.time}` : x.date, timezone) : undefined;
    const shared = { title: x.title, matterId: x.matterId || undefined, assignedToMembershipId: x.memberId || undefined };
    if (x.kind !== 'task' && !when) return edit(x.id, {}), setMessage('Add a date to each diary entry.');
    setBusy(true); setMessage('');
    try {
      if (x.kind === 'task') await tasksApi.create({ ...shared, priority: 'normal', dueAt: when, description: x.source });
      else await diaryApi.create({ ...shared, eventType: x.kind as Parameters<typeof diaryApi.create>[0]['eventType'], startsAt: when!, allDay: !x.time, sourceType: 'other', sourceNote: x.source });
      setItems((all) => all.filter((y) => y.id !== x.id)); setMessage('Saved.'); refresh();
    } catch { setItems((all) => all.map((y) => (y.id === x.id ? { ...y, error: 'Not saved. Check the title, and pick a matter for hearings and deadlines.' } : y))); }
    setBusy(false);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="font-serif text-3xl">Capture</h1>
      <p className="text-sm text-muted-foreground">Speak, type or photograph a diary page. Nothing is saved until you confirm it.</p>
      <textarea className={field} rows={5} value={text} onChange={(e) => setText(e.target.value)} aria-label="Note" placeholder="Ask Ada to file the reply in Okafor by Friday" />
      <input type="file" accept="image/*" aria-label="Photo of a diary page" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
      <div className="flex gap-2">
        <Button variant="outline" onClick={dictate}>{recorder ? 'Stop recording' : 'Record'}</Button>
        <Button onClick={read} disabled={busy || (!text.trim() && !photo)}>{busy ? 'Working…' : 'Read it'}</Button>
      </div>
      <p role="status" className="text-sm">{message}</p>
      {items.map((x) => (
        <section key={x.id} className="space-y-2 border-t border-border pt-4">
          <p className="text-sm text-muted-foreground">From: “{x.source}”{x.assignee ? `. Person: ${x.assignee}` : ''}{x.matter ? `. Matter: ${x.matter}` : ''}</p>
          <input className={field} aria-label="Title" value={x.title} onChange={(e) => edit(x.id, { title: e.target.value })} />
          <select className={field} aria-label="Type" value={x.kind} onChange={(e) => edit(x.id, { kind: e.target.value })}>{kinds.map((k) => <option key={k} value={k}>{k.replace('_', ' ')}</option>)}</select>
          <div className="flex gap-2">
            <input className={field} type="date" aria-label="Date" value={x.date ?? ''} onChange={(e) => edit(x.id, { date: e.target.value })} />
            <input className={field} type="time" aria-label="Time" value={x.time ?? ''} onChange={(e) => edit(x.id, { time: e.target.value })} />
          </div>
          <select className={field} aria-label="Assigned to" value={x.memberId} onChange={(e) => edit(x.id, { memberId: e.target.value })}><option value="">Not chosen (check)</option>{active.map((m) => <option key={m.membership_id} value={m.membership_id}>{m.display_name || m.email}</option>)}</select>
          <select className={field} aria-label="Matter" value={x.matterId} onChange={(e) => edit(x.id, { matterId: e.target.value })}><option value="">No matter</option>{matters.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select>
          {x.error && <p className="text-sm text-red-600">{x.error}</p>}
          <div className="flex gap-2">
            <Button onClick={() => confirm(x)} disabled={busy}>Confirm and save</Button>
            <Button variant="outline" onClick={() => setItems((all) => all.filter((y) => y.id !== x.id))}>Discard</Button>
          </div>
        </section>
      ))}
    </div>
  );
}
