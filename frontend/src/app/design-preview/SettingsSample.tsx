'use client';

import { useState } from 'react';
import { SettingsView } from '@/components/SettingsView';
import type { MemberRecord, InvitationRecord } from '@/types/api';

const staff: MemberRecord[] = [
  { membership_id: '1', display_name: 'Ada Okafor', email: 'ada@example.com', role: 'principal', status: 'active', joined_at: '2025-01-12' },
  { membership_id: '2', display_name: 'Emeka Obi', email: 'emeka@example.com', role: 'clerk', status: 'active', joined_at: '2025-04-11' },
  { membership_id: '3', display_name: 'Bisi Cole', email: 'bisi@example.com', role: 'lawyer', status: 'suspended', joined_at: '2025-08-20' },
];

export function SettingsSample() {
  const [members, setMembers] = useState(staff);
  const [firm, setFirm] = useState({ name: 'Ade & Co. Chambers', timezone: 'Africa/Lagos' });
  const [invitations, setInvitations] = useState<InvitationRecord[]>([
    { id: '1', email: 'tunde@example.com', role: 'accounts', expires_at: '2027-01-20' },
  ]);

  return <SettingsView firm={firm} timezone={firm.timezone} principal membershipId="1"
    members={members} invitations={invitations} refresh={async () => {}}
    saveFirm={async data => setFirm(data)}
    saveName={async name => setMembers(list => list.map(item => item.membership_id === '1' ? { ...item, display_name: name } : item))}
    update={async (id, data) => setMembers(list => list.map(item => item.membership_id === id ? { ...item, ...data } as MemberRecord : item))}
    invite={async data => {
      const invitation = { ...data, role: data.role as InvitationRecord['role'], id: crypto.randomUUID(), expires_at: new Date(Date.now() + 7 * 86400000).toISOString() };
      setInvitations(list => [...list, invitation]);
    }}
    cancelInvitation={async id => setInvitations(list => list.filter(item => item.id !== id))}
  />;
}
