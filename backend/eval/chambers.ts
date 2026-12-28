/** A made-up chambers served like Supabase, so the real Clerk route can run with no database. */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const FIRM = '11111111-1111-4111-8111-111111111111';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A Lagos calendar day, `offset` days from now. */
export const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Lagos' });
const at = (offset: number, time: string) => new Date(`${day(offset)}T${time}:00+01:00`).toISOString();

export const ADA = id(1);
export const BOLA = id(2);
export const CHIDI = id(3);

type Row = Record<string, unknown>;
const member = (membership_id: string, display_name: string, role: string) => ({ membership_id, display_name, role, status: 'active', email: `${display_name.split(' ')[0]!.toLowerCase()}@example.test` });
const matter = (n: number, reference: string, title: string, parties: string[], staff: [string, string][]) => ({
  id: id(100 + n), reference, title, status: 'open', priority: 'normal', description: '',
  matter_parties: parties.map((party_name) => ({ party_name, relationship_role: 'party' })),
  matter_assignments: staff.map(([membership_id, assignment_role]) => ({ membership_id, assignment_role, revoked_at: null })),
});
const task = (n: number, title: string, matterNo: number, who: string, due: number | null, priority = 'normal') => ({
  id: id(200 + n), title, status: 'open', priority, matter_id: id(100 + matterNo), assigned_to_membership_id: who,
  due_at: due === null ? null : at(due, '17:00'),
});
const event = (n: number, title: string, event_type: string, offset: number, time: string | null, location: string | null, matterNo: number, who: string) => ({
  id: id(300 + n), title, event_type, starts_at: at(offset, time ?? '00:00'), all_day: !time, location,
  matter_id: id(100 + matterNo), assigned_to_membership_id: who, status: 'scheduled', verification_status: 'unverified', description: null,
});

export const data = () => ({
  members: [member(ADA, 'Ada Okafor', 'principal'), member(BOLA, 'Bola Adeyemi', 'lawyer'), member(CHIDI, 'Chidi Nwosu', 'clerk')],
  matters: [
    matter(1, 'CH/2026/001', 'Okonkwo v. Zenith Haulage Ltd', ['Mrs Ifeoma Okonkwo', 'Zenith Haulage Ltd'], [[ADA, 'lead'], [BOLA, 'lawyer']]),
    matter(2, 'CH/2026/002', 'Obi tenancy recovery', ['Chief Emeka Obi', 'Mr Tunde Bakare'], [[ADA, 'lead']]),
    matter(3, 'CH/2026/003', 'Estate of Late Pa Obi (probate)', ['Mrs Ngozi Obi'], [[BOLA, 'lead']]),
    matter(4, 'CH/2026/004', 'Bello land dispute', ['Alhaji Musa Bello', 'Lekki Gardens Estate'], [[ADA, 'lead'], [BOLA, 'lawyer'], [CHIDI, 'clerk']]),
  ],
  clients: ['Mrs Ifeoma Okonkwo', 'Chief Emeka Obi', 'Mrs Ngozi Obi', 'Alhaji Musa Bello', 'Sunrise Foods Ltd']
    .map((name, i) => ({ id: id(400 + i), name, contact_info: i === 0 ? '0802 000 1111, ifeoma@example.test' : null, archived_at: null })),
  matter_types: ['Civil litigation', 'Property', 'Probate', 'Corporate'].map((name, i) => ({ id: id(500 + i), name, slug: name.toLowerCase().replace(/ /g, '-') })),
  tasks: [
    task(1, 'File statement of claim in Okonkwo', 1, BOLA, -3, 'high'),
    task(2, 'Serve notice to quit on Mr Bakare', 2, ADA, 2),
    task(3, 'Draft witness statement for Mrs Okonkwo', 1, BOLA, 5),
    task(4, 'Collect certified true copy in Bello', 4, CHIDI, null),
    task(5, 'Prepare probate forms', 3, BOLA, 10),
  ],
  diary_events: [
    event(1, 'Okonkwo v. Zenith: hearing', 'hearing', 3, '09:00', 'High Court Ikeja, Court 5', 1, BOLA),
    event(2, 'Obi tenancy: mention', 'hearing', 8, '09:00', 'Magistrate Court Yaba', 2, ADA),
    event(3, 'Client meeting with Alhaji Bello', 'meeting', 1, '14:00', 'Chambers', 4, ADA),
    event(4, 'File reply to counter-affidavit (Bello)', 'filing_deadline', 6, null, null, 4, BOLA),
    event(5, 'Probate hearing, Estate of Pa Obi', 'hearing', 20, '10:00', 'Probate Registry, Ikeja', 3, BOLA),
  ],
});

/** Just enough of PostgREST's filters for what the Clerk reads. */
const matches = (row: Row, key: string, rule: string) => {
  const [op, ...rest] = rule.split('.');
  const want = rest.join('.');
  const have = row[key];
  if (op === 'eq') return !(key in row) || String(have) === want;
  if (op === 'is') return have === null || have === undefined;
  if (op === 'in') return want.replace(/[()"]/g, '').split(',').includes(String(have));
  if (op === 'gte') return have !== null && Date.parse(String(have)) >= Date.parse(want);
  if (op === 'lte') return have !== null && Date.parse(String(have)) <= Date.parse(want);
  if (op === 'ilike') return String(have ?? '').toLowerCase().includes(want.replace(/[%*\\]/g, '').toLowerCase());
  return true;
};

/** Which write functions were called, for the tests. */
export const writes: string[] = [];

export const startChambers = async (): Promise<{ url: string; server: Server }> => {
  const tables = data() as unknown as Record<string, Row[]>;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const send = (value: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (url.pathname === '/auth/v1/user') return send({ id: id(900), aud: 'authenticated' });
    if (url.pathname === '/rest/v1/firm_memberships') return send([{ id: ADA, firm_id: FIRM, role: 'principal' }]);
    if (url.pathname === '/rest/v1/rpc/list_firm_members') return send(tables.members);
    if (/\/rpc\/(update|assign)_diary_event$/.test(url.pathname)) { writes.push(url.pathname.split('/').pop()!); return send(id(301)); }
    const rows = tables[url.pathname.replace('/rest/v1/', '')];
    if (!rows) return send({ message: 'not here' }, 404);
    const filters = [...url.searchParams].filter(([k]) => !['select', 'order', 'limit', 'offset', 'firm_id'].includes(k));
    send(rows.filter((row) => filters.every(([k, v]) => matches(row, k, v))));
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
};
