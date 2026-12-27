import Link from 'next/link';
import { MatterDirectory, MatterHeading, ActivityTimeline } from '@/components/records/matters';
import { Panel } from '@/components/ui/kit';
import type { MatterListItem, MatterPriority, MatterStatus } from '@/types/api';

function sample(reference: string, title: string, type: string, party: string, status: MatterStatus, priority: MatterPriority, day: number): MatterListItem {
  return {
    id: reference, reference, title, status, priority,
    opened_at: '2026-12-10T12:00:00Z',
    updated_at: '2027-01-' + String(day).padStart(2, '0') + 'T09:00:00Z',
    matter_types: { name: type, slug: type.toLowerCase() },
    matter_parties: [{ id: reference + '-party', party_name: party, relationship_role: 'Client', is_primary: true }],
  };
}

export const samples = [
  sample('MAT-028', 'Okoro v. Vale', 'Litigation', 'Ada Okoro', 'open', 'urgent', 11),
  sample('MAT-031', 'Cedar Holdings lease review', 'Corporate', 'Cedar Holdings', 'open', 'normal', 10),
  sample('MAT-042', 'Adebayo Estate', 'Probate', 'Emeka Adebayo', 'on_hold', 'high', 8),
  sample('MAT-021', 'Harbour Estates purchase', 'Property', 'Harbour Estates', 'completed', 'normal', 6),
  sample('MAT-017', 'Adeyemi settlement', 'Litigation', 'Tola Adeyemi', 'archived', 'normal', 4),
];

const timezone = 'Africa/Lagos';
export function MatterSample({ pathname }: { pathname: string }) {
  const matter = samples.find(file => pathname === '/dashboard/matters/' + file.id);
  if (!matter) return (
    <MatterDirectory preview timezone={timezone} load={async (filters = {}) => {
      const status = filters.status;
      const term = String(filters.search ?? '').toLowerCase();
      const data = samples.filter(file =>
        (status === 'active' ? ['open', 'on_hold'].includes(file.status) : !status || file.status === status)
        && (file.title + ' ' + file.reference).toLowerCase().includes(term));
      return { data, page: { total: data.length, offset: 0, limit: 50 } };
    }} />
  );
  return (
    <>
      <nav className="text-sm text-muted-foreground">
        <Link className="hover:underline" href="/design-preview?page=%2Fdashboard%2Fmatters">Matters</Link> / {matter.reference}
      </nav>
      <MatterHeading matter={matter} />
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Panel title="File details">
          <dl className="grid grid-cols-2 gap-4 p-5 text-sm [&_dt]:text-xs [&_dt]:text-muted-foreground">
            <div><dt>Primary party</dt><dd>{matter.matter_parties[0].party_name}</dd></div>
            <div><dt>Lead</dt><dd>A. Bello</dd></div>
          </dl>
        </Panel>
        <Panel title="Recent activity">
          <ActivityTimeline timezone={timezone} entries={[
            { id: 'updated', summary: 'Matter details updated', created_at: matter.updated_at },
            { id: 'opened', summary: 'Matter opened', created_at: matter.opened_at },
          ]} />
        </Panel>
      </div>
    </>
  );
}
