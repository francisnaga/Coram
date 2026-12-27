'use client';

import { ClientDirectory } from '@/components/records/clients';
import { clientsApi } from '@/lib/api';
import { useWorkspace } from '@/lib/workspace';

export default function ClientsPage() {
  const { firm, timezone, role } = useWorkspace();
  return <ClientDirectory api={clientsApi} cacheKey={firm.id} timezone={timezone} canManage={['principal', 'lawyer', 'administrator', 'clerk'].includes(role)} />;
}
