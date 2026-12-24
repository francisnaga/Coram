import axios from 'axios';
import { createClient } from './supabase';
import { getActiveFirmId } from './activeFirm';
import type {
  ClientInput,
  ClientRecord,
  DiaryEventInput,
  DiaryEventRecord,
  DiaryEventUpdateInput,
  FirmMemberRecord,
  FirmRecord,
  FirmUpdateInput,
  MatterDetailRecord,
  MatterInput,
  MatterListItem,
  MatterPartyInput,
  MatterTypeRecord,
  MatterUpdateInput,
  TaskInput,
  TaskRecord,
  TaskUpdateInput,
  WorkItemInput,
  WorkItemRecord,
  WorkItemUpdateInput,
} from '@/types/api';

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || '/api',
});

api.interceptors.request.use(async (config) => {
  try {
    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session?.access_token) {
      config.headers.Authorization = `Bearer ${session.access_token}`;
    }
  } catch {
    // Allow unauthenticated or misconfigured error responses to surface cleanly
  }

  const activeFirmId = getActiveFirmId();
  if (activeFirmId) {
    config.headers['X-Firm-Id'] = activeFirmId;
  }

  return config;
});

export interface DataEnvelope<T> {
  data: T;
}

export const clientsApi = {
  list: (filters?: { search?: string; limit?: number; offset?: number }) =>
    api.get<DataEnvelope<ClientRecord[]>>('/clients', { params: filters }),
  get: (id: string) => api.get<DataEnvelope<ClientRecord>>(`/clients/${id}`),
  create: (data: ClientInput) => api.post<DataEnvelope<ClientRecord>>('/clients', data),
  update: (id: string, data: Partial<ClientInput>) =>
    api.patch<DataEnvelope<ClientRecord>>(`/clients/${id}`, data),
};

export interface FirmCreateResponse {
  data: {
    id: string;
    name: string;
    membership: Pick<FirmRecord['membership'], 'role' | 'status'>;
  };
}

export const firmsApi = {
  list: () => api.get<DataEnvelope<FirmRecord[]>>('/firms'),
  create: (name: string) => api.post<FirmCreateResponse>('/firms', { name }),
  members: () => api.get<DataEnvelope<FirmMemberRecord[]>>('/firms/members'),
  updateCurrent: (data: FirmUpdateInput) =>
    api.patch<DataEnvelope<Pick<FirmRecord, 'id' | 'name' | 'slug' | 'timezone' | 'status'>>>(
      '/firms/current',
      data,
    ),
};

export const mattersApi = {
  list: (filters?: { search?: string; status?: string; priority?: string; limit?: number; offset?: number }) =>
    api.get<DataEnvelope<MatterListItem[]>>('/matters', { params: filters }),
  types: () => api.get<DataEnvelope<MatterTypeRecord[]>>('/matters/types'),
  get: (id: string) => api.get<DataEnvelope<MatterDetailRecord>>(`/matters/${id}`),
  create: (data: MatterInput) => api.post<DataEnvelope<{ id: string }>>('/matters', data),
  update: (id: string, data: MatterUpdateInput) =>
    api.patch<DataEnvelope<{ id: string }>>(`/matters/${id}`, data),
  addParty: (id: string, data: MatterPartyInput) =>
    api.post<DataEnvelope<{ id: string }>>(`/matters/${id}/parties`, data),
};

export const workItemsApi = {
  list: (filters?: {
    search?: string;
    status?: string;
    priority?: string;
    sourceType?: string;
    matterId?: string;
    limit?: number;
    offset?: number;
  }) => api.get<DataEnvelope<WorkItemRecord[]>>('/work-items', { params: filters }),
  get: (id: string) => api.get<DataEnvelope<WorkItemRecord>>(`/work-items/${id}`),
  create: (data: WorkItemInput) => api.post<DataEnvelope<{ id: string }>>('/work-items', data),
  update: (id: string, data: WorkItemUpdateInput) =>
    api.patch<DataEnvelope<{ id: string }>>(`/work-items/${id}`, data),
};

export const tasksApi = {
  list: (filters?: {
    search?: string;
    status?: string;
    priority?: string;
    due?: string;
    matterId?: string;
    limit?: number;
    offset?: number;
  }) => api.get<DataEnvelope<TaskRecord[]>>('/tasks', { params: filters }),
  get: (id: string) => api.get<DataEnvelope<TaskRecord>>(`/tasks/${id}`),
  create: (data: TaskInput) => api.post<DataEnvelope<{ id: string }>>('/tasks', data),
  update: (id: string, data: TaskUpdateInput) =>
    api.patch<DataEnvelope<{ id: string }>>(`/tasks/${id}`, data),
};

export const diaryApi = {
  list: (filters?: {
    search?: string;
    eventType?: string;
    status?: string;
    verificationStatus?: string;
    matterId?: string;
    from?: string;
    to?: string;
    limit?: number;
    offset?: number;
  }) => api.get<DataEnvelope<DiaryEventRecord[]>>('/diary', { params: filters }),
  get: (id: string) => api.get<DataEnvelope<DiaryEventRecord>>(`/diary/${id}`),
  create: (data: DiaryEventInput) => api.post<DataEnvelope<{ id: string }>>('/diary', data),
  update: (id: string, data: DiaryEventUpdateInput) =>
    api.patch<DataEnvelope<{ id: string }>>(`/diary/${id}`, data),
  verify: (id: string, verificationNote: string) =>
    api.post<DataEnvelope<{ id: string }>>(`/diary/${id}/verify`, { verificationNote }),
  dispute: (id: string, disputeNote: string) =>
    api.post<DataEnvelope<{ id: string }>>(`/diary/${id}/dispute`, { disputeNote }),
};

export default api;
