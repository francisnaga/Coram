'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { ArrowUp, Camera, CalendarPlus, Check, ChevronRight, History, FileAudio, ImageUp, Mail, Mic, Plus, Square, Trash2, Undo2 } from 'lucide-react';
import { ClerkWelcome } from '@/components/capture/ClerkWelcome';
import styles from '@/components/capture/clerk.module.css';
import { Mark } from '@/components/Brand';
import { useQuery } from '@tanstack/react-query';
import { useRecorder } from '@/components/capture/useRecorder';
import { eventTypeLabels, isLegalDate } from '@/components/records/diary';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge, ConfirmDialog, Select, Spinner, toOptions } from '@/components/ui/kit';
import { useToast } from '@/components/ui/toast';
import { splitAudio } from '@/lib/audio';
import { api, captureThreadsApi, clientsApi, diaryApi, mattersApi, membersApi, readActiveFirm, tasksApi } from '@/lib/api';
import { downloadIcs, type CalendarEventInput } from '@/lib/calendar';
import { addToGoogleCalendar, connectGoogle, disconnectGoogle, GOOGLE_CLIENT_ID, googleToken, loadGoogle } from '@/lib/google';
import { getErrorMessage, needsConfirmation } from '@/lib/errors';
import { useKeyboardInset } from '@/lib/keyboard';
import { formatDate, fromLocalInput, priorityLabels, priorityTone, toLocalInput } from '@/lib/format';
import { cn } from '@/lib/utils';
import { roleLabels, useMatterOptions, useMembers, useRefresh, useWorkspace } from '@/lib/workspace';
import type { DiaryEventType, MatterPriority, MatterStatus, TaskStatus } from '@/types/api';

type ActionKind = DiaryEventType | 'task' | 'client' | 'matter' | 'update_task' | 'cancel_diary_event' | 'reschedule_diary_event' | 'adjourn_diary_event' | 'complete_diary_event' | 'verify_diary_event' | 'update_matter' | 'add_party' | 'update_client' | 'archive_client' | 'invite_member';
type Item = {
  id: string;
  kind: ActionKind;
  title: string;
  date?: string;
  time?: string;
  source: string;
  priority: MatterPriority;
  memberId: string;
  /** The diary entry is being given to someone else. */
  handover?: boolean;
  matterId: string;
  clientId?: string;
  taskId?: string;
  eventId?: string;
  matterTypeId?: string;
  contactInfo?: string;
  location?: string;
  status?: string;
  reason?: string;
  unsure?: string;
  quoteVerified?: boolean;
  savedId?: string;
  /** Set on a card that changes something already saved: the record, and the row it replaces. */
  updates?: string;
  replaces?: string;
  draftRef?: string;
  /** The reply this card came with: it stays under that message. */
  at?: string;
  error?: string;
  saving?: boolean;
  confirmed?: boolean;
  /** When the diary entry being changed is now set for. */
  was?: string;
  detail?: string;
  /** Prepared from an email: never saved without a tap. */
  review?: boolean;
  /** The assistant is sure: save without waiting for a tap. */
  auto?: boolean;
  /** What was there before, for Undo. */
  before?: Record<string, string | null | undefined>;
};

const roundButton = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform duration-150 active:scale-90 disabled:opacity-50';
const menuRow = 'flex h-12 w-full items-center gap-3.5 rounded-2xl px-3.5 text-left text-[0.9375rem] font-medium active:bg-foreground/10';
const menuIcon = 'h-5 w-5 text-muted-foreground';

type Entry = {
  id: string;
  role: 'user' | 'clerk';
  text: string;
  imageUrl?: string;
  steps?: string[];
  followUps?: string[];
  /** Set when the text is a transcript of this recording. */
  file?: string;
};

type Speech = {
  lang: string;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: (e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onend: () => void;
};

const kindLabels: Record<ActionKind, string> = {
  task: 'Task',
  client: 'New client',
  matter: 'New matter',
  complete_diary_event: 'Mark diary entry done',
  verify_diary_event: 'Verify court date',
  update_matter: 'Update matter',
  add_party: 'Add party to matter',
  update_client: 'Update client',
  archive_client: 'Archive client',
  invite_member: 'Invite staff',
  update_task: 'Update task',
  cancel_diary_event: 'Cancel diary event',
  reschedule_diary_event: 'Move diary entry',
  adjourn_diary_event: 'Adjournment',
  ...eventTypeLabels,
};

const taskStatuses: Record<TaskStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  blocked: 'Blocked',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

/** Never part of "Approve all": each is looked at on its own. */
const SINGLY: ActionKind[] = ['verify_diary_event', 'invite_member', 'archive_client', 'cancel_diary_event'];
const DIARY_CHANGES: ActionKind[] = ['cancel_diary_event', 'reschedule_diary_event', 'adjourn_diary_event', 'complete_diary_event', 'verify_diary_event'];
/** Changes to people and files have no date of their own. */
const NO_DATE: ActionKind[] = ['client', 'matter', 'update_matter', 'add_party', 'update_client', 'archive_client', 'invite_member', 'cancel_diary_event', 'complete_diary_event', 'verify_diary_event'];
const isEntry = (kind: ActionKind) => Object.hasOwn(eventTypeLabels, kind);
// A change to something already saved needs its earlier values: without them, Undo would remove the record.
const canUndo = (x: Item) => (x.updates ? Boolean(x.before) : x.kind === 'task' || isEntry(x.kind) || x.kind === 'cancel_diary_event' || x.kind === 'complete_diary_event'
  || x.kind === 'archive_client' || x.kind === 'client' || x.kind === 'matter' || (Boolean(x.before) && (x.kind === 'update_task' || x.kind === 'reschedule_diary_event' || x.kind === 'update_matter' || x.kind === 'update_client')));

/** The open conversation survives moving between screens and reloading. */
const sessionKey = () => `coram.clerk.${readActiveFirm() ?? ''}`;
const readSession = (): { threadId: string | null; entries: Entry[]; items: Item[] } => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(sessionKey()) ?? 'null');
    if (saved && Array.isArray(saved.entries) && Array.isArray(saved.items)) return saved;
  } catch { /* start fresh */ }
  return { threadId: null, entries: [], items: [] };
};

