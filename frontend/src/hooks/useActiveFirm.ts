'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { firmsApi } from '@/lib/api';
import { clearActiveFirmId, getActiveFirmId, setActiveFirmId } from '@/lib/activeFirm';
import type { FirmMemberRecord, FirmRecord } from '@/types/api';

export function useActiveFirm() {
  const queryClient = useQueryClient();
  const [selectedFirmId, setSelectedFirmId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedFirmId(getActiveFirmId());
  }, []);

  const firmsQuery = useQuery({
    queryKey: ['firms'],
    queryFn: async () => (await firmsApi.list()).data.data,
    staleTime: 60_000,
  });

  const firms = firmsQuery.data ?? [];
  const activeFirm: FirmRecord | undefined =
    firms.find((firm) => firm.id === selectedFirmId) ??
    (firms.length === 1 ? firms[0] : undefined);

  useEffect(() => {
    if (firms.length === 1 && selectedFirmId !== firms[0].id) {
      setActiveFirmId(firms[0].id);
      setSelectedFirmId(firms[0].id);
    }
  }, [firms, selectedFirmId]);

  const switchFirm = useCallback(
    (firmId: string) => {
      setActiveFirmId(firmId);
      setSelectedFirmId(firmId);
      queryClient.clear();
    },
    [queryClient],
  );

  const clearFirm = useCallback(() => {
    clearActiveFirmId();
    setSelectedFirmId(null);
    queryClient.clear();
  }, [queryClient]);

  return {
    firms,
    activeFirm,
    role: activeFirm?.membership.role,
    membershipId: activeFirm?.membership.id,
    isLoading: firmsQuery.isLoading,
    isError: firmsQuery.isError,
    error: firmsQuery.error,
    switchFirm,
    clearFirm,
    refetch: firmsQuery.refetch,
  };
}

export function useFirmMembers(enabled = true) {
  const activeFirmId = getActiveFirmId();
  return useQuery({
    queryKey: ['firm-members', activeFirmId],
    queryFn: async () => (await firmsApi.members()).data.data,
    enabled: Boolean(enabled && activeFirmId),
    staleTime: 60_000,
  });
}

export const formatMemberLabel = (
  member: FirmMemberRecord | undefined,
  currentMembershipId?: string,
): string => {
  if (!member) return 'Unassigned';
  const base = member.full_name || member.email || `${member.role.charAt(0).toUpperCase() + member.role.slice(1)} (${member.id.slice(0, 6)})`;
  return member.id === currentMembershipId ? `${base} (You)` : base;
};
