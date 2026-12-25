'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isAxiosError } from 'axios';
import { Camera, Check, ImageUp, Keyboard, Loader2, Mic, Square, Undo2 } from 'lucide-react';
import { useRecorder } from '@/components/capture/useRecorder';
import { eventTypeLabels, isLegalDate } from '@/components/records/diary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge, Select, toOptions } from '@/components/ui/kit';
import { Textarea } from '@/components/ui/textarea';
import { api, diaryApi, tasksApi } from '@/lib/api';
import { getErrorMessage } from '@/lib/errors';
import { formatDate, fromLocalInput, priorityLabels, priorityTone, toLocalInput } from '@/lib/format';
import { useMatterOptions, useMembers, useRefresh, useWorkspace } from '@/lib/workspace';
import type { DiaryEventType, MatterPriority } from '@/types/api';

type Kind = DiaryEventType | 'task';
type Item = {
  id: string; kind: Kind; title: string; date?: string; time?: string; source: string; priority: MatterPriority;
  memberId: string; matterId: string; reason?: string; unsure?: string;
  savedId?: string; error?: string; saving?: boolean;
};
type Speech = { lang: string; continuous: boolean; start(): void; stop(): void; onresult: (e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void; onend: () => void };

const kindLabels: Record<string, string> = { task: 'Task', ...eventTypeLabels };

const AUTO_KEY = 'coram.autoSave';
const AUTO_EVENT = 'coram:auto-save';
const readAuto = () => { try { return window.localStorage.getItem(AUTO_KEY) !== 'off'; } catch { return true; } };
const subscribeAuto = (onChange: () => void) => { window.addEventListener(AUTO_EVENT, onChange); return () => window.removeEventListener(AUTO_EVENT, onChange); };

async function shrink(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width * scale; canvas.height = bitmap.height * scale;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { mediaType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.82).split(',')[1]! };
}

const action = 'flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-card text-sm font-semibold active:scale-[0.98] disabled:opacity-50';

