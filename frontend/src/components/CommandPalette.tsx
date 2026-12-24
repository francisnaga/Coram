'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  BriefcaseBusiness,
  CalendarDays,
  ClipboardList,
  FileText,
  LayoutDashboard,
  ListTodo,
  Moon,
  Search,
  Settings,
  Sun,
  Users,
} from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { mattersApi } from '@/lib/api';
import { useTheme } from './ThemeProvider';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const navItems = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard, group: 'Navigate' },
  { label: 'Matters', href: '/dashboard/matters', icon: BriefcaseBusiness, group: 'Navigate' },
  { label: 'Court Diary', href: '/dashboard/diary', icon: CalendarDays, group: 'Navigate' },
  { label: 'Work Queue', href: '/dashboard/work-queue', icon: ClipboardList, group: 'Navigate' },
  { label: 'Tasks', href: '/dashboard/tasks', icon: ListTodo, group: 'Navigate' },
  { label: 'Clients', href: '/dashboard/clients', icon: Users, group: 'Navigate' },
  { label: 'Documents', href: '/dashboard/documents', icon: FileText, group: 'Navigate' },
  { label: 'Settings', href: '/dashboard/settings', icon: Settings, group: 'Navigate' },
];

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const mattersQuery = useQuery({
    queryKey: ['matters', { limit: 20 }],
    queryFn: async () => (await mattersApi.list({ limit: 20 })).data.data,
    enabled: open,
    staleTime: 30_000,
  });

  const q = query.trim().toLowerCase();

  const filteredNav = useMemo(
    () => navItems.filter((item) => !q || item.label.toLowerCase().includes(q)),
    [q],
  );

  const filteredMatters = useMemo(
    () =>
      (mattersQuery.data ?? [])
        .filter(
          (matter) =>
            !q ||
            matter.reference.toLowerCase().includes(q) ||
            matter.title.toLowerCase().includes(q),
        )
        .slice(0, 6),
    [mattersQuery.data, q],
  );

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showClose={false} className="max-w-lg overflow-hidden p-0">
        <DialogTitle className="sr-only">Quick navigation</DialogTitle>
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Jump to a screen or matter reference..."
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {filteredNav.length > 0 && (
            <div className="mb-2">
              <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Navigation
              </p>
              <div className="space-y-0.5">
                {filteredNav.map((item) => (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => go(item.href)}
                    className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <item.icon className="h-4 w-4 text-muted-foreground" />
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredMatters.length > 0 && (
            <div className="mb-2 border-t border-border pt-2">
              <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Matters
              </p>
              <div className="space-y-0.5">
                {filteredMatters.map((matter) => (
                  <button
                    key={matter.id}
                    type="button"
                    onClick={() => go(`/dashboard/matters/${matter.id}`)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted"
                  >
                    <span className="min-w-0 truncate text-sm font-medium text-foreground">
                      {matter.title}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-medium text-brass">
                      {matter.reference}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-border pt-2">
            <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Preferences
            </p>
            <button
              type="button"
              onClick={() => {
                toggleTheme();
                onOpenChange(false);
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-muted-foreground" />
              ) : (
                <Moon className="h-4 w-4 text-muted-foreground" />
              )}
              Switch to {theme === 'dark' ? 'Parchment (light)' : 'Obsidian (dark)'} theme
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
