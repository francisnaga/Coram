export interface ClientRecord {
  id: string;
  firm_id: string;
  name: string;
  contact_info: string | null;
  created_at: string;
  archived_at: string | null;
}

export interface ClientInput {
  name: string;
  contact_info?: string;
  confirmed?: boolean;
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
  matter_types: Omit<MatterTypeRecord, 'sort_order'> | null;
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


export type WorkItemSourceType =
  | 'new_client_request'
  | 'court_notice'
  | 'client_instruction'
  | 'incoming_document'
  | 'email'
  | 'approval_request'
  | 'other';

export type WorkItemStatus = 'new' | 'in_review' | 'waiting' | 'triaged' | 'dismissed';

export interface WorkItemRecord {
  id: string;
  source_type: WorkItemSourceType;
  title: string;
  description: string | null;
  status: WorkItemStatus;
  priority: MatterPriority;
  received_at: string;
  triaged_at: string | null;
  triage_note: string | null;
  assigned_to_membership_id: string | null;
  matter_id: string | null;
  matters?: {
    id: string;
    reference: string;
    title: string;
  } | null;
  tasks?: Array<{
    id: string;
    title: string;
    status: TaskStatus;
    priority: MatterPriority;
    due_at: string | null;
  }>;
}

export interface WorkItemInput {
  assignedToMembershipId?: string;
  sourceType: WorkItemSourceType;
  title: string;
  description?: string;
  priority: MatterPriority;
  matterId?: string;
}

export interface WorkItemUpdateInput {
  status?: WorkItemStatus;
  priority?: MatterPriority;
  matterId?: string;
  assignedToMembershipId?: string;
  triageNote?: string;
}

export type TaskStatus = 'open' | 'in_progress' | 'blocked' | 'completed' | 'cancelled';

export interface TaskRecord {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: MatterPriority;
  due_at: string | null;
  completed_at: string | null;
  assigned_to_membership_id: string;
  matter_id: string | null;
  source_work_item_id: string | null;
  matters?: {
    id: string;
    reference: string;
    title: string;
  } | null;
  work_items?: {
    id: string;
    title: string;
    source_type: WorkItemSourceType;
  } | null;
}

export interface TaskInput {
  title: string;
  description?: string;
  priority: MatterPriority;
  matterId?: string;
  dueAt?: string;
  assignedToMembershipId?: string;
  sourceWorkItemId?: string;
}

export interface TaskUpdateInput {
  status?: TaskStatus;
  title?: string;
  description?: string;
  priority?: MatterPriority;
  dueAt?: string | null;
  assignedToMembershipId?: string;
}


export type DiaryEventType = 'hearing' | 'filing_deadline' | 'appointment' | 'meeting' | 'follow_up' | 'other';
export type DiaryEventStatus = 'scheduled' | 'completed' | 'cancelled';
export type DiaryVerificationStatus = 'not_required' | 'unverified' | 'verified' | 'disputed';
export type DiarySourceType = 'court_notice' | 'court_portal' | 'email' | 'client_instruction' | 'manual' | 'other';

export interface DiaryEventActivityRecord {
  id: string;
  action: string;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface DiaryEventRecord {
  id: string;
  event_type: DiaryEventType;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  timezone: string;
  location: string | null;
  source_type: DiarySourceType;
  source_reference: string | null;
  source_note: string | null;
  status: DiaryEventStatus;
  verification_status: DiaryVerificationStatus;
  assigned_to_membership_id: string;
  created_by_membership_id: string;
  verified_by_membership_id: string | null;
  verified_at: string | null;
  verification_note: string | null;
  matter_id: string | null;
  matters?: {
    id: string;
    reference: string;
    title: string;
    matter_assignments?: Array<{
      membership_id: string;
      access_level: 'read' | 'work' | 'manage';
      revoked_at: string | null;
    }>;
  } | null;
  diary_event_activity?: DiaryEventActivityRecord[];
}

export interface DiaryEventInput {
  eventType: DiaryEventType;
  title: string;
  description?: string;
  startsAt: string;
  endsAt?: string;
  allDay: boolean;
  timezone?: string;
  location?: string;
  sourceType: DiarySourceType;
  sourceReference?: string;
  sourceNote?: string;
  matterId?: string;
  assignedToMembershipId?: string;
  confirmed?: boolean;
}

export interface DiaryEventUpdateInput {
  assignedToMembershipId?: string;
  confirmed?: boolean;
  status?: DiaryEventStatus;
  title?: string;
  description?: string;
  startsAt?: string;
  endsAt?: string | null;
  allDay?: boolean;
  location?: string;
  sourceReference?: string;
  sourceNote?: string;
}

export interface Page<T> {
  data: T[];
  page: { limit: number; offset: number; total: number };
}

export type Role = FirmRecord['membership']['role'];

export interface MemberRecord {
  membership_id: string;
  role: Role;
  status: 'active' | 'suspended' | 'revoked' | 'invited';
  email: string;
  display_name: string | null;
  joined_at: string | null;
}

export interface InvitationRecord {
  id: string;
  email: string;
  role: Role;
  expires_at: string;
}

export interface MyInvitation {
  id: string;
  firm_name: string;
  role: Role;
  expires_at: string;
}