export default function CapturePage() {
  const { timezone } = useWorkspace();
  const { active, name } = useMembers();
  const matters = useMatterOptions().data ?? [];
  const refresh = useRefresh();
  const auto = useSyncExternalStore(subscribeAuto, readAuto, () => true);
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [working, setWorking] = useState('');
  const [problem, setProblem] = useState<{ message: string; retry?: () => void } | null>(null);
  const [heard, setHeard] = useState('');
  const [preview, setPreview] = useState('');
  const [editing, setEditing] = useState('');
  // Used only when the server has no transcription key.
  const [dictation, setDictation] = useState(false);
  const [dictating, setDictating] = useState<Speech | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const edit = (id: string, patch: Partial<Item>) => setItems((all) => all.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const save = async (x: Item) => {
    const when = x.date ? fromLocalInput(x.time ? `${x.date}T${x.time}` : x.date, timezone) : undefined;
    if (x.kind !== 'task' && !when) return edit(x.id, { error: 'Add a date first.' });
    if (isLegalDate(x.kind) && !x.matterId) return edit(x.id, { error: 'Choose the matter. Court dates need one.' });
    edit(x.id, { saving: true, error: undefined });
    const shared = { title: x.title.trim().slice(0, 180), matterId: x.matterId || undefined, assignedToMembershipId: x.memberId || undefined };
    try {
      const response = x.kind === 'task'
        ? await tasksApi.create({ ...shared, priority: x.priority, dueAt: when, description: x.source.slice(0, 5000) })
        : await diaryApi.create({ ...shared, eventType: x.kind, startsAt: when!, allDay: !x.time, timezone, sourceType: 'other', sourceNote: `Captured: ${x.source}`.slice(0, 2000) });
      edit(x.id, { saving: false, savedId: response.data.data.id });
      void refresh();
    } catch (error) {
      edit(x.id, { saving: false, error: getErrorMessage(error) });
    }
  };

  const undo = async (x: Item) => {
    edit(x.id, { saving: true, error: undefined });
    try {
      await (x.kind === 'task' ? tasksApi : diaryApi).update(x.savedId!, { status: 'cancelled' });
      setItems((all) => all.filter((y) => y.id !== x.id));
      void refresh();
    } catch (error) {
      edit(x.id, { saving: false, error: getErrorMessage(error) });
    }
  };

  /** Turn a note or photo into items, then save the ones that need no judgement. */
  const read = async (note: string, image?: { mediaType: string; data: string }) => {
    setWorking(image ? 'Reading the photo' : 'Sorting out who does what'); setProblem(null);
    try {
      const today = `${toLocalInput(new Date(), timezone)} (${new Date().toLocaleDateString('en-GB', { weekday: 'long', timeZone: timezone })})`;
      const { data } = await api.post<{ data: Omit<Item, 'id'>[] }>('/capture', { text: note, image, today });
      const found = data.data.map((x) => ({ ...x, id: crypto.randomUUID() }));
      setItems((all) => [...found, ...all]);
      setText(''); setTyping(false);
      // The capture buttons fill a phone screen, so bring the results into view.
      if (found.length) requestAnimationFrame(() => results.current?.scrollIntoView({ block: 'start' }));
      if (!found.length) setProblem({ message: 'No tasks or dates were found in that.' });
      // Court dates always wait for a person, as does anything the AI was unsure about.
      else if (readAuto()) for (const x of found) if (!x.unsure && !isLegalDate(x.kind) && (x.kind === 'task' || x.date)) await save(x);
    } catch (error) {
      setProblem({ message: getErrorMessage(error), retry: () => void read(note, image) });
    } finally {
      setWorking('');
    }
  };

  const transcribe = async (audio: Blob) => {
    setWorking('Writing down what you said'); setProblem(null);
    try {
      const { data } = await api.post<{ data: { text: string } }>('/capture/transcribe', audio, { headers: { 'Content-Type': audio.type } });
      if (!data.data.text) { setProblem({ message: 'No speech was heard. Try again closer to the microphone.' }); return setWorking(''); }
      setHeard(data.data.text);
      await read(data.data.text);
    } catch (error) {
      setWorking('');
      if (isAxiosError(error) && error.response?.status === 503) {
        setDictation(true);
        return setProblem({ message: 'Server transcription is not set up. Tap Record again to use your browser’s dictation.' });
      }
      // The recording is kept, so nobody has to say it twice.
      setProblem({ message: getErrorMessage(error), retry: () => void transcribe(audio) });
    }
  };

  const recorderError = useCallback((message: string) => setProblem({ message }), []);
  const recorder = useRecorder((audio) => void transcribe(audio), recorderError);

  const dictate = () => {
    const w = window as unknown as { SpeechRecognition?: new () => Speech; webkitSpeechRecognition?: new () => Speech };
    const Api = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Api) { setTyping(true); return setProblem({ message: 'This browser cannot dictate. Use your keyboard’s microphone.' }); }
    const next = new Api();
    next.lang = 'en-NG'; next.continuous = true;
    next.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i]!.isFinal) setText((t) => `${t} ${e.results[i]![0]!.transcript}`.trim());
    };
    next.onend = () => setDictating(null);
    next.start(); setDictating(next); setTyping(true); setProblem(null);
  };
  useEffect(() => () => dictating?.stop(), [dictating]);

  const record = () => {
    setHeard('');
    if (dictating) return dictating.stop();
    if (dictation || typeof MediaRecorder === 'undefined') return dictate();
    setProblem(null);
    void recorder.start();
  };

  const photo = async (file?: File) => {
    if (!file) return;
    setHeard(''); setProblem(null); setPreview(URL.createObjectURL(file));
    try {
      await read('', await shrink(file));
    } catch {
      setProblem({ message: 'That picture could not be opened. Try a JPEG or PNG.' });
    }
  };

  const busy = Boolean(working);
  const waiting = items.filter((x) => !x.savedId);
  const done = items.filter((x) => x.savedId);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-3xl font-bold tracking-tight">Capture</h1>

      {recorder.recording ? (
        <section className="rounded-3xl bg-primary p-6 text-center text-primary-foreground" aria-label="Recording">
          <p className="text-5xl font-bold tabular-nums" role="timer">{Math.floor(recorder.seconds / 60)}:{String(recorder.seconds % 60).padStart(2, '0')}</p>
          <div className="mx-auto mt-4 flex h-12 items-center justify-center gap-1.5" aria-hidden="true">
            {[0.4, 0.7, 1, 0.8, 0.55, 0.9, 0.45].map((weight, i) => <span key={i} className="w-2 rounded-full bg-current transition-[height] duration-100" style={{ height: `${8 + recorder.level * weight * 40}px` }} />)}
          </div>
          <button type="button" onClick={recorder.stop} className="mx-auto mt-5 flex h-20 w-20 items-center justify-center rounded-full bg-ribbon text-white ring-4 ring-white/30" aria-label="Stop and use this recording">
            <Square className="h-7 w-7 fill-current" />
          </button>
          <button type="button" onClick={recorder.cancel} className="mt-4 min-h-11 px-4 text-sm underline">Discard recording</button>
        </section>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={record} disabled={busy} className="col-span-2 flex min-h-36 flex-col items-center justify-center gap-3 rounded-3xl bg-primary text-base font-semibold text-primary-foreground active:scale-[0.99] disabled:opacity-50">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-ribbon text-white">{dictating ? <Square className="h-6 w-6 fill-current" /> : <Mic className="h-7 w-7" />}</span>
            {dictating ? 'Stop dictating' : 'Record a voice note'}
          </button>
          <button type="button" onClick={() => camera.current?.click()} disabled={busy} className={action}><Camera className="h-7 w-7" />Snap a page</button>
          <button type="button" onClick={() => gallery.current?.click()} disabled={busy} className={action}><ImageUp className="h-7 w-7" />Upload a photo</button>
          <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={gallery} type="file" accept="image/*" className="hidden" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      )}

      {typing ? (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); dictating?.stop(); setHeard(''); void read(text); }}>
          <Textarea rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label="Note" placeholder="Ada to file the reply in Okafor by Friday. Mention in court on the 12th at 9." />
          <Button type="submit" className="w-full" disabled={busy || !text.trim()}>Create from note</Button>
        </form>
      ) : (
        <Button variant="ghost" className="w-full" onClick={() => setTyping(true)}><Keyboard /> Type instead</Button>
      )}

      <label className="flex min-h-11 items-center justify-between gap-4 text-sm">
        <span>Save automatically<span className="block text-xs text-muted-foreground">Court dates and unclear items still wait for you.</span></span>
        <input type="checkbox" role="switch" checked={auto} className="h-6 w-6 accent-[var(--primary)]"
          onChange={(e) => { try { window.localStorage.setItem(AUTO_KEY, e.target.checked ? 'on' : 'off'); } catch { /* storage unavailable */ } window.dispatchEvent(new Event(AUTO_EVENT)); }} />
      </label>

      <div aria-live="polite" className="space-y-3">
        {working && <p className="flex items-center gap-3 rounded-2xl bg-muted p-4 text-sm font-semibold"><Loader2 className="h-5 w-5 animate-spin" />{working}…</p>}
        {problem && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/50 p-4 text-sm">
            <span>{problem.message}</span>
            {problem.retry && <Button size="sm" variant="outline" onClick={problem.retry}>Try again</Button>}
          </div>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview && <img src={preview} alt="The page you captured" className="max-h-56 w-full rounded-2xl border border-border object-contain" />}
        {heard && <blockquote className="rounded-2xl bg-muted p-4 text-sm"><span className="block text-xs text-muted-foreground">What was heard</span>{heard}</blockquote>}
      </div>

      <div ref={results} className="scroll-mt-16" />

      {waiting.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Check these ({waiting.length})</h2>
            {waiting.length > 1 && <Button size="sm" disabled={waiting.some((x) => x.saving)} onClick={async () => { for (const x of waiting) await save(x); }}>Save all</Button>}
          </div>
          {waiting.map((x) => (
            <article key={x.id} className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <div className="flex flex-wrap gap-2">
                <Badge tone={isLegalDate(x.kind) ? 'warning' : 'neutral'}>{kindLabels[x.kind]}</Badge>
                {x.priority !== 'normal' && <Badge tone={priorityTone[x.priority]}>{priorityLabels[x.priority]}</Badge>}
              </div>
              {x.unsure && <p className="text-sm font-semibold text-warning">{x.unsure}</p>}
              <p className="text-xs text-muted-foreground">From “{x.source}”{x.reason ? `. ${x.reason}.` : ''}</p>
              {editing === x.id || x.unsure ? (
                <div className="grid grid-cols-2 gap-2">
                  <Input className="col-span-2" aria-label="Title" value={x.title} onChange={(e) => edit(x.id, { title: e.target.value })} />
                  <Select aria-label="Type" className="col-span-2" value={x.kind} onChange={(e) => edit(x.id, { kind: e.target.value as Kind })}>{toOptions(kindLabels).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
                  <Input type="date" aria-label="Date" value={x.date ?? ''} onChange={(e) => edit(x.id, { date: e.target.value })} />
                  <Input type="time" aria-label="Time" value={x.time ?? ''} onChange={(e) => edit(x.id, { time: e.target.value })} />
                  <Select aria-label="Assigned to" className="col-span-2" value={x.memberId} onChange={(e) => edit(x.id, { memberId: e.target.value })}><option value="">Me</option>{active.map((m) => <option key={m.membership_id} value={m.membership_id}>{m.display_name || m.email}</option>)}</Select>
                  <Select aria-label="Matter" className="col-span-2" value={x.matterId} onChange={(e) => edit(x.id, { matterId: e.target.value })}><option value="">No matter</option>{matters.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select>
                </div>
              ) : (
                <div>
                  <p className="font-semibold">{x.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {[x.date ? `${formatDate(`${x.date}T12:00:00Z`, 'UTC')}${x.time ? ` at ${x.time}` : ''}` : 'No date', x.memberId ? name(x.memberId) : 'Me', matters.find((m) => m.value === x.matterId)?.label].filter(Boolean).join(', ')}
                  </p>
                </div>
              )}
              {x.error && <p role="alert" className="text-sm text-destructive">{x.error}</p>}
              <div className="flex gap-2">
                <Button className="flex-1" onClick={() => void save(x)} disabled={x.saving || x.title.trim().length < 3}>{x.saving ? 'Saving…' : 'Save'}</Button>
                {!x.unsure && <Button variant="outline" onClick={() => setEditing(editing === x.id ? '' : x.id)}>{editing === x.id ? 'Done' : 'Edit'}</Button>}
                <Button variant="ghost" onClick={() => setItems((all) => all.filter((y) => y.id !== x.id))}>Discard</Button>
              </div>
            </article>
          ))}
        </section>
      )}

      {done.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-bold">Saved ({done.length})</h2>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {done.map((x) => (
              <li key={x.id} className="flex items-center gap-3 p-3">
                <Check className="h-5 w-5 shrink-0 text-success" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{x.title}</p>
                  <p className="text-xs text-muted-foreground">{kindLabels[x.kind]} for {x.memberId ? name(x.memberId) : 'you'}{x.date ? `, ${formatDate(`${x.date}T12:00:00Z`, 'UTC')}` : ''}</p>
                  {x.error && <p className="text-xs text-destructive">{x.error}</p>}
                </div>
                <Button variant="ghost" size="sm" disabled={x.saving} onClick={() => void undo(x)}><Undo2 /> Undo</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
