export interface ClientRecord {
  id: string;
  name: string;
  contact_info: string | null;
  created_at: string;
}

export interface ClientInput {
  name: string;
  contact_info?: string;
}

export interface CaseRecord {
  id: string;
  client_id: string;
  title: string;
  type: string;
  status: string;
  created_at: string;
  clients?: {
    name: string;
  } | null;
}

export interface CaseInput {
  client_id: string;
  title: string;
  type: string;
  status?: string;
}

export interface DocumentRecord {
  id: string;
  case_id: string | null;
  filename: string;
  file_url: string;
  uploaded_at: string;
}

export interface ChatMessageRecord {
  id: string;
  case_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface FirmRecord {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  status: 'active' | 'suspended' | 'archived';
  membership: {
    role: 'principal' | 'lawyer' | 'clerk' | 'administrator' | 'accounts';
    status: 'active';
  };
}
