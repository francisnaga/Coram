'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeftRight,
  BriefcaseBusiness,
  CalendarDays,
  ClipboardList,
  FileText,
  LayoutDashboard,
  ListTodo,
  Settings,
  Sparkles,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { CoramLogo } from './brand/CoramLogo';
import { useActiveFirm } from '@/hooks/useActiveFirm';
import { roleLabels } from '@/lib/format';

const practiceNav = [
  { name: 'Overview', href: '/dashboard', icon: LayoutDashboard, exact: true },
  { name: 'Matters', href: '/dashboard/matters', icon: BriefcaseBusiness },
  { name: 'Court Diary', href: '/dashboard/diary', icon: CalendarDays },
  { name: 'Work Queue', href: '/dashboard/work-queue', icon: ClipboardList },
  { name: 'Tasks', href: '/dashboard/tasks', icon: ListTodo },
  { name: 'Clients', href: '/dashboard/clients', icon: Users },
];

const moduleNav = [
  { name: 'Documents', href: '/dashboard/documents', icon: FileText, muted: true },
  { name: 'Research AI', href: '/dashboard/chat', icon: Sparkles, muted: true },
];

interface SidebarProps {
  onNavigate?: () => void;
}

export function Sidebar({ onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const { activeFirm, firms } = useActiveFirm();

  const isRouteActive = (href: string, exact?: boolean) => {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="flex h-full grow flex-col overflow-y-auto border-r border-border bg-card px-4 pb-5">
      <div className="flex h-16 shrink-0 items-center px-2">
        <Link href="/dashboard" onClick={onNavigate} className="focus:outline-none">
          <CoramLogo markClassName="h-6 w-6" />
        </Link>
      </div>

      {/* Active firm badge */}
      <div className="mb-5 px-1">
        <Link
          href="/workspace"
          onClick={onNavigate}
          className="group flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5 transition-colors hover:border-brass/40 hover:bg-muted/70"
        >
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">
              {activeFirm?.name || 'Select workspace'}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {activeFirm ? roleLabels[activeFirm.membership.role] : 'No active firm'}
              {firms.length > 1 ? ` · ${firms.length} firms` : ''}
            </p>
          </div>
          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
        </Link>
      </div>

      <nav className="flex flex-1 flex-col gap-6" aria-label="Main navigation">
        <div>
          <p className="mb-2 px-3 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Practice
          </p>
          <ul role="list" className="space-y-0.5">
            {practiceNav.map((item) => {
              const active = isRouteActive(item.href, item.exact);
              return (
                <li key={item.name}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <item.icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        active
                          ? 'text-primary-foreground'
                          : 'text-muted-foreground group-hover:text-foreground',
                      )}
                      aria-hidden="true"
                    />
                    {item.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <p className="mb-2 px-3 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Planned Modules
          </p>
          <ul role="list" className="space-y-0.5">
            {moduleNav.map((item) => {
              const active = isRouteActive(item.href);
              return (
                <li key={item.name}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'group flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                      active
                        ? 'bg-secondary text-foreground'
                        : 'text-muted-foreground/80 hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <span className="flex items-center gap-3">
                      <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {item.name}
                    </span>
                    <span className="rounded border border-border px-1.5 py-0.5 text-[9.5px] font-medium uppercase tracking-wider text-muted-foreground">
                      Soon
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="mt-auto border-t border-border pt-4">
          <Link
            href="/dashboard/settings"
            onClick={onNavigate}
            aria-current={isRouteActive('/dashboard/settings') ? 'page' : undefined}
            className={cn(
              'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              isRouteActive('/dashboard/settings')
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            Settings
          </Link>
        </div>
      </nav>
    </div>
  );
}
