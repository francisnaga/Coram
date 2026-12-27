'use client';

import Link, { useLinkStatus } from 'next/link';
import { TabIcon, type TabIconName } from './TabIcon';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BriefcaseBusiness, CalendarDays, ClipboardList, LayoutDashboard, ListTodo, LogOut, Menu, Mic, Search, Settings, Users } from 'lucide-react';
import { Brand, Mark } from './Brand';
import { Modal } from './ui/dialog';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { Failed, Loading, Spinner, Select } from './ui/kit';
import { firmsApi, readBusy, subscribeBusy, readActiveFirm, subscribeActiveFirm, writeActiveFirm } from '@/lib/api';
import { createClient } from '@/lib/supabase';
import { roleLabels, useMatterOptions, WorkspaceContext } from '@/lib/workspace';
import { cn } from '@/lib/utils';

export const navigation = [
  { name: 'Today', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Clerk', href: '/dashboard/capture', icon: Mic },
  { name: 'Matters', href: '/dashboard/matters', icon: BriefcaseBusiness },
  { name: 'Diary', href: '/dashboard/diary', icon: CalendarDays },
  { name: 'Tasks', href: '/dashboard/tasks', icon: ListTodo },
  { name: 'Work queue', href: '/dashboard/work-queue', icon: ClipboardList },
  { name: 'Clients', href: '/dashboard/clients', icon: Users },
  { name: 'Settings', href: '/dashboard/settings', icon: Settings },
];

function NavIcon({ icon: Icon, className }: { icon: typeof Menu; className: string }) {
  const { pending } = useLinkStatus();
  if (pending) return <span className={cn('flex shrink-0 items-center justify-center', className)}><Spinner /></span>;
  return <Icon className={cn('shrink-0', className)} aria-hidden="true" />;
}

function ProgressBar() {
  const busy = useSyncExternalStore(subscribeBusy, readBusy, () => false);
  return busy ? <div role="progressbar" aria-label="Working" className="progress fixed inset-x-0 top-0 z-[300] h-0.5" /> : null;
}

type Route = { pathname: string; linkTo: (href: string) => string };

function Nav({ pathname, linkTo, onNavigate }: Route & { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main">
      <ul className="grid gap-1 max-lg:grid-cols-2">
        {navigation.map((item) => {
          const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));
          return (
            <li key={item.href}>
              <Link href={linkTo(item.href)} onClick={onNavigate} aria-current={active ? 'page' : undefined}
                className={cn('flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors lg:min-h-10', active ? 'bg-primary/10 font-semibold text-foreground [&_svg]:text-primary' : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground')}>
                <NavIcon icon={item.icon} className="size-[18px]" />
                {item.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const tabs: { name: string; href: string; icon: TabIconName }[] = [
  { name: 'Today', href: '/dashboard', icon: 'today' },
  { name: 'Matters', href: '/dashboard/matters', icon: 'matters' },
  { name: 'Clerk', href: '/dashboard/capture', icon: 'assistant' },
  { name: 'Diary', href: '/dashboard/diary', icon: 'diary' },
  { name: 'Tasks', href: '/dashboard/tasks', icon: 'tasks' },
];

function TabBar({ pathname, linkTo }: Route) {
  const [tapped, setTapped] = useState<{ href: string; from: string } | null>(null);
  if (tapped && tapped.from !== pathname) setTapped(null);
  const path = tapped?.from === pathname ? tapped.href : pathname;
  const current = tabs.findIndex((tab) => path === tab.href || (tab.href !== '/dashboard' && path.startsWith(`${tab.href}/`)));
  return (
    <div className="tabbar fixed inset-x-0 bottom-0 z-40 bg-background px-3 pb-[max(0.375rem,calc(env(safe-area-inset-bottom)-0.5rem))] pt-1.5 lg:hidden">
      {/* Content fades out as it scrolls under the bar. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-full h-6 bg-gradient-to-t from-background to-transparent" />
      <nav aria-label="Quick" className="relative mx-auto grid max-w-sm select-none grid-cols-5">
        {current >= 0 && (
          <span aria-hidden="true" className="tab-thumb pointer-events-none absolute inset-y-0 left-0 flex w-1/5 items-center justify-center" style={{ transform: `translateX(${current * 100}%)` }}>
            <span className="h-11 w-16 rounded-full bg-foreground/[0.08]" />
          </span>
        )}
        {tabs.map((tab, index) => {
          const active = index === current;
          return (
            <Link
              key={tab.href}
              href={linkTo(tab.href)}
              prefetch
              aria-label={tab.name}
              aria-current={active ? 'page' : undefined}
              onClick={(event) => {
                navigator.vibrate?.(8);
                // Tapping the page you are on goes back to the top.
                if (tab.href === pathname) { event.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
                setTapped({ href: tab.href, from: pathname });
              }}
              className={cn('group relative flex h-12 touch-manipulation items-center justify-center transition-colors [-webkit-touch-callout:none]', active ? 'text-foreground' : 'text-muted-foreground')}
            >
              <span className="transition-transform duration-150 ease-out group-active:scale-[0.82]">
                <TabIcon name={tab.icon} active={active} />
              </span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/** Ctrl/⌘ K: jump to a page or matter. */
function Switcher({ onClose }: { onClose: () => void }) {
  const matters = useMatterOptions();
  return <SearchDialog onClose={onClose} matters={matters.data} loading={matters.isPending} failed={matters.isError} />;
}

type SearchProps = {
  onClose: () => void;
  matters?: { value: string; label: string }[];
  loading?: boolean;
  failed?: boolean;
  linkTo?: Route['linkTo'];
};

function SearchDialog({ onClose, matters, loading, failed, linkTo = identity }: SearchProps) {
  const router = useRouter();
  const [term, setTerm] = useState('');
  const results = useMemo(() => {
    const all = [
      ...navigation.map((item) => ({ href: item.href, label: item.name })),
      ...(matters ?? []).map((matter) => ({ href: `/dashboard/matters/${matter.value}`, label: matter.label })),
    ];
    return all.filter((item) => item.label.toLowerCase().includes(term.trim().toLowerCase())).slice(0, 10);
  }, [matters, term]);
  const open = (href: string) => { onClose(); router.push(linkTo(href)); };

  return (
    <Modal open onClose={onClose} title="Go to">
      <form onSubmit={(event) => { event.preventDefault(); if (results[0]) open(results[0].href); }}>
        <Input autoFocus value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Page or matter" aria-label="Search pages and matters" />
      </form>
      {loading && <p role="status" className="mt-3 text-sm text-muted-foreground">Loading matters?</p>}
      {failed && <p role="alert" className="mt-3 text-sm text-warning">Matter search unavailable. You can still search pages.</p>}
      {!loading && !results.length && <p role="status" className="mt-4 text-sm text-muted-foreground">No matches. Try another name.</p>}
      <ul className="mt-3 divide-y">
        {results.map((item) => (
          <li key={item.href}>
            <button type="button" onClick={() => open(item.href)} className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm hover:bg-muted focus-visible:bg-muted">
              <span className="min-w-0 flex-1 wrap-anywhere">{item.label}</span>
              <span className="text-xs text-muted-foreground">{item.href.startsWith('/dashboard/matters/') ? 'Matter' : 'Page'}</span>
            </button>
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
  if (!firm || firm.id !== selected || !list) {
    return (
      <div className="lg:pl-56">
        <div className="flex h-12 items-center border-b border-border px-4"><div className="h-4 w-40 animate-pulse rounded bg-muted" /></div>
        <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6"><div className="h-9 w-32 animate-pulse rounded-md bg-muted" /><div className="mt-4"><Loading /></div></div>
      </div>
    );
  }


  return (
    <WorkspaceContext.Provider value={{ firm, firms: list }}>
      <WorkspaceFrame role={roleLabels[firm.membership.role]} signOut={signOut} firmControl={
        list.length > 1 ? (
          <Select aria-label="Active firm" value={firm.id} onChange={event => switchFirm(event.target.value)} className="max-w-60 text-sm">
            {list.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
        ) : <p className="truncate text-sm font-semibold">{firm.name}</p>
      }>
        {children}
      </WorkspaceFrame>
    </WorkspaceContext.Provider>
  );
}

const identity = (href: string) => href;

type FrameProps = {
  children: React.ReactNode;
  role: string;
  signOut?: () => void;
  firmControl: React.ReactNode;
  preview?: Route & { matters: SearchProps['matters'] };
};

export function WorkspaceFrame({ children, role, firmControl, signOut, preview }: FrameProps) {
  const pathname = usePathname();
  const route = preview ?? { pathname, linkTo: identity };
  const [menu, setMenu] = useState(false);
  const [switcher, setSwitcher] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSwitcher(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [leaving, setLeaving] = useState<'ask' | 'going' | null>(null);
  const exitButton = signOut && (
    <div>
      <Link href="/workspace" onClick={() => setMenu(false)} className="block rounded-md px-3 py-3 text-sm hover:bg-muted">Workspaces and invitations</Link>
      <button type="button" onClick={() => { setMenu(false); setLeaving('ask'); }} className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
      <LogOut className="size-4" />Sign out
      </button>
    </div>
  );

  return (
    <>
      <ProgressBar />
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col gap-5 border-r border-border overflow-y-auto bg-card p-3 lg:flex">
        <Link href={route.linkTo("/dashboard")} className="px-2 py-1"><Brand /></Link>
        <Nav {...route} />
        <div className="mt-auto border-t pt-3">
          <p className="px-3 py-2 text-xs font-medium text-muted-foreground">{role}</p>
          {exitButton}
        </div>
      </aside>
      <div className="lg:pl-56">
        <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur-md sm:px-6">
          <Mark className="size-7 shrink-0 text-primary lg:hidden" />
          {firmControl}
          <div className="ml-auto shrink-0">
            <button type="button" onClick={() => setSwitcher(true)} aria-label="Search (Ctrl K)" aria-haspopup="dialog"
              className="flex size-11 items-center justify-center gap-3 rounded-md text-sm text-muted-foreground hover:bg-muted hover:text-foreground sm:h-9 sm:w-auto sm:border sm:bg-card sm:px-3">
              <Search className="size-4" />
              <span className="hidden sm:inline">Search pages and matters</span>
              <kbd className="hidden rounded-sm border bg-background px-1.5 font-sans text-xs lg:inline">Ctrl K</kbd>
            </button>
          </div>
          <button type="button" aria-label="Menu" onClick={() => setMenu(true)} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-muted lg:hidden"><Menu className="size-5" /></button>
        </header>
        <main id="content" className="mx-auto max-w-5xl space-y-6 px-4 pb-24 pt-6 sm:px-6 lg:pb-10">{children}</main>
      </div>
      <TabBar {...route} />
      {menu && (
        <Modal open onClose={() => setMenu(false)} title="Menu" description={role}>
          <Nav {...route} onNavigate={() => setMenu(false)} />
          {exitButton}
        </Modal>
      )}
      {leaving && signOut && (
        <Modal open onClose={() => setLeaving(null)} title="Sign out?" description="You will need to sign in again to open your workspace.">
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={leaving === 'going'} onClick={() => setLeaving(null)}>Stay signed in</Button>
            <Button disabled={leaving === 'going'} onClick={() => { setLeaving('going'); signOut(); }}>{leaving === 'going' && <Spinner />}Sign out</Button>
          </div>
        </Modal>
      )}
      {switcher && (preview ? <SearchDialog {...preview} onClose={() => setSwitcher(false)} /> : <Switcher onClose={() => setSwitcher(false)} />)}
    </>
  );
}
