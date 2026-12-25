'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BriefcaseBusiness, CalendarDays, ClipboardList, FileText, LayoutDashboard, ListTodo, LogOut, Menu, Mic, Search, Settings, Users } from 'lucide-react';
import { Brand } from './Brand';
import { Modal } from './ui/dialog';
import { Input } from './ui/input';
import { Badge, Failed, Select } from './ui/kit';
import { firmsApi, readActiveFirm, subscribeActiveFirm, writeActiveFirm } from '@/lib/api';
import { createClient } from '@/lib/supabase';
import { roleLabels, useMatterOptions, WorkspaceContext } from '@/lib/workspace';
import { cn } from '@/lib/utils';

const navigation = [
  { name: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Capture', href: '/dashboard/capture', icon: Mic },
  { name: 'Work queue', href: '/dashboard/work-queue', icon: ClipboardList },
  { name: 'Matters', href: '/dashboard/matters', icon: BriefcaseBusiness },
  { name: 'Clients', href: '/dashboard/clients', icon: Users },
  { name: 'Diary', href: '/dashboard/diary', icon: CalendarDays },
  { name: 'Tasks', href: '/dashboard/tasks', icon: ListTodo },
  { name: 'Documents', href: '/dashboard/documents', icon: FileText },
  { name: 'Settings', href: '/dashboard/settings', icon: Settings },
];

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main">
      <ul className="space-y-1">
        {navigation.map((item) => {
          // Overview must match exactly, or it would be highlighted on every page.
          const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));
          return (
            <li key={item.href}>
              <Link href={item.href} onClick={onNavigate} aria-current={active ? 'page' : undefined}
                className={cn('flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium', active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                <item.icon className={cn('h-4 w-4', active && 'text-brass')} aria-hidden="true" />
                {item.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const tabs = [
  { name: 'Today', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Tasks', href: '/dashboard/tasks', icon: ListTodo },
  { name: 'Capture', href: '/dashboard/capture', icon: Mic },
  { name: 'Diary', href: '/dashboard/diary', icon: CalendarDays },
];

/** Phone navigation: the daily screens within thumb reach, capture in the middle. */
function TabBar({ onMore }: { onMore: () => void }) {
  const pathname = usePathname();
  const item = 'flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold';
  return (
    <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link key={tab.href} href={tab.href} aria-current={active ? 'page' : undefined} className={cn(item, active ? 'text-foreground' : 'text-muted-foreground')}>
            {tab.href === '/dashboard/capture'
              ? <span className="-mt-7 flex h-14 w-14 items-center justify-center rounded-full bg-ribbon text-white ring-4 ring-background"><tab.icon className="h-6 w-6" aria-hidden="true" /></span>
              : <span className={cn('flex h-7 w-12 items-center justify-center rounded-full', active && 'bg-muted')}><tab.icon className="h-5 w-5" aria-hidden="true" /></span>}
            {tab.name}
          </Link>
        );
      })}
      <button type="button" onClick={onMore} className={cn(item, 'text-muted-foreground')}>
        <span className="flex h-7 w-12 items-center justify-center"><Menu className="h-5 w-5" aria-hidden="true" /></span>
        More
      </button>
    </nav>
  );
}

/** Ctrl/⌘ K: jump to a page or matter. */
function Switcher({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const matters = useMatterOptions();
  const [term, setTerm] = useState('');
  const results = useMemo(() => {
    const all = [
      ...navigation.map((item) => ({ href: item.href, label: item.name })),
      ...(matters.data ?? []).map((matter) => ({ href: `/dashboard/matters/${matter.value}`, label: matter.label })),
    ];
    return all.filter((item) => item.label.toLowerCase().includes(term.toLowerCase())).slice(0, 10);
  }, [matters.data, term]);
  const open = (href: string) => { onClose(); router.push(href); };

  return (
    <Modal open onClose={onClose} title="Go to">
      <form onSubmit={(event) => { event.preventDefault(); if (results[0]) open(results[0].href); }}>
        <Input autoFocus value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Page or matter" aria-label="Search pages and matters" />
      </form>
      <ul className="mt-3">
        {results.map((item) => (
          <li key={item.href}>
            <button type="button" onClick={() => open(item.href)} className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted">{item.label}</button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const firms = useQuery({ queryKey: ['firms'], queryFn: firmsApi.list });
  // undefined on the server and during hydration: localStorage only exists in the browser.
  const selected = useSyncExternalStore(subscribeActiveFirm, readActiveFirm, () => undefined);
  const [menu, setMenu] = useState(false);
  const [switcher, setSwitcher] = useState(false);

  const list = firms.data;
  const firm = list?.find((item) => item.id === selected) ?? (list?.length === 1 ? list[0] : undefined);

  // Another tab changed the firm: start over so no records or open forms cross between firms.
  const mounted = useRef<string | null>(null);
  useEffect(() => {
    if (!selected) return;
    if (mounted.current && mounted.current !== selected) window.location.reload();
    mounted.current = selected;
  }, [selected]);

  useEffect(() => {
    if (selected === undefined || !list) return;
    if (!firm) router.replace('/workspace');
    else if (firm.id !== selected) writeActiveFirm(firm.id);
  }, [selected, list, firm, router]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSwitcher(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const signOut = async () => {
    await createClient().auth.signOut();
    writeActiveFirm(null);
    queryClient.clear();
    router.replace('/auth');
    router.refresh();
  };

  const switchFirm = (id: string) => {
    writeActiveFirm(id);
    // A full navigation guarantees nothing from the previous firm stays in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/dashboard');
  };

  if (firms.isError) return <main className="mx-auto max-w-md py-20"><Failed error={firms.error} retry={() => void firms.refetch()} /></main>;
  if (!firm || firm.id !== selected || !list) return <p role="status" className="p-8 text-sm text-muted-foreground">Opening your workspace…</p>;

  return (
    <WorkspaceContext.Provider value={{ firm, firms: list }}>
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col gap-6 border-r border-border bg-card p-4 lg:flex">
        <Link href="/dashboard" className="px-2"><Brand /></Link>
        <Nav />
      </aside>
      <div className="lg:pl-60">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-background px-3 sm:px-6">
          {list.length > 1 ? (
            <Select aria-label="Active firm" value={firm.id} onChange={(event) => switchFirm(event.target.value)} className="h-9 max-w-52">
              {list.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </Select>
          ) : (
            <p className="truncate text-sm font-semibold">{firm.name}</p>
          )}
          <span className="hidden sm:inline"><Badge>{roleLabels[firm.membership.role]}</Badge></span>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={() => setSwitcher(true)} aria-label="Search (Ctrl K)" className="rounded-md p-2 text-muted-foreground hover:bg-muted"><Search className="h-5 w-5" /></button>
            <button type="button" onClick={() => void signOut()} aria-label="Sign out" className="rounded-md p-2 text-muted-foreground hover:bg-muted"><LogOut className="h-5 w-5" /></button>
          </div>
        </header>
        <main id="content" className="mx-auto max-w-6xl space-y-5 px-4 pb-28 pt-5 sm:px-6 lg:pb-8">{children}</main>
      </div>
      <TabBar onMore={() => setMenu(true)} />
      {menu && (
        <Modal open onClose={() => setMenu(false)} title="Coram" description={`${firm.name} · ${roleLabels[firm.membership.role]}`}>
          <Nav onNavigate={() => setMenu(false)} />
        </Modal>
      )}
      {switcher && <Switcher onClose={() => setSwitcher(false)} />}
    </WorkspaceContext.Provider>
  );
}
