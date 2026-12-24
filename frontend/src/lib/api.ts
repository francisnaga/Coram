import axios from 'axios';
import { createClient } from './supabase';
import type {
  CaseInput,
  CaseRecord,
  ChatMessageRecord,
  ClientInput,
  ClientRecord,
  FirmRecord,
  MatterDetailRecord,
  MatterInput,
  MatterListItem,
  MatterPartyInput,
  MatterTypeRecord,
  MatterUpdateInput,
  WorkItemInput,
  WorkItemRecord,
  WorkItemUpdateInput,
  TaskInput,
  TaskRecord,
  TaskUpdateInput,
  DiaryEventInput,
  DiaryEventRecord,
  DiaryEventUpdateInput,
} from '@/types/api';

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api',
});

api.interceptors.request.use(async (config) => {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();

  if (session?.access_token) {
    config.headers.Authorization = `Bearer ${session.access_token}`;
  }

  if (typeof window !== 'undefined') {
    const activeFirmId = window.localStorage.getItem('chambers.activeFirmId');
    if (activeFirmId) config.headers['X-Firm-Id'] = activeFirmId;
  }

  return config;
});

export const useApi = () => api;

export const clientsApi = {
  list: () => api.get<ClientRecord[]>('/clients'),
  create: (data: ClientInput) => api.post<ClientRecord>('/clients', data),
  update: (id: string, data: Partial<ClientInput>) =>
    api.put<ClientRecord>(`/clients/${id}`, data),
  delete: (id: string) => api.delete<void>(`/clients/${id}`),
};

export const casesApi = {
  list: () => api.get<CaseRecord[]>('/cases'),
  create: (data: CaseInput) => api.post<CaseRecord>('/cases', data),
  update: (id: string, data: Partial<CaseInput>) =>
    api.put<CaseRecord>(`/cases/${id}`, data),
  delete: (id: string) => api.delete<void>(`/cases/${id}`),
};

export const chatApi = {
  sendMessage: (data: { message: string; caseId: string }) =>
    api.post('/chat', data),
  getHistory: (caseId: string) =>
    api.get<ChatMessageRecord[]>(`/chat/${caseId}`),
};

export interface FirmListResponse {
  data: FirmRecord[];
}

export interface FirmCreateResponse {
  data: {
    id: string;
    name: string;
    membership: Pick<FirmRecord['membership'], 'role' | 'status'>;
  };
}

export const firmsApi = {
  list: () => api.get<FirmListResponse>('/firms'),
  create: (name: string) =>
    api.post<FirmCreateResponse>('/firms', { name }),
};

export default api;


export interface MatterListResponse {
  data: MatterListItem[];
}

export interface MatterTypeListResponse {
  data: MatterTypeRecord[];
}

export interface MatterDetailResponse {
  data: MatterDetailRecord;
}

export const mattersApi = {
  list: (filters?: { search?: string; status?: string }) =>
    api.get<MatterListResponse>('/matters', { params: filters }),
  types: () => api.get<MatterTypeListResponse>('/matters/types'),
  get: (id: string) => api.get<MatterDetailResponse>('/matters/' + id),
  create: (data: MatterInput) => api.post<{ data: { id: string } }>('/matters', data),
  update: (id: string, data: MatterUpdateInput) =>
    api.patch<{ data: { id: string } }>('/matters/' + id, data),
  addParty: (id: string, data: MatterPartyInput) =>
    api.post<{ data: { id: string } }>('/matters/' + id + '/parties', data),
};


export interface WorkItemListResponse {
  data: WorkItemRecord[];
}

export interface WorkItemDetailResponse {
  data: WorkItemRecord;
}

export interface TaskListResponse {
  data: TaskRecord[];
}

export interface TaskDetailResponse {
  data: TaskRecord;
}

export const workItemsApi = {
  list: (filters?: { search?: string; status?: string; priority?: string; sourceType?: string }) =>
    api.get<WorkItemListResponse>('/work-items', { params: filters }),
  get: (id: string) => api.get<WorkItemDetailResponse>('/work-items/' + id),
  create: (data: WorkItemInput) =>
    api.post<{ data: { id: string } }>('/work-items', data),
  update: (id: string, data: WorkItemUpdateInput) =>
    api.patch<{ data: { id: string } }>('/work-items/' + id, data),
};

export const tasksApi = {
  list: (filters?: { search?: string; status?: string; priority?: string; due?: string }) =>
    api.get<TaskListResponse>('/tasks', { params: filters }),
  get: (id: string) => api.get<TaskDetailResponse>('/tasks/' + id),
  create: (data: TaskInput) =>
    api.post<{ data: { id: string } }>('/tasks', data),
  update: (id: string, data: TaskUpdateInput) =>
    api.patch<{ data: { id: string } }>('/tasks/' + id, data),
};


export interface DiaryEventListResponse {
  data: DiaryEventRecord[];
}

export interface DiaryEventDetailResponse {
  data: DiaryEventRecord;
}

export const diaryApi = {
  list: (filters?: { search?: string; eventType?: string; status?: string; verificationStatus?: string; from?: string; to?: string }) =>
    api.get<DiaryEventListResponse>('/diary', { params: filters }),
  get: (id: string) => api.get<DiaryEventDetailResponse>('/diary/' + id),
  create: (data: DiaryEventInput) =>
    api.post<{ data: { id: string } }>('/diary', data),
  update: (id: string, data: DiaryEventUpdateInput) =>
    api.patch<{ data: { id: string } }>('/diary/' + id, data),
  verify: (id: string, verificationNote: string) =>
    api.post<{ data: { id: string } }>('/diary/' + id + '/verify', { verificationNote }),
  dispute: (id: string, disputeNote: string) =>
    api.post<{ data: { id: string } }>('/diary/' + id + '/dispute', { disputeNote }),
};
