export interface ClientRecord {
  id: string;
  firm_id: string;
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
    id: string;
    role: 'principal' | 'lawyer' | 'clerk' | 'administrator' | 'accounts';
    status: 'active';
  };
}


export type MatterStatus = 'open' | 'on_hold' | 'completed' | 'archived';
export type MatterPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface MatterTypeRecord {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
}

export interface MatterPartyRecord {
  id: string;
  party_name: string;
  party_type: 'individual' | 'organisation' | 'other';
  relationship_role: string;
  is_primary: boolean;
  client_id: string | null;
  clients?: {
    id: string;
    name: string;
    contact_info: string | null;
  } | null;
}

export interface MatterAssignmentRecord {
  id: string;
  membership_id: string;
  assignment_role: 'lead' | 'lawyer' | 'clerk' | 'administrator' | 'observer';
  access_level: 'read' | 'work' | 'manage';
  assigned_at: string;
  revoked_at: string | null;
}

export interface MatterActivityRecord {
  id: string;
  action: string;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface MatterListItem {
  id: string;
  reference: string;
  title: string;
  status: MatterStatus;
  priority: MatterPriority;
  opened_at: string;
  updated_at: string;
  matter_types: {
    name: string;
    slug: string;
  } | null;
  matter_parties: Array<{
    id: string;
    party_name: string;
    relationship_role: string;
    is_primary: boolean;
  }>;
}

export interface MatterDetailRecord extends Omit<MatterListItem, 'matter_parties' | 'matter_types'> {
  firm_id: string;
  description: string | null;
  closed_at: string | null;
  created_at: string;
  lead_membership_id: string;
  matter_types: (MatterTypeRecord & { sort_order?: number }) | null;
  matter_parties: MatterPartyRecord[];
  matter_assignments: MatterAssignmentRecord[];
  matter_activity: MatterActivityRecord[];
}

export interface MatterInput {
  title: string;
  matterTypeId: string;
  priority: MatterPriority;
  description?: string;
  clientId?: string;
}

export interface MatterUpdateInput {
  title?: string;
  matterTypeId?: string;
  priority?: MatterPriority;
  status?: MatterStatus;
  description?: string;
}

export interface MatterPartyInput {
  partyName: string;
  partyType: 'individual' | 'organisation' | 'other';
  relationshipRole: string;
  clientId?: string;
  isPrimary: boolean;
}