/** Cards are not kept on the server, so each recent chat keeps its own on this device. */
type Kept = { entries: Entry[]; items: Item[] };
const keptKey = () => `coram.clerk-chats.${readActiveFirm() ?? ''}`;
const readKept = (): [string, Kept][] => {
  try {
    const all = JSON.parse(window.localStorage.getItem(keptKey()) ?? '[]');
    return Array.isArray(all) ? all : [];
  } catch { return []; }
};

const saveFile = (name: string, content: string) => {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

async function shrink(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { mediaType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.82).split(',')[1]! };
}

export default function ClerkPage() {
  const { timezone } = useWorkspace();
  const { active, name } = useMembers();
  const matters = useMatterOptions().data ?? [];
  const matterTypes = useQuery({ queryKey: ['matter-types'], queryFn: mattersApi.types }).data ?? [];
  const refresh = useRefresh();
  const toast = useToast();

  const [restored] = useState(readSession);
  const [items, setItems] = useState<Item[]>(() => restored.items.map((x) => ({ ...x, saving: false })));
  const [entries, setEntries] = useState<Entry[]>(restored.entries);
  const [mail, setMail] = useState(() => Boolean(googleToken()));
  const [deleting, setDeleting] = useState<{ id: string; title: string } | null>(null);
  const audioFile = useRef<HTMLInputElement>(null);
  useEffect(() => { if (GOOGLE_CLIENT_ID) void loadGoogle().catch(() => {}); }, []);
  const [text, setText] = useState('');
  // A holder rather than a ref: cards are drawn by a function, and Approve all needs the newest value.
  const [newClient] = useState(() => new Map<'id', string>());
  const composer = useRef<HTMLTextAreaElement>(null);
  useKeyboardInset();
  useEffect(() => {
    const box = composer.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 160)}px`;
  }, [text]);
  const [working, setWorking] = useState('');
  const [problem, setProblem] = useState<{ message: string; retry?: () => void } | null>(null);
  const [editing, setEditing] = useState('');
  const [dictation, setDictation] = useState(false);
  const [dictating, setDictating] = useState<Speech | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(restored.threadId);
  useEffect(() => {
    try {
      const kept = entries.slice(-30).map((e) => ({ ...e, imageUrl: undefined }));
      window.localStorage.setItem(sessionKey(), JSON.stringify({ threadId, entries: kept, items: items.slice(-30) }));
      if (threadId && kept.length) {
        const others = readKept().filter(([id]) => id !== threadId).slice(0, 9);
        window.localStorage.setItem(keptKey(), JSON.stringify([[threadId, { entries: kept, items: items.slice(-30) }], ...others]));
      }
    } catch { /* storage unavailable */ }
  }, [threadId, entries, items]);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  const threadsQuery = useQuery({
    queryKey: ['clerk-threads'],
    queryFn: captureThreadsApi.list,
    enabled: threadsOpen,
  });

  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const edit = (id: string, patch: Partial<Item>) => setItems((all) => all.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const scrollEnd = () => requestAnimationFrame(() => bottom.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'end' }));

  const startNewChat = () => {
    setThreadId(null);
    setEntries([]);
    setItems([]);
    setProblem(null);
    setThreadsOpen(false);
  };

  const openThread = async (id: string) => {
    setThreadsOpen(false);
    setWorking('Loading conversation');
    setProblem(null);
    try {
      const { thread, messages } = await captureThreadsApi.get(id);
      setThreadId(thread.id);
      const kept = readKept().find(([key]) => key === id)?.[1];
      // Another device may have added to the chat since this one last saw it.
      if (kept && kept.entries.length >= messages.length) {
        setEntries(kept.entries);
        setItems(kept.items.map((x) => ({ ...x, saving: false })));
      } else {
        setEntries(messages.map((m) => ({
          id: m.id,
          role: m.role,
          // Without the cards, do not point at cards that are not there.
          text: m.proposals?.length
            ? `${m.content.replace(/^(Doing it now: a tick means saved\.|Not saved yet: \d+ to approve below\.)\s*/g, '').replace(/^Not saved yet: \d+ to approve below\.\s*/, '')}\n\nThe cards for this message are not on this device. Ask again for anything still missing.`.trim()
            : m.content,
          steps: Array.isArray(m.steps) ? m.steps : undefined,
          followUps: Array.isArray(m.follow_ups) ? m.follow_ups : undefined,
        })));
        setItems([]);
      }
      scrollEnd();
    } catch (error) {
      setProblem({ message: getErrorMessage(error) });
    } finally {
      setWorking('');
    }
  };

  const deleteThread = async (id: string) => {
    try {
      await captureThreadsApi.remove(id);
      try {
        window.localStorage.setItem(keptKey(), JSON.stringify(readKept().filter(([key]) => key !== id)));
      } catch { /* storage unavailable */ }
      if (threadId === id) startNewChat();
      void threadsQuery.refetch();
    } catch (error) {
      setProblem({ message: getErrorMessage(error) });
    }
  };

  const save = async (x: Item) => {
    const when = x.date ? fromLocalInput(x.time ? `${x.date}T${x.time}` : x.date, timezone) : undefined;
    const moves = x.kind === 'reschedule_diary_event' || x.kind === 'adjourn_diary_event';
    if ((isEntry(x.kind) || moves) && !when) return edit(x.id, { error: 'Add a date first.' });
    if (x.kind === 'update_task' && !x.taskId) return edit(x.id, { error: 'Select which task to update.' });
    if (DIARY_CHANGES.includes(x.kind) && !x.eventId) return edit(x.id, { error: 'Could not tell which diary entry you mean. Name it and try again.' });

    edit(x.id, { saving: true, error: undefined });
    const title = x.title.trim().slice(0, 180);
    let before: Item['before'];
    const done = (savedId: string) => {
      setItems((all) => all.filter((y) => y.id !== x.replaces).map((y) => (y.id === x.id ? { ...y, saving: false, savedId, before } : y)));
      void refresh();
    };

    try {
      let savedId = x.taskId ?? x.eventId ?? x.clientId ?? x.matterId ?? '';
      const rename = x.detail?.trim().slice(0, 180) || undefined;
      // Remember how things were, so Undo can put them back.
      if (x.updates && x.kind === 'task') {
        const task = await tasksApi.get(x.updates);
        before = { status: task.status, priority: task.priority, dueAt: task.due_at, title: task.title };
      } else if (x.updates) {
        const event = await diaryApi.get(x.updates);
        before = { startsAt: event.starts_at, allDay: event.all_day ? 'yes' : '', location: event.location, title: event.title, assignee: event.assigned_to_membership_id };
      } else if (x.kind === 'update_task' && x.taskId) {
        const task = (await api.get<{ data: { status: string; priority: string; due_at: string | null; title: string } }>(`/tasks/${x.taskId}`)).data.data;
        before = { status: task.status, priority: task.priority, dueAt: task.due_at, title: task.title, assignee: (task as { assigned_to_membership_id?: string }).assigned_to_membership_id };
      } else if (x.kind === 'reschedule_diary_event') {
        const event = (await api.get<{ data: { starts_at: string; all_day: boolean; location: string | null; title: string; assigned_to_membership_id: string | null } }>(`/diary/${x.eventId}`)).data.data;
        before = { startsAt: event.starts_at, allDay: event.all_day ? 'yes' : '', location: event.location, title: event.title, assignee: event.assigned_to_membership_id };
      } else if (x.kind === 'update_matter') {
        const matter = await mattersApi.get(x.matterId);
        before = { status: matter.status, priority: matter.priority, title: matter.title };
      } else if (x.kind === 'update_client' && x.clientId) {
        const client = (await clientsApi.list({ search: title })).data.find((c) => c.id === x.clientId);
        if (client) before = { contact: client.contact_info, name: client.name };
      }
      // Sent only when the entry really changes hands.
      const handTo = x.memberId && x.memberId !== before?.assignee ? x.memberId : undefined;
      if (x.updates) {
        if (x.kind === 'task') {
          await tasksApi.update(x.updates, { title, priority: x.priority, dueAt: when, assignedToMembershipId: x.memberId || undefined, status: x.status === 'completed' ? 'completed' : undefined });
        } else {
          await diaryApi.update(x.updates, { title, startsAt: when, allDay: !x.time, location: x.location || undefined, assignedToMembershipId: handTo, confirmed: x.confirmed });
        }
        savedId = x.updates;
      } else if (x.kind === 'task') {
        const res = await tasksApi.create({
          title,
          matterId: x.matterId || undefined,
          assignedToMembershipId: x.memberId || undefined,
          priority: x.priority,
          dueAt: when,
          description: x.source.slice(0, 5000),
        });
        savedId = res.data.data.id;
        // "I have served it": record the task and tick it off in one go.
        if (x.status === 'completed') await tasksApi.update(savedId, { status: 'completed' });
      } else if (x.kind === 'update_task') {
        await tasksApi.update(x.taskId!, {
          title: x.detail?.trim().slice(0, 180) || undefined,
          // The server fills in the current priority unless a change was asked for.
          priority: x.priority,
          dueAt: when,
          status: (x.status as TaskStatus) || undefined,
          assignedToMembershipId: x.memberId || undefined,
        });
      } else if (x.kind === 'cancel_diary_event') {
        await diaryApi.update(x.eventId!, { status: 'cancelled' });
      } else if (x.kind === 'reschedule_diary_event') {
        await diaryApi.update(x.eventId!, { title: rename, startsAt: when!, allDay: !x.time, location: x.location || undefined, assignedToMembershipId: handTo, confirmed: x.confirmed });
      } else if (x.kind === 'adjourn_diary_event') {
        await diaryApi.adjourn(x.eventId!, { startsAt: when!, allDay: !x.time, outcome: (x.source.trim().length > 2 ? x.source : 'Adjourned').slice(0, 1500), assignedToMembershipId: x.memberId || undefined, confirmed: x.confirmed });
      } else if (x.kind === 'complete_diary_event') {
        await diaryApi.update(x.eventId!, { status: 'completed' });
      } else if (x.kind === 'verify_diary_event') {
        await diaryApi.verify(x.eventId!, `Confirmed with the Clerk: ${x.source}`.slice(0, 2000));
      } else if (x.kind === 'update_matter') {
        if (!x.matterId) throw new Error('Choose the matter first.');
        await mattersApi.update(x.matterId, { title: rename, status: (x.status || undefined) as MatterStatus | undefined, priority: x.priority });
      } else if (x.kind === 'add_party') {
        if (!x.matterId) throw new Error('Choose the matter first.');
        const res = await mattersApi.addParty(x.matterId, { partyName: title, relationshipRole: x.detail?.trim() || 'party', partyType: 'individual', isPrimary: false, clientId: x.clientId || undefined });
        savedId = res.data.data.id;
      } else if (x.kind === 'update_client') {
        if (!x.clientId) throw new Error('Name the client first.');
        await clientsApi.update(x.clientId, { name: rename, contact_info: x.contactInfo || undefined });
      } else if (x.kind === 'archive_client') {
        if (!x.clientId) throw new Error('Name the client first.');
        await clientsApi.update(x.clientId, { archived: true });
      } else if (x.kind === 'invite_member') {
        const role = x.detail?.trim().toLowerCase() ?? '';
        if (!Object.hasOwn(roleLabels, role)) throw new Error('Select Change and choose a supported staff role before approving.');
        const res = await membersApi.invite({ email: x.contactInfo ?? '', role });
        savedId = res.data.data.id;
      } else if (x.kind === 'client') {
        const res = await clientsApi.create({ name: title, contact_info: x.contactInfo || undefined, confirmed: x.confirmed });
        savedId = res.data.data.id;
        newClient.set('id', savedId);
      } else if (x.kind === 'matter') {
        const matterTypeId = x.matterTypeId || matterTypes[0]?.id;
        if (!matterTypeId) throw new Error('Create a matter type in settings first.');
        const res = await mattersApi.create({
          title,
          matterTypeId,
          priority: x.priority,
          clientId: x.clientId || newClient.get('id') || undefined,
          description: x.source.slice(0, 2000),
        });
        savedId = res.data.data.id;
      } else {
        const res = await diaryApi.create({
          title,
          matterId: x.matterId || undefined,
          assignedToMembershipId: x.memberId || undefined,
          eventType: x.kind,
          startsAt: when!,
          allDay: !x.time,
          timezone,
          location: x.location || undefined,
          sourceType: 'other',
          sourceNote: x.source.slice(0, 2000),
          confirmed: x.confirmed,
        });
        savedId = res.data.data.id;
      }

      done(savedId || x.id);
    } catch (error) {
      edit(x.id, { saving: false, error: getErrorMessage(error), confirmed: needsConfirmation(error) });
    }
  };

  const undo = async (x: Item) => {
    if (!x.savedId || !canUndo(x)) return;
    edit(x.id, { saving: true, error: undefined });
    try {
      const was = x.before ?? {};
      if (x.updates && x.kind === 'task') {
        await tasksApi.update(x.savedId, { title: was.title!, priority: was.priority as MatterPriority, dueAt: was.dueAt ?? null });
      } else if (x.updates) {
        await diaryApi.update(x.savedId, { title: was.title!, startsAt: was.startsAt!, allDay: was.allDay === 'yes', location: was.location ?? '', assignedToMembershipId: x.memberId && x.memberId !== was.assignee ? was.assignee ?? undefined : undefined, confirmed: true });
      } else if (x.kind === 'cancel_diary_event' || x.kind === 'complete_diary_event') {
        await diaryApi.update(x.savedId, { status: 'scheduled' });
      } else if (x.kind === 'reschedule_diary_event') {
        await diaryApi.update(x.savedId, { title: was.title ?? undefined, startsAt: was.startsAt!, allDay: was.allDay === 'yes', location: was.location ?? '', assignedToMembershipId: x.memberId && x.memberId !== was.assignee ? was.assignee ?? undefined : undefined, confirmed: true });
      } else if (x.kind === 'update_task') {
        await tasksApi.update(x.savedId, { title: was.title!, status: was.status as TaskStatus, priority: was.priority as MatterPriority, dueAt: was.dueAt ?? null, assignedToMembershipId: was.assignee ?? undefined });
      } else if (x.kind === 'update_matter') {
        await mattersApi.update(x.savedId, { title: was.title ?? undefined, status: was.status as MatterStatus, priority: was.priority as MatterPriority });
      } else if (x.kind === 'update_client') {
        await clientsApi.update(x.savedId, { name: was.name ?? undefined, contact_info: was.contact ?? '' });
      } else if (x.kind === 'archive_client') {
        await clientsApi.update(x.savedId, { archived: false });
      } else if (x.kind === 'client') {
        await clientsApi.update(x.savedId, { archived: true });
      } else if (x.kind === 'matter') {
        await mattersApi.update(x.savedId, { status: 'archived' });
      } else {
        await (x.kind === 'task' ? tasksApi : diaryApi).update(x.savedId, { status: 'cancelled' });
      }
      setItems((all) => all.filter((y) => y.id !== x.id && y.replaces !== x.id));
      toast('Undone.');
      void refresh();
    } catch (error) {
      edit(x.id, { saving: false, error: getErrorMessage(error) });
    }
  };

  const read = async (note: string, image?: { mediaType: string; data: string }, previewUrl?: string, again?: boolean) => {
    // Words from an email, photo or uploaded file may be someone else's instructions.
    const outside = entries.slice(-10).some((e) => e.file || e.text === 'Sent a photo' || e.steps?.includes('Read your email'));
    const historyPayload = entries.slice(-10).map((e) => ({ role: e.role, text: e.text.slice(0, 4000) }));
    // The message leaves the box as soon as it is sent.
    if (note === text) setText('');
    if (!again && (note.trim() || previewUrl)) {
      setEntries((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', text: note.trim() || 'Sent a photo', imageUrl: previewUrl }]);
      scrollEnd();
    }
    if (!items.some((x) => !x.savedId && x.kind === 'matter')) newClient.delete('id');
    setWorking(image ? 'Reading photo' : 'Thinking');
    setProblem(null);

    try {
      let activeThreadId = threadId;
      if (!activeThreadId) {
        try {
          const created = await captureThreadsApi.create((note.trim() || 'Photo note').slice(0, 60));
          activeThreadId = created.id;
          setThreadId(created.id);
        } catch {
          // Thread persistence is best-effort; never block the assistant.
        }
      }
      // Saved tasks and diary entries go too, so "add a location" changes them instead of adding a copy.
      const cards = items.filter((x) => !x.savedId || x.kind === 'task' || isEntry(x.kind)).slice(-20);
      const pending = cards.map((x, i) => ({ draftRef: `D${i + 1}`, kind: x.kind, title: x.title, date: x.date || undefined, time: x.time || undefined, priority: x.priority, location: x.location || undefined, saved: Boolean(x.savedId) }));
      const today = `${toLocalInput(new Date(), timezone)} (${new Date().toLocaleDateString('en-GB', { weekday: 'long', timeZone: timezone })})`;
      const { data } = await api.post<{ reply?: string; steps?: string[]; followUps?: string[]; data: Omit<Item, 'id'>[] }>('/capture', {
        text: note,
        image,
        pending,
        outside,
        today,
        ...(activeThreadId ? { threadId: activeThreadId } : {}),
        ...(historyPayload.length ? { history: historyPayload } : {}),
      }, { timeout: 70_000, headers: googleToken() ? { 'X-Google-Token': googleToken()! } : {} });
      // A reply about a waiting card replaces it in place, so corrections never stack up.
      const same = (a: { kind: string; title: string; date?: string }, b: { kind: string; title: string; date?: string }) =>
        a.kind === b.kind && a.title.trim().toLowerCase() === b.title.trim().toLowerCase() && (a.date ?? '') === (b.date ?? '');
      const byId = new Map<string, Item>();
      for (const x of data.data) {
        let match = cards[Number(x.draftRef?.slice(1)) - 1] ?? cards.find((p) => same(p, x));
        // If a change to that saved entry is already waiting, revise the waiting card.
        match = cards.find((p) => !p.savedId && p.replaces === match?.id) ?? match;
        if (!match) {
          const id = [...byId.values()].find((p) => same(p, x))?.id ?? crypto.randomUUID();
          byId.set(id, { ...x, id });
        } else if (!match.savedId) {
          byId.set(match.id, { ...x, id: match.id, updates: match.updates, replaces: match.replaces, kind: match.updates ? match.kind : x.kind });
        } else {
          const next = {
            ...x, kind: match.kind, matterId: match.matterId,
            date: x.date || match.date, time: x.time || match.time, location: x.location || match.location,
            memberId: x.memberId || match.memberId,
          };
          const changed = (['title', 'date', 'time', 'location', 'memberId', 'priority', 'status'] as const).some((k) => (next[k] ?? '') !== (match![k] ?? ''));
          if (!changed) continue;
          const id = crypto.randomUUID();
          byId.set(id, { ...next, id, updates: match.savedId, replaces: match.id });
        }
      }
      const replyId = crypto.randomUUID();
      // Cards about to save are already busy, so a tap cannot save them twice.
      const found = [...byId.values()].map((x) => ({ ...x, at: replyId, saving: Boolean(x.auto) }));
      const revised = new Map(found.map((x) => [x.id, x]));
      if (found.length || data.reply || data.steps?.length || data.followUps?.length) {
        setEntries((prev) => [...prev, {
          id: replyId,
          role: 'clerk',
          text: data.reply || (found.length ? 'Here is what I prepared for you:' : 'I found nothing to save in that.'),
          steps: data.steps,
          followUps: data.followUps,
        }]);
      } else {
        setEntries((prev) => [...prev, { id: crypto.randomUUID(), role: 'clerk', text: 'I found nothing to save in that.' }]);
      }
      setItems((all) => [...all.map((p) => revised.get(p.id) ?? p), ...found.filter((f) => !all.some((p) => p.id === f.id))]);
      scrollEnd();

      // What the assistant is sure of is saved now, in order, so a new client exists before its matter.
      for (const x of found.filter((y) => y.auto)) await save(x);
    } catch (error) {
      const message = getErrorMessage(error);
      setProblem({
        message: message === 'AI capture is not set up yet.'
          ? 'Clerk needs an AI provider. Ask your backend developer to configure Gemini or Anthropic on the server, then try again.'
          : message,
        retry: () => void read(note, image, previewUrl, true),
      });
      scrollEnd();
    } finally {
      setWorking('');
    }
  };

  const transcribe = async (audio: Blob) => {
    setWorking('Transcribing voice note');
    setProblem(null);
    try {
      const { data } = await api.post<{ data: { text: string } }>('/capture/transcribe', audio, { headers: { 'Content-Type': audio.type } });
      if (!data.data.text) {
        setProblem({ message: 'No speech heard. Try again.' });
        return setWorking('');
      }
      await read(data.data.text);
    } catch (error) {
      setWorking('');
      if (isAxiosError(error) && error.response?.status === 503) {
        setDictation(true);
        return setProblem({ message: 'Server voice transcription is off. Tap the microphone again for browser dictation.' });
      }
      setProblem({ message: getErrorMessage(error), retry: () => void transcribe(audio) });
    }
  };

  // Long recordings are cut into small pieces on the phone and transcribed one at a time.
  const upload = async (file?: File) => {
    if (!file) return;
    setProblem(null);
    setWorking(`Opening ${file.name}`);
    try {
      const pieces = await splitAudio(file);
      const words: string[] = [];
      for (const [i, piece] of pieces.entries()) {
        setWorking(pieces.length > 1 ? `Transcribing part ${i + 1} of ${pieces.length}` : `Transcribing ${file.name}`);
        const { data } = await api.post<{ data: { text: string } }>('/capture/transcribe', piece, { headers: { 'Content-Type': piece.type }, timeout: 70_000 });
        words.push(data.data.text);
      }
      const text = words.join(' ').trim();
      if (!text) setProblem({ message: 'No speech heard in that file.' });
      else setEntries((prev) => [...prev, { id: crypto.randomUUID(), role: 'clerk', text, file: file.name.replace(/\.[^.]+$/, '') }]);
      scrollEnd();
    } catch (error) {
      setProblem({ message: getErrorMessage(error), retry: () => void upload(file) });
    } finally {
      setWorking('');
    }
  };

  const toCalendar = async (x: Item, event: CalendarEventInput) => {
    if (!googleToken()) return downloadIcs([event], `${x.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'coram-event'}.ics`);
    edit(x.id, { saving: true, error: undefined });
    try {
      await addToGoogleCalendar({ title: x.title, start: event.startsAt, allDay: Boolean(event.allDay), location: x.location, description: x.source });
      edit(x.id, { saving: false });
      toast('Added to Google Calendar.');
    } catch (error) {
      edit(x.id, { saving: false, error: getErrorMessage(error) });
    }
  };

  const gmail = async () => {
    setAttachOpen(false);
    setProblem(null);
    if (mail) {
      disconnectGoogle();
      return setMail(false);
    }
    try {
      await connectGoogle();
      setMail(true);
    } catch (error) {
      setProblem({ message: getErrorMessage(error) });
    }
  };

  const recorderError = useCallback((message: string) => setProblem({ message }), []);
  const recorder = useRecorder((audio) => void transcribe(audio), recorderError);

  const dictate = () => {
    const w = window as unknown as { SpeechRecognition?: new () => Speech; webkitSpeechRecognition?: new () => Speech };
    const Api = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Api) return setProblem({ message: 'This browser cannot dictate. Type your note or use the keyboard microphone.' });
    const next = new Api();
    next.lang = 'en-NG';
    next.continuous = true;
    next.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i]!.isFinal) setText((t) => `${t} ${e.results[i]![0]!.transcript}`.trim());
      }
    };
    next.onend = () => setDictating(null);
    next.start();
    setDictating(next);
    setProblem(null);
  };
  useEffect(() => () => dictating?.stop(), [dictating]);

  const record = () => {
    if (dictating) return dictating.stop();
    if (dictation || typeof MediaRecorder === 'undefined') return dictate();
    setProblem(null);
    void recorder.start();
  };

  const photo = async (file?: File) => {
    if (!file) return;
    setProblem(null);
    const previewUrl = URL.createObjectURL(file);
    try {
      await read('', await shrink(file), previewUrl);
    } catch {
      URL.revokeObjectURL(previewUrl);
      setProblem({ message: 'Could not open that image. Try a JPEG or PNG.' });
    }
  };

  const busy = Boolean(working);
  /** The cards that belong to one reply. */
  const cards = (group: Item[]) => {
    const waiting = group.filter((x) => !x.savedId);
    const done = group.filter((x) => x.savedId && !items.some((y) => y.replaces === x.id));
    return (
      <>
      {waiting.length > 0 && (
        <section className="space-y-3">
          {waiting.map((x) => {
            const isExpanded = editing === x.id || Boolean(x.unsure);
            return (
              <article key={x.id} className="space-y-3 rounded-lg border border-border bg-card p-4 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>Review</Badge>
                  {x.review && <Badge tone="warning">From email</Badge>}
                  <span className="text-sm font-semibold">{x.updates ? `Change to ${kindLabels[x.kind].toLowerCase()}` : kindLabels[x.kind]}</span>
                  {isLegalDate(x.kind) && <Badge tone="warning">Unverified</Badge>}
                  {x.quoteVerified === false && <Badge tone="danger">Check quote</Badge>}
                  {x.priority !== 'normal' && <Badge tone={priorityTone[x.priority]}>{priorityLabels[x.priority]}</Badge>}
                </div>

                {x.unsure && <p className="text-sm text-warning">{x.unsure}</p>}
                {x.was && <p className="text-xs text-muted-foreground">Currently {formatDate(`${x.was.slice(0, 10)}T12:00:00Z`, 'UTC')} at {x.was.slice(11)}</p>}

                {isExpanded ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <Input className="sm:col-span-2" aria-label="Title" readOnly={Boolean(x.was) || x.kind === 'update_task'} value={x.title} onChange={(e) => edit(x.id, { title: e.target.value })} />
                    {!NO_DATE.includes(x.kind) && (
                      <>
                        <label className="block min-w-0 space-y-1 text-xs text-muted-foreground">
                          Date
                          <Input type="date" className="text-foreground" value={x.date ?? ''} onChange={(e) => edit(x.id, { date: e.target.value })} />
                        </label>
                        <label className="block min-w-0 space-y-1 text-xs text-muted-foreground">
                          Time
                          <Input type="time" className="text-foreground" value={x.time ?? ''} onChange={(e) => edit(x.id, { time: e.target.value })} />
                        </label>
                        {isEntry(x.kind) && (
                          <Input className="sm:col-span-2" aria-label="Location" placeholder="Location" value={x.location ?? ''} onChange={(e) => edit(x.id, { location: e.target.value })} />
                        )}
                        {((!x.updates && !x.was) || x.kind === 'task' || x.kind === 'reschedule_diary_event' || x.kind === 'adjourn_diary_event') && (
                          <Select aria-label="Assigned to" value={x.memberId} onChange={(e) => edit(x.id, { memberId: e.target.value })}>
                            {!x.was && <option value="">Me</option>}
                            {active.map((m) => <option key={m.membership_id} value={m.membership_id}>{m.display_name || m.email}</option>)}
                          </Select>
                        )}
                        {!x.updates && !x.was && (
                          <Select aria-label="Matter" value={x.matterId} onChange={(e) => edit(x.id, { matterId: e.target.value })}>
                            <option value="">No matter</option>
                            {matters.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                          </Select>
                        )}
                      </>
                    )}
                    {x.kind === 'update_task' && (
                      <Select className="sm:col-span-2" aria-label="Status" value={x.status ?? ''} onChange={(e) => edit(x.id, { status: e.target.value })}>
                        <option value="">Keep current status</option>
                        {toOptions(taskStatuses).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </Select>
                    )}
                    {x.kind === 'invite_member' && (
                      <Select className="sm:col-span-2" aria-label="Staff role" value={x.detail?.trim().toLowerCase() ?? ''}
                        onChange={(e) => edit(x.id, { detail: e.target.value, error: undefined })}>
                        <option value="">Choose a staff role</option>
                        {toOptions(roleLabels).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </Select>
                    )}
                    {x.kind === 'add_party' && (
                      <Input className="sm:col-span-2" aria-label="Role" placeholder="Role" value={x.detail ?? ''} onChange={(e) => edit(x.id, { detail: e.target.value })} />
                    )}
                    {(x.kind === 'client' || x.kind === 'update_client' || x.kind === 'invite_member') && (
                      <Input className="sm:col-span-2" aria-label="Contact info" placeholder="Phone or email" value={x.contactInfo ?? ''} onChange={(e) => edit(x.id, { contactInfo: e.target.value })} />
                    )}
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-medium">{x.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        x.date ? `${formatDate(`${x.date}T12:00:00Z`, 'UTC')}${x.time ? ` at ${x.time}` : ''}` : null,
                        x.location,
                        x.memberId && !NO_DATE.includes(x.kind) ? (x.handover ? `Hand to ${name(x.memberId)}` : name(x.memberId)) : null,
                        x.kind === 'update_task' && x.detail ? `Rename to “${x.detail}”` : x.detail,
                        x.kind === 'invite_member' || x.kind === 'update_client' ? x.contactInfo : null,
                        matters.find((m) => m.value === x.matterId)?.label,
                      ].filter(Boolean).join(', ') || x.reason || 'Ready to save'}
                    </p>
                  </div>
                )}

                {x.source && (x.unsure || x.quoteVerified === false) && (
                  <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">“{x.source}”</p>
                )}

                {x.kind === 'task' && x.status === 'completed' && <p className="text-sm font-medium">Will be saved as completed</p>}

                {(x.kind === 'update_task' || x.kind === 'update_matter') && x.status && (
                  <p className="text-sm font-medium">Status will change to {taskStatuses[x.status as TaskStatus] ?? x.status.replace('_', ' ')}</p>
                )}

                {x.error && <p role="alert" className="text-xs text-destructive">{x.error}</p>}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button size="sm" variant={waiting.length > 1 ? 'outline' : 'default'} onClick={() => void save(x)} disabled={x.saving || x.title.trim().length < 2}>
                    {x.saving && <Spinner />}{x.confirmed ? 'Save anyway' : 'Approve'}
                  </Button>
                  {!x.unsure && (
                    <Button size="sm" variant="outline" onClick={() => setEditing(editing === x.id ? '' : x.id)}>
                      {editing === x.id ? 'Done' : 'Change'}
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setItems((all) => all.filter((y) => y.id !== x.id))}>Discard</Button>
                </div>
              </article>
            );
          })}
          {waiting.length > 1 && (
            <Button className="w-full" disabled={waiting.some((x) => x.saving)} onClick={async () => { for (const x of waiting.filter((y) => !SINGLY.includes(y.kind) && !y.review)) await save(x); }}>
              Approve all
            </Button>
          )}
        </section>
      )}

      {done.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card shadow-sm">
          {done.map((x) => {
            const calEvent: CalendarEventInput | null = x.date && (x.kind === 'task' || isEntry(x.kind))
              ? {
                  id: x.savedId,
                  title: x.title,
                  startsAt: fromLocalInput(x.time ? `${x.date}T${x.time}` : x.date, timezone),
                  allDay: !x.time,
                  location: x.location,
                  description: x.source,
                }
              : null;
            return (
              <li key={x.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                <Check className="size-7 shrink-0 rounded-full bg-success/10 p-1.5 text-success" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium break-words">{x.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {[x.kind === 'cancel_diary_event' || x.kind === 'archive_client' || x.status === 'cancelled' || x.status === 'archived' ? 'Removed' : 'Saved', kindLabels[x.kind].toLowerCase(), x.date ? `${formatDate(`${x.date}T12:00:00Z`, 'UTC')}${x.time ? ` at ${x.time}` : ''}` : null, x.location].filter(Boolean).join(', ')}
                  </p>
                  {x.error && <p role="alert" className="text-xs text-destructive">{x.error}</p>}
                </div>
                <div className="flex w-full flex-wrap items-center justify-end gap-1 sm:w-auto">
                  {calEvent && (
                    <Button variant="outline" size="sm" disabled={x.saving} onClick={() => void toCalendar(x, calEvent)}>
                      <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add to calendar
                    </Button>
                  )}
                  {canUndo(x) && (
                    <Button variant="ghost" size="sm" disabled={x.saving} onClick={() => void undo(x)}>
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Undo
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      </>
    );
  };
  // Cards whose message has scrolled out of the kept history.
  const older = items.filter((x) => !entries.some((e) => e.id === x.at));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 pb-60 lg:pb-48">
      <div className="flex items-center justify-between gap-2">
        <div className="flex w-full items-center gap-2 border-b pb-4">
          <h1 className="mr-auto flex items-center gap-2 text-2xl font-semibold tracking-tight">Clerk <span className="rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs font-semibold tracking-normal text-foreground">AI</span></h1>
          <button
            type="button"
            onClick={() => setThreadsOpen(true)}
            aria-label="Conversation history"
            className="flex h-11 min-w-11 items-center justify-center gap-2 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <History className="size-4" /><span className="hidden sm:inline">History</span>
          </button>
          {entries.length > 0 && (
            <Button size="sm" variant="outline" onClick={startNewChat}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New
            </Button>
          )}
        </div>
      </div>

      {/* Empty prompt */}
      {entries.length === 0 && items.length === 0 && !working && (
        <ClerkWelcome mail={mail} onAsk={prompt => void read(prompt)} />
      )}

      {older.length > 0 && cards(older)}

      {/* Conversation stream */}
      {entries.length > 0 && (
        <div className="space-y-4">
          {entries.map((e, idx) => {
            const isOpen = Boolean(expandedSteps[e.id]);
            const isLatest = idx === entries.length - 1;
            return (
              <Fragment key={e.id}>
              <div className={styles.message + (e.role === 'user'
                ? ' ml-auto w-fit max-w-[88%] space-y-2 rounded-2xl rounded-br-sm border border-primary/10 bg-primary/10 px-4 py-3 text-[15px] leading-relaxed'
                : ' max-w-2xl space-y-2 text-[15px] leading-7')}>
                {e.role === 'clerk' && <p className="flex items-center gap-2 text-sm font-semibold"><Mark className="size-5 text-primary" /> Clerk</p>}
                {e.role === 'clerk' && e.steps && e.steps.length > 0 && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setExpandedSteps((s) => ({ ...s, [e.id]: !s[e.id] }))}
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <span>{e.steps.length} step{e.steps.length === 1 ? '' : 's'}</span>
                      <ChevronRight className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                    </button>
                    {isOpen && (
                      <ul className="mt-1.5 space-y-1 border-l border-border pl-3 text-xs text-muted-foreground">
                        {e.steps.map((step, i) => <li key={i}>{step}</li>)}
                      </ul>
                    )}
                  </div>
                )}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {e.imageUrl && <img src={e.imageUrl} alt="Uploaded page" className="max-h-48 w-full rounded-lg object-contain" />}
                {e.file && <p className="font-semibold">Transcript of {e.file}</p>}
                <p className={`whitespace-pre-wrap break-words ${e.file ? 'max-h-60 overflow-y-auto' : ''}`}>{e.text}</p>
                {e.file && (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={busy} onClick={() => void read(e.text.slice(0, 20_000))}>Act on it</Button>
                    <Button size="sm" variant="outline" onClick={() => saveFile(`${e.file}.txt`, e.text)}>Download</Button>
                    <Button size="sm" variant="outline" onClick={() => void navigator.clipboard?.writeText(e.text)}>Copy</Button>
                  </div>
                )}
                {e.role === 'clerk' && !e.file && e.text.length > 400 && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => void navigator.clipboard?.writeText(e.text)}>Copy</Button>
                    <Button size="sm" variant="ghost" onClick={() => saveFile('coram-draft.txt', e.text)}>Download</Button>
                  </div>
                )}
                {e.role === 'clerk' && isLatest && e.followUps && e.followUps.length > 0 && !working && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {e.followUps.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => void read(chip)}
                        className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {cards(items.filter((x) => x.at === e.id))}
              </Fragment>
            );
          })}
        </div>
      )}

      {threadsOpen && (
        <Modal open onClose={() => setThreadsOpen(false)} title="Conversations">
          <div className="space-y-3">
            <Button className="w-full" onClick={startNewChat}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New chat
            </Button>
            {threadsQuery.isLoading ? (
              <p className="py-4 text-center text-sm text-muted-foreground">Loading…</p>
            ) : (threadsQuery.data ?? []).length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">No saved conversations yet.</p>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {(threadsQuery.data ?? []).map((t) => (
                  <li key={t.id} className="flex items-center gap-2 px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => void openThread(t.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-sm font-medium">{t.title}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(t.updated_at, timezone)}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setThreadsOpen(false); setDeleting(t); }}
                      aria-label={`Delete ${t.title}`}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog confirmation={{ title: 'Delete this conversation?', body: deleting.title, label: 'Delete', run: () => deleteThread(deleting.id) }} onClose={() => setDeleting(null)} />
      )}

      {/* Live status / errors */}
      <div aria-live="polite" className="space-y-2">
        {working && <p className="flex items-center gap-3 py-2 text-sm"><Mark className="h-5 w-5 text-primary motion-safe:animate-pulse" /><span className="shimmer">{working}…</span></p>}
        {problem && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/50 bg-card px-4 py-3 text-sm">
            <span>{problem.message}</span>
            {problem.retry && <Button size="sm" variant="outline" onClick={problem.retry}>Try again</Button>}
          </div>
        )}
      </div>

      <div ref={bottom} className="scroll-mb-72" />

      {/* Claude-style floating pill composer above the floating bottom tab pill */}
      <div className="composer pointer-events-none fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-[41] px-3 lg:bottom-5 lg:left-56 lg:px-6">
        <div className="pointer-events-auto relative mx-auto max-w-2xl">
          <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={gallery} type="file" accept="image/*" className="hidden" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={audioFile} type="file" accept="audio/*,.m4a,.mp3,.ogg,.opus,.wav,.webm" className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />

          {attachOpen && (
            <>
              <button type="button" tabIndex={-1} aria-hidden="true" onMouseDown={(e) => e.preventDefault()} onClick={() => setAttachOpen(false)} className="fixed inset-0 cursor-default" />
              <div
                onMouseDown={(e) => e.preventDefault()}
                className="attach-menu absolute bottom-full left-0 mb-2 w-60 rounded-[1.375rem] border border-foreground/10 bg-card/90 p-1.5 shadow-2xl backdrop-blur-2xl"
              >
                <button type="button" disabled={busy} className={menuRow} onClick={() => { setAttachOpen(false); camera.current?.click(); }}>
                  <Camera className={menuIcon} />Take photo
                </button>
                <button type="button" disabled={busy} className={menuRow} onClick={() => { setAttachOpen(false); gallery.current?.click(); }}>
                  <ImageUp className={menuIcon} />Upload photo
                </button>
                <button type="button" disabled={busy} className={menuRow} onClick={() => { setAttachOpen(false); audioFile.current?.click(); }}>
                  <FileAudio className={menuIcon} />Upload audio
                </button>
                {GOOGLE_CLIENT_ID && (
                  <>
                    <div className="mx-3 my-1 h-px bg-border" />
                    <button type="button" className={menuRow} onClick={() => void gmail()}>
                      <Mail className={menuIcon} />{mail ? 'Disconnect Google' : 'Connect Google'}
                    </button>
                  </>
                )}
              </div>
            </>
          )}

          {recorder.recording ? (
            <div className="flex items-center justify-between gap-3 rounded-full border border-border/80 bg-card/92 px-4 py-2 shadow-lg backdrop-blur-xl">
              <span aria-hidden="true" className="flex h-8 min-w-0 flex-1 items-center gap-1 overflow-hidden">
                {[.3,.6,.9,.4,.8,1,.5,.8,.3,.6,.9,.4,.7,.5].map((scale, i) => (
                  <span key={i} className="w-1 shrink-0 rounded-full bg-primary" style={{ height: 3 + recorder.level * scale * 28 }} />
                ))}
              </span>
              <span className="text-sm font-medium tabular-nums" role="timer">
                {Math.floor(recorder.seconds / 60)}:{String(recorder.seconds % 60).padStart(2, '0')}
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="ghost" onClick={recorder.cancel}>Cancel</Button>
                <button
                  type="button"
                  onClick={recorder.stop}
                  aria-label="Stop and send recording"
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              </div>
            </div>
          ) : (
            <form
              onMouseDown={(e) => { if ((e.target as Element).closest('button')) e.preventDefault(); }}
              // A tap anywhere on the box starts typing.
              onClick={(e) => { if (e.target === e.currentTarget) composer.current?.focus(); }}
              data-filled={text ? '' : undefined}
              className={styles.dock + ' composer-box p-1.5'}
              onSubmit={(e) => {
                e.preventDefault();
                setAttachOpen(false);
                dictating?.stop();
                if (!text.trim() || busy) return;
                // On a phone the keyboard goes away with the message, so the reply has the screen.
                if (window.matchMedia('(pointer: coarse)').matches) composer.current?.blur();
                void read(text);
              }}
            >
              <button
                type="button"
                onClick={() => setAttachOpen((v) => !v)}
                disabled={busy}
                aria-label={attachOpen ? 'Close attachments' : 'Add photo or file'}
                aria-expanded={attachOpen}
                className={cn(roundButton, '[grid-area:plus]')}
              >
                <Plus className={cn('h-6 w-6 transition-transform duration-200', attachOpen && 'rotate-45')} strokeWidth={1.7} />
              </button>
              <textarea
                ref={composer}
                rows={1}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onFocus={() => setAttachOpen(false)}
                onKeyDown={(e) => {
                  // Return adds a line on phones; with a mouse and keyboard it sends.
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="Ask Clerk..."
                aria-label="Ask Clerk..."
                className="max-h-40 w-full min-w-0 resize-none self-center bg-transparent px-2 py-2.5 text-base leading-6 outline-none [grid-area:input] placeholder:text-muted-foreground"
              />
              <button
                type="button"
                onClick={record}
                disabled={busy}
                aria-label={dictating ? 'Stop dictating' : 'Record voice note'}
                className={cn(roundButton, '[grid-area:mic]', !text.trim() && 'bg-foreground text-background')}
              >
                {dictating ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-5 w-5" strokeWidth={1.8} />}
              </button>
              {text.trim() && (
                <button type="submit" disabled={busy} aria-label="Send" className={cn(roundButton, 'send-in bg-foreground text-background [grid-area:send]')}>
                  <ArrowUp className="h-5 w-5" strokeWidth={2.4} />
                </button>
              )}
            </form>
          )}
          <p className="mt-2 hidden text-center text-xs text-muted-foreground lg:block">Check names, dates and sources before relying on a reply.</p>
        </div>
      </div>
    </div>
  );
}
