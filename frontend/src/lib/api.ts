import axios from 'axios';
import { createClient } from './supabase';
import type {
  CaseInput,
  CaseRecord,
  ChatMessageRecord,
  ClientInput,
  ClientRecord,
  FirmRecord,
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
    membership: FirmRecord['membership'];
  };
}

export const firmsApi = {
  list: () => api.get<FirmListResponse>('/firms'),
  create: (name: string) =>
    api.post<FirmCreateResponse>('/firms', { name }),
};

export default api;
