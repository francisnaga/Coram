'use client';

import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { ChevronRight, FolderOpen, Plus, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge, Failed, Loading, LoadMore, Panel, Select, toOptions } from '@/components/ui/kit';
import { formatDate, formatDateTime, priorityLabels, priorityTone } from '@/lib/format';
import { matterStatusLabels } from '@/lib/matters';
import { useList } from '@/lib/workspace';
import type { mattersApi } from '@/lib/api';
import type { MatterActivityRecord, MatterListItem, MatterStatus } from '@/types/api';

export function MatterStatusBadge({ status }: { status: MatterStatus }) {
  return <Badge tone={status === 'open' ? 'success' : status === 'on_hold' ? 'warning' : 'neutral'}>{matterStatusLabels[status]}</Badge>;
}

export function MatterDirectory({ load, timezone, onCreate, preview = false }: {
  load: typeof mattersApi.list;
  timezone: string;
  onCreate?: () => void;
  preview?: boolean;
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const term = useDeferredValue(search.trim());
  const list = useList([preview ? 'sample-matters' : 'matters', 'list'], load, { search: term || undefined, status: status || undefined });
  const filtered = Boolean(term || status !== 'active');
  const loading = list.isLoading || list.isPlaceholderData || search.trim() !== term;

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Matters</h1>
          <p className="mt-1 text-sm text-muted-foreground">{preview ? 'Sample files · Read only' : 'Your accessible files, most recently updated first.'}</p>
        </div>
        {onCreate && <Button onClick={onCreate}><Plus />New matter</Button>}
      </header>
      <Panel>
        <div className="grid gap-3 border-b p-4 sm:grid-cols-[1fr_12rem]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search title or reference" aria-label="Search matters" className="px-10 sm:h-10" />
            {search && <button type="button" aria-label="Clear search" className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-md hover:bg-muted" onClick={() => setSearch('')}><X className="size-4" /></button>}
          </div>
          <Select aria-label="Matter status" className="sm:h-10" value={status} onChange={event => setStatus(event.target.value)}>
            <option value="active">Active matters</option>
            {toOptions(matterStatusLabels).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            <option value="">All statuses</option>
          </Select>
        </div>
        {list.isError ? <Failed error={list.error} retry={() => void list.refetch()} /> : loading ? <Loading /> : (
          <>
            <div role="status" className="flex items-center justify-between border-b bg-muted/40 px-4 py-3 text-xs font-medium text-muted-foreground">
              <span>{list.total} {list.total === 1 ? 'matter' : 'matters'}</span>
              {status === 'active' && <span>Open and on hold</span>}
            </div>
            {!list.rows.length ? (
              <div className="px-5 py-14 text-center">
                <FolderOpen className="mx-auto mb-4 size-9 text-primary" />
                <h2 className="font-semibold">{filtered ? 'No matching matters' : 'No active matters'}</h2>
                {filtered ? <Button variant="outline" className="mt-4" onClick={() => { setSearch(''); setStatus('active'); }}>Reset filters</Button> :
                  <p className="mt-1 text-sm text-muted-foreground">{onCreate ? 'Open a matter to get started.' : 'Ask a principal or lead lawyer for access.'}</p>}
              </div>
            ) : (
              <ul className="divide-y">
                {list.rows.map(matter => {
                  const path = '/dashboard/matters/' + matter.id;
                  const primary = matter.matter_parties.find(party => party.is_primary);
                  return (
                    <li key={matter.id}>
                      <Link href={preview ? '/design-preview?page=' + encodeURIComponent(path) : path}
                        className="group flex items-center gap-3 px-4 py-4 transition-colors hover:bg-muted/50 focus-visible:-outline-offset-2">
                        <span className="hidden size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary sm:grid"><FolderOpen className="size-5" /></span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium wrap-anywhere text-muted-foreground">{matter.reference}</span>
                            <MatterStatusBadge status={matter.status} />
                            {matter.priority !== 'normal' && <Badge tone={priorityTone[matter.priority]}>{priorityLabels[matter.priority]}</Badge>}
                          </div>
                          <h2 className="mt-1 font-semibold wrap-anywhere">{matter.title}</h2>
                          <p className="mt-1 text-xs wrap-anywhere text-muted-foreground">{[matter.matter_types?.name, primary?.party_name].filter(Boolean).join(' · ')}</p>
                        </div>
                        <span className="hidden text-xs text-muted-foreground md:block">Updated {formatDate(matter.updated_at, timezone)}</span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            <LoadMore {...list.more} />
          </>
        )}
      </Panel>
    </>
  );
}

export function MatterHeading({ matter, children }: {
  matter: Pick<MatterListItem, 'reference' | 'title' | 'status' | 'priority' | 'matter_types'>;
  children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 flex-1 basis-72">
        <h1 className="text-3xl font-bold tracking-tight wrap-anywhere">{matter.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <MatterStatusBadge status={matter.status} />
          <Badge tone={priorityTone[matter.priority]}>{priorityLabels[matter.priority]} priority</Badge>
          <span className="text-sm text-muted-foreground">{matter.matter_types?.name}</span>
        </div>
      </div>
      {children}
    </header>
  );
}

type Activity = Pick<MatterActivityRecord, 'id' | 'summary' | 'created_at'>;
export function ActivityTimeline({ entries, timezone }: { entries: Activity[]; timezone: string }) {
  if (!entries.length) return <p className="p-5 text-sm text-muted-foreground">No activity yet.</p>;
  return (
    <ol className="p-5">
      {entries.map(entry => (
        <li key={entry.id} className="relative border-l pl-5 text-sm last:border-transparent [&:not(:last-child)]:pb-6">
          <span className="absolute top-1 -left-[5px] size-[9px] rounded-full bg-primary ring-4 ring-card" />
          <p className="wrap-anywhere">{entry.summary}</p>
          <time dateTime={entry.created_at} className="mt-1 block text-xs text-muted-foreground">{formatDateTime(entry.created_at, timezone)}</time>
        </li>
      ))}
    </ol>
  );
}
