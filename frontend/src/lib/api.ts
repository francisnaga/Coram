import axios from 'axios';
import { createClient } from './supabase';
import type * as T from '@/types/api';

export const ACTIVE_FIRM_KEY = 'chambers.activeFirmId';

const ACTIVE_FIRM_EVENT = 'coram:active-firm';
export const subscribeActiveFirm = (onChange: () => void) => {
  window.addEventListener(ACTIVE_FIRM_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(ACTIVE_FIRM_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
};

export const readActiveFirm = (): string | null => {
  try { return window.localStorage.getItem(ACTIVE_FIRM_KEY); } catch { return null; }
};
/** Saved conversations must not be left for the next person on this device. */
export const clearChats = () => {
  try {
    for (const key of Object.keys(window.localStorage)) if (key.startsWith('coram.clerk')) window.localStorage.removeItem(key);
  } catch { /* storage unavailable */ }
};

export const writeActiveFirm = (id: string | null) => {
  if (!id) clearChats();
  try {
    if (id) window.localStorage.setItem(ACTIVE_FIRM_KEY, id);
    else window.localStorage.removeItem(ACTIVE_FIRM_KEY);
  } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(ACTIVE_FIRM_EVENT));
};

export const api = axios.create({ baseURL: process.env.NEXT_PUBLIC_API_URL || '/api', timeout: 30_000 });

// How many requests are in flight, for the progress bar at the top of the screen.
let inFlight = 0;
const busyListeners = new Set<() => void>();
const count = (by: number) => { inFlight = Math.max(0, inFlight + by); busyListeners.forEach((run) => run()); };
export const subscribeBusy = (run: () => void) => { busyListeners.add(run); return () => { busyListeners.delete(run); }; };
export const readBusy = () => inFlight > 0;
api.interceptors.request.use((config) => { count(1); return config; });
api.interceptors.response.use((response) => { count(-1); return response; }, (error) => { count(-1); return Promise.reject(error); });

api.interceptors.request.use(async (config) => {
  const { data: { session } } = await createClient().auth.getSession();
  if (session?.access_token) config.headers.Authorization = `Bearer ${session.access_token}`;
  const firmId = readActiveFirm();
  if (firmId) config.headers['X-Firm-Id'] = firmId;
  return config;
});

api.interceptors.response.use(undefined, async (error) => {
  if (error?.response?.status === 401) {
    // Clear the dead session first, or the auth page would bounce straight back.
    await createClient().auth.signOut({ scope: 'local' });
    clearChats();
    // A full load drops every cached record along with the dead session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/auth');
  }
  return Promise.reject(error);
});

type Filters = Record<string, string | number | undefined>;
const list = <R>(path: string) => async (filters: Filters = {}) => (await api.get<T.Page<R>>(path, { params: filters })).data;
const get = <R>(path: string) => async () => (await api.get<{ data: R }>(path)).data.data;
const post = (path: string, body?: unknown) => api.post<{ data: { id: string } }>(path, body);
const patch = (path: string, body: unknown) => api.patch(path, body);

export const firmsApi = {
  list: get<T.FirmRecord[]>('/firms'),
  create: (name: string) => post('/firms', { name }),
  update: (data: { name?: string; timezone?: string }) => patch('/firm', data),
};
export const membersApi = {
  list: get<T.MemberRecord[]>('/members'),
  update: (id: string, data: { role?: string; status?: string }) => patch(`/members/${id}`, data),
  invitations: get<T.InvitationRecord[]>('/members/invitations'),
  invite: (data: { email: string; role: string }) => post('/members/invitations', data),
  cancelInvitation: (id: string) => api.delete(`/members/invitations/${id}`),
};
export const invitationsApi = {
  mine: get<T.MyInvitation[]>('/invitations'),
  accept: async (id: string) => (await api.post<{ data: { firmId: string } }>(`/invitations/${id}/accept`)).data.data.firmId,
};
export const clientsApi = {
  list: list<T.ClientRecord>('/clients'),
  create: (data: T.ClientInput) => post('/clients', data),
  update: (id: string, data: Partial<T.ClientInput> & { archived?: boolean }) => patch(`/clients/${id}`, data),
};
export const mattersApi = {
  list: list<T.MatterListItem>('/matters'),
  types: get<T.MatterTypeRecord[]>('/matters/types'),
  get: (id: string) => get<T.MatterDetailRecord>(`/matters/${id}`)(),
  create: (data: T.MatterInput) => post('/matters', data),
  update: (id: string, data: T.MatterUpdateInput) => patch(`/matters/${id}`, data),
  addParty: (id: string, data: T.MatterPartyInput) => post(`/matters/${id}/parties`, data),
  setAccess: (id: string, membershipId: string, accessLevel: string | null) => api.put(`/matters/${id}/access`, { membershipId, accessLevel }),
};
export const workItemsApi = {
  list: list<T.WorkItemRecord>('/work-items'),
  create: (data: T.WorkItemInput) => post('/work-items', data),
  update: (id: string, data: T.WorkItemUpdateInput) => patch(`/work-items/${id}`, data),
};
export const tasksApi = {
  list: list<T.TaskRecord>('/tasks'),
  get: (id: string) => get<T.TaskRecord>(`/tasks/${id}`)(),
  create: (data: T.TaskInput) => post('/tasks', data),
  update: (id: string, data: T.TaskUpdateInput) => patch(`/tasks/${id}`, data),
};
export const diaryApi = {
  list: list<T.DiaryEventRecord>('/diary'),
  get: (id: string) => get<T.DiaryEventRecord>(`/diary/${id}`)(),
  create: (data: T.DiaryEventInput) => post('/diary', data),
  update: (id: string, data: T.DiaryEventUpdateInput) => patch(`/diary/${id}`, data),
  verify: (id: string, verificationNote: string) => post(`/diary/${id}/verify`, { verificationNote }),
  dispute: (id: string, disputeNote: string) => post(`/diary/${id}/dispute`, { disputeNote }),
  adjourn: (id: string, data: { startsAt: string; allDay: boolean; outcome: string; confirmed?: boolean; assignedToMembershipId?: string }) => post(`/diary/${id}/adjourn`, data),
  calendarFeed: get<{ token: string; rotatedAt: string }>('/diary/calendar-feed'),
  rotateCalendarFeed: async () => (await api.post<{ data: { token: string; rotatedAt: string } }>('/diary/calendar-feed/rotate')).data.data,
};
export const captureThreadsApi = {
  list: get<{ id: string; title: string; created_at: string; updated_at: string }[]>('/capture/threads'),
  create: async (title?: string) => (await api.post<{ data: { id: string; title: string; created_at: string; updated_at: string } }>('/capture/threads', { title })).data.data,
  get: (id: string) => get<{
    thread: { id: string; title: string; created_at: string; updated_at: string };
    messages: { id: string; role: 'user' | 'clerk'; content: string; steps?: string[]; proposals?: unknown[]; follow_ups?: string[]; created_at: string }[];
  }>(`/capture/threads/${id}`)(),
  remove: (id: string) => api.delete(`/capture/threads/${id}`),
};
