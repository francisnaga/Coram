'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BriefcaseBusiness, CalendarDays, LayoutDashboard, ListTodo, LogOut, Menu, MessageCircle, Search, Settings, Users } from 'lucide-react';
import { useLinkStatus } from 'next/link';
import { Brand } from './Brand';
import { TabIcon, type TabIconName } from './TabIcon';
import { Modal } from './ui/dialog';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { Failed, Loading, Select, Spinner } from './ui/kit';
import { firmsApi, readActiveFirm, readBusy, subscribeActiveFirm, subscribeBusy, writeActiveFirm } from '@/lib/api';
import { createClient } from '@/lib/supabase';
import { roleLabels, useMatterOptions, WorkspaceContext } from '@/lib/workspace';
import { cn } from '@/lib/utils';

const navigation = [
  { name: 'Today', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Assistant', href: '/dashboard/capture', icon: MessageCircle },
  { name: 'Matters', href: '/dashboard/matters', icon: BriefcaseBusiness },
  { name: 'Diary', href: '/dashboard/diary', icon: CalendarDays },
  { name: 'Tasks', href: '/dashboard/tasks', icon: ListTodo },
  { name: 'Clients', href: '/dashboard/clients', icon: Users },
  { name: 'Settings', href: '/dashboard/settings', icon: Settings },
];

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main">
      <ul className="space-y-0.5">
        {navigation.map((item) => {
          const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));
          return (
            <li key={item.href}>
              <Link href={item.href} onClick={onNavigate} aria-current={active ? 'page' : undefined}
                className={cn('flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium', active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground')}>
                <NavIcon icon={item.icon} className="h-4 w-4" />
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
  { name: 'Assistant', href: '/dashboard/capture', icon: 'assistant' },
  { name: 'Diary', href: '/dashboard/diary', icon: 'diary' },
  { name: 'Tasks', href: '/dashboard/tasks', icon: 'tasks' },
];

/** Spins as soon as the link is tapped, so a slow page never looks like a dead button. */
function NavIcon({ icon: Icon, className }: { icon: typeof Menu; className: string }) {
  const { pending } = useLinkStatus();
  if (pending) return <span className={cn('flex shrink-0 items-center justify-center', className)}><Spinner /></span>;
  return <Icon className={cn('shrink-0', className)} aria-hidden="true" />;
}

function ProgressBar() {
  const busy = useSyncExternalStore(subscribeBusy, readBusy, () => false);
  return busy ? <div role="progressbar" aria-label="Working" className="progress fixed inset-x-0 top-0 z-[300] h-0.5" /> : null;
}

/** Icon bar on phones. The highlight slides the moment a tab is tapped, before the page loads. */
function TabBar() {
  const pathname = usePathname();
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
              href={tab.href}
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
  const [leaving, setLeaving] = useState<'ask' | 'going' | null>(null);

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

  const askSignOut = () => { setMenu(false); setLeaving('ask'); };
  const signOut = async () => {
    setLeaving('going');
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
  // The page's own shape while the firm loads, not a line of text on a blank screen.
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
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2">Skip to content</a>
      <ProgressBar />
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col gap-5 border-r border-border bg-background p-3 lg:flex">
        <Link href="/dashboard" className="px-2 py-1"><Brand /></Link>
        <Nav />
        <div className="mt-auto"><Link href="/workspace" className="block rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted">Workspaces and invitations</Link><button type="button" onClick={askSignOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted"><LogOut className="h-4 w-4" />Sign out</button></div>
      </aside>
      <div className="lg:pl-56">
        <header className="app-header sticky top-0 z-40 flex h-14 items-center gap-3 px-4 sm:px-6">
          {list.length > 1 ? (
            <Select aria-label="Active firm" value={firm.id} onChange={(event) => switchFirm(event.target.value)} className="h-8 max-w-52 text-sm">
              {list.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </Select>
          ) : (
            <p className="truncate text-sm font-medium">{firm.name}</p>
          )}
          <div className="ml-auto flex shrink-0 items-center rounded-full border border-foreground/10 bg-card/80 backdrop-blur-xl">
            <button type="button" onClick={() => setSwitcher(true)} aria-label="Search (Ctrl K)" className="flex h-11 w-11 items-center justify-center rounded-full transition-transform active:scale-90"><Search className="h-5 w-5" /></button>
            <button type="button" onClick={() => setMenu(true)} aria-label="Menu" className="flex h-11 w-11 items-center justify-center rounded-full transition-transform active:scale-90 lg:hidden"><Menu className="h-5 w-5" /></button>
          </div>
        </header>
        <main id="content" className="mx-auto max-w-5xl space-y-6 px-4 pb-24 pt-6 sm:px-6 lg:pb-10">{children}</main>
      </div>
      <TabBar />
      {menu && (
        <Modal open onClose={() => setMenu(false)} title="Menu" description={roleLabels[firm.membership.role]}>
          <ul className="space-y-1">
            {navigation.filter((item) => !tabs.some((tab) => tab.href === item.href)).map((item) => (
              <li key={item.href}>
                <Link href={item.href} onClick={() => setMenu(false)} className="flex h-14 items-center gap-3 rounded-xl px-3 text-base font-medium active:bg-muted">
                  <item.icon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  {item.name}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-4 border-t border-border pt-2"><Link href="/workspace" onClick={() => setMenu(false)} className="block rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted">Workspaces and invitations</Link><button type="button" onClick={askSignOut} className="flex h-14 w-full items-center gap-3 rounded-xl px-3 text-base text-destructive active:bg-muted"><LogOut className="h-5 w-5" />Sign out</button></div>
        </Modal>
      )}
      {leaving && (
        <Modal open onClose={() => setLeaving(null)} title="Sign out?" description="You will need your email and password to get back in.">
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setLeaving(null)} disabled={leaving === 'going'}>Stay signed in</Button>
            <Button onClick={() => void signOut()} disabled={leaving === 'going'}>{leaving === 'going' && <Spinner />}Sign out</Button>
          </div>
        </Modal>
      )}
      {switcher && <Switcher onClose={() => setSwitcher(false)} />}
    </WorkspaceContext.Provider>
  );
}
