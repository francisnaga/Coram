'use client';

import { createContext, useContext } from 'react';
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { matterOptions } from './options';
import { DEFAULT_TIMEZONE } from './format';
import { membersApi } from './api';
import type { FirmRecord, MemberRecord, Page, Role } from '@/types/api';

type Workspace = { firm: FirmRecord; firms: FirmRecord[] };
export const WorkspaceContext = createContext<Workspace | null>(null);

export const roleLabels: Record<Role, string> = {
  principal: 'Principal', lawyer: 'Lawyer', clerk: 'Clerk', administrator: 'Administrator', accounts: 'Accounts',
};

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('useWorkspace must be used inside the dashboard');
  const { firm } = value;
  return {
    ...value,
    role: firm.membership.role,
    membershipId: firm.membership.id,
    timezone: firm.timezone || DEFAULT_TIMEZONE,
  };
}

export const memberName = (member: MemberRecord) => member.display_name || member.email;

export function useMembers() {
  const query = useQuery({ queryKey: ['members'], queryFn: membersApi.list });
  const members = query.data ?? [];
  const active = members.filter((member) => member.status === 'active');
  const name = (id: string | null | undefined) => {
    const found = members.find((member) => member.membership_id === id);
    return found ? memberName(found) : 'Unassigned';
  };
  const options = active.map((member) => ({ value: member.membership_id, label: memberName(member) }));
  /** Keeps the current assignee visible even when they are no longer active. */
  const optionsWith = (current: string | null | undefined, self: string) => {
    const list = options.length ? options : [{ value: self, label: 'Me' }];
    if (!current || list.some((option) => option.value === current)) return list;
    return [...list, { value: current, label: `${name(current)} (inactive)` }];
  };
  return { ...query, members, active, name, optionsWith };
}

export function useMatterOptions() {
  return useQuery({ queryKey: ['matters', 'options'], queryFn: matterOptions });
}

/** A paginated list with "show more". */
export function useList<T>(key: unknown[], fetcher: (filters: Record<string, string | number | undefined>) => Promise<Page<T>>, filters: Record<string, string | undefined> = {}) {
  const query = useInfiniteQuery({
    queryKey: [...key, filters],
    queryFn: ({ pageParam }) => fetcher({ ...filters, limit: 50, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.page.offset + last.data.length < last.page.total ? last.page.offset + last.data.length : undefined),
    placeholderData: keepPreviousData,
  });
  const rows = query.data?.pages.flatMap((page) => page.data) ?? [];
  const total = query.data?.pages[0]?.page.total ?? 0;
  return { ...query, rows, total, more: { hasNextPage: query.hasNextPage, isFetchingNextPage: query.isFetchingNextPage, fetchNextPage: query.fetchNextPage, shown: rows.length, total } };
}

/** Records reference each other, so after any change refetch whatever is on screen. */
export function useRefresh() {
  const client = useQueryClient();
  return () => client.invalidateQueries();
}
