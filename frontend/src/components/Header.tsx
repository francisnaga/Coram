'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { User } from '@supabase/supabase-js';
import { ChevronRight, LogOut, Menu, Moon, Search, Sun } from 'lucide-react';
import { createClient } from '@/lib/supabase';
import { clearActiveFirmId } from '@/lib/activeFirm';
import { Button } from './ui/button';
import { useTheme } from './ThemeProvider';
import { CoramMark } from './brand/CoramLogo';
import { CommandPalette } from './CommandPalette';

const segmentLabels: Record<string, string> = {
  dashboard: 'Overview',
  clients: 'Clients',
  matters: 'Matters',
  'work-queue': 'Work Queue',
  tasks: 'Tasks',
  diary: 'Court Diary',
  documents: 'Documents',
  chat: 'Research AI',
  settings: 'Settings',
};

interface HeaderProps {
  onOpenMobileMenu: () => void;
}

export default function Header({ onOpenMobileMenu }: HeaderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    let mounted = true;
    let unsubscribe: (() => void) | undefined;

    try {
      const supabase = createClient();

      const getUser = async () => {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (mounted) setUser(session?.user ?? null);
      };
      void getUser();

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        if (mounted) setUser(session?.user ?? null);
      });
      unsubscribe = () => subscription.unsubscribe();
    } catch {
      // Ignore missing env during static checks
    }

    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, []);

  const handleLogout = async () => {
    try {
      await createClient().auth.signOut();
    } finally {
      clearActiveFirmId();
      queryClient.clear();
      router.replace('/auth');
      router.refresh();
    }
  };

  const segments = pathname.split('/').filter(Boolean);
  const crumbs = segments.map((segment, index) => {
    const href = `/${segments.slice(0, index + 1).join('/')}`;
    const label =
      segmentLabels[segment] ||
      (segment.length > 20 ? 'Matter detail' : segment.charAt(0).toUpperCase() + segment.slice(1));
    return { href, label, isLast: index === segments.length - 1 };
  });

  return (
    <>
      <header className="sticky top-0 z-40 flex h-16 w-full items-center justify-between gap-3 border-b border-border bg-background/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Open navigation menu"
            onClick={onOpenMobileMenu}
          >
            <Menu className="h-5 w-5" />
          </Button>

          <Link href="/dashboard" className="flex items-center gap-2 lg:hidden">
            <CoramMark className="h-5 w-5 text-foreground" />
            <span className="font-serif text-lg font-semibold text-foreground">Coram</span>
          </Link>

          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm lg:flex">
            {crumbs.map((crumb, index) => (
              <span key={crumb.href} className="flex min-w-0 items-center gap-1.5">
                {index > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />}
                {crumb.isLast ? (
                  <span className="truncate font-medium text-foreground">{crumb.label}</span>
                ) : (
                  <Link
                    href={crumb.href}
                    className="truncate text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {crumb.label}
                  </Link>
                )}
              </span>
            ))}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs text-muted-foreground shadow-xs transition-colors hover:border-brass/40 hover:text-foreground sm:inline-flex"
            aria-label="Open quick navigation"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Quick jump</span>
            <kbd className="ml-2 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
              ⌘K
            </kbd>
          </button>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => setPaletteOpen(true)}
            aria-label="Search and jump"
            className="sm:hidden"
          >
            <Search className="h-4 w-4" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>

          {user ? (
            <div className="flex items-center gap-2 border-l border-border pl-2.5">
              <span className="hidden max-w-[180px] truncate text-xs text-muted-foreground md:inline">
                {user.email}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleLogout}
                className="gap-1.5 text-muted-foreground hover:text-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            </div>
          ) : (
            <Button size="sm" asChild>
              <Link href="/auth">Sign in</Link>
            </Button>
          )}
        </div>
      </header>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </>
  );
}
