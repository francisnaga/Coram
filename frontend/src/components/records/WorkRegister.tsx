'use client';

import { useDeferredValue, useState } from 'react';
import { Inbox, ListChecks, Plus, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Failed, Loading, LoadMore, Panel, Select, toOptions } from '@/components/ui/kit';
import { priorityLabels } from '@/lib/format';
import { useList } from '@/lib/workspace';
import type { Page } from '@/types/api';
import { taskStatusLabels } from './tasks';
import { sourceLabels, statusLabels } from './incoming';

type Filters = Record<string, string | number | undefined>;

export function WorkRegister<T>({ queue = false, sampleVersion, load, onCreate, children }: {
  queue?: boolean;
  sampleVersion?: string;
  load: (filters: Filters) => Promise<Page<T>>;
  onCreate?: () => void;
  children: (rows: T[]) => React.ReactNode;
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
  const [priority, setPriority] = useState('');
  const [extra, setExtra] = useState('');
  const term = useDeferredValue(search.trim());
  const closed = !queue && (status === 'cancelled' || status === 'completed');
  const list = useList([queue ? 'work-items' : 'tasks', sampleVersion ?? 'register'], load, {
    search: term || undefined, status: status || undefined, priority: priority || undefined,
    [queue ? 'sourceType' : 'due']: extra || undefined,
  });
  const loading = list.isLoading || list.isPlaceholderData || term !== search.trim();
  const filtered = Boolean(search || priority || extra || status !== 'active');
  const reset = () => { setSearch(''); setStatus('active'); setPriority(''); setExtra(''); };
  const Icon = queue ? Inbox : ListChecks;
  const title = queue ? 'Work queue' : 'Tasks';
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{sampleVersion ? 'Sample records · Changes reset on refresh' :
            queue ? 'Review incoming requests and turn them into assigned tasks.' : 'Track deadlines, ownership and progress across matters.'}</p>
        </div>
        {onCreate && <Button onClick={onCreate}><Plus />{queue ? 'Add item' : 'New task'}</Button>}
      </header>
      <Panel>
        <div className="grid grid-cols-2 gap-2 border-b p-4 max-[380px]:grid-cols-1 lg:grid-cols-[minmax(0,1fr)_repeat(2,9rem)_12rem]">
          <div className="relative max-lg:col-span-full">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search title" aria-label={'Search ' + title} className="pr-8 pl-9 sm:h-10" />
            {search && <button type="button" aria-label="Clear search" className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-md hover:bg-muted" onClick={() => setSearch('')}><X className="size-4" /></button>}
          </div>
          <Select aria-label="Status" className="sm:h-10" value={status} onChange={event => {
            const value = event.target.value;
            setStatus(value);
            if (!queue && ['', 'completed', 'cancelled'].includes(value)) setExtra('');
          }}>
            <option value="active">Active</option>
            {toOptions(queue ? statusLabels : taskStatusLabels).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            <option value="">All statuses</option>
          </Select>
          <Select aria-label="Priority" className="sm:h-10" value={priority} onChange={event => setPriority(event.target.value)}>
            <option value="">Any priority</option>
            {toOptions(priorityLabels).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </Select>
          <Select aria-label={queue ? 'Source' : 'Due date'} className="max-lg:col-span-full sm:h-10" disabled={closed} value={extra} onChange={event => {
            setExtra(event.target.value);
            if (!queue && !status && event.target.value) setStatus('active');
          }}>
            <option value="">{queue ? 'All sources' : 'Any due date'}</option>
            {toOptions(queue ? sourceLabels : { overdue: 'Overdue', upcoming: 'Upcoming', unscheduled: 'No due date' }).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </Select>
        </div>
        <div className="flex min-h-11 items-center justify-between gap-2 border-b bg-muted/40 px-4 text-xs font-medium text-muted-foreground">
          <span role="status" className="flex items-center gap-2"><Icon className="size-4" />
            {list.isError ? 'Unavailable' : loading ? 'Loading…' : list.total + (queue ? ' item' : ' task') + (list.total === 1 ? '' : 's')}
          </span>
          {filtered && <button type="button" onClick={reset} className="min-h-10 font-semibold text-foreground hover:underline">Reset filters</button>}
        </div>
        {list.isError ? <Failed error={list.error} retry={() => void list.refetch()} /> : loading ? <Loading /> :
          !list.rows.length ? (
            <div className="px-5 py-12 text-center">
              <Icon className="mx-auto mb-3 size-9 text-primary" />
              <h2 className="font-semibold">{filtered ? 'No matches' : queue ? 'Nothing waiting' : 'No active tasks'}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{filtered ? 'Try another title or reset the filters.' : queue ? 'Add a request, notice or client instruction.' : 'Create a task or review incoming work.'}</p>
            </div>
          ) : <>{children(list.rows)}<LoadMore {...list.more} /></>}
      </Panel>
    </>
  );
}
