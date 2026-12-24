'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CoramLogo, CoramMark } from '@/components/brand/CoramLogo';
import { getErrorMessage } from '@/lib/errors';

type AuthMode = 'signin' | 'signup' | 'reset';

export default function AuthPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<AuthMode>('signin');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const router = useRouter();

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);
    setError(null);
    setNotice(null);

    try {
      const supabase = createClient();

      if (mode === 'signup') {
        const { error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpError) throw signUpError;
        setNotice(
          'Account created. Check your email inbox for a confirmation link if email verification is enabled.',
        );
      } else if (mode === 'reset') {
        const redirectTo =
          typeof window !== 'undefined' ? `${window.location.origin}/auth` : undefined;
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          redirectTo ? { redirectTo } : undefined,
        );
        if (resetError) throw resetError;
        setNotice(
          'If an account exists for that email address, a password reset link has been sent.',
        );
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
        router.push('/workspace');
        router.refresh();
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Authentication failed. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-12">
      {/* Architectural obsidian brand panel */}
      <aside className="hidden flex-col justify-between bg-[#0B111A] p-10 text-white lg:col-span-5 lg:flex">
        <Link href="/" className="inline-flex items-center gap-3 focus:outline-none">
          <CoramMark className="h-7 w-7 text-white" />
          <div className="flex flex-col leading-none">
            <span className="font-serif text-2xl font-semibold tracking-[-0.02em] text-white">
              Coram
            </span>
            <span className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.22em] text-[#9AA3B2]">
              Practice Operating System
            </span>
          </div>
        </Link>

        <div className="max-w-sm space-y-5">
          <blockquote className="font-serif text-3xl leading-snug font-medium tracking-[-0.015em] text-[#F4F1E9]">
            Important work becomes visible, assigned, traceable and less likely to be forgotten.
          </blockquote>
          <p className="text-sm leading-6 text-[#9AA3B2]">
            Firm-isolated matters, work queue triage, accountable tasks and verified court dates.
          </p>
        </div>

        <p className="text-xs text-[#6B7688]">
          Practice-management software — not a source of legal advice.
        </p>
      </aside>

      {/* Form panel */}
      <main className="flex flex-col items-center justify-center px-5 py-12 sm:px-8 lg:col-span-7">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center justify-between lg:justify-end">
            <Link href="/" className="lg:hidden">
              <CoramLogo markClassName="h-6 w-6" />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Home
            </Link>
          </div>

          <div className="rounded-2xl border border-border bg-card p-7 shadow-xs sm:p-9">
            <div className="space-y-2">
              <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground">
                {mode === 'signin'
                  ? 'Sign in to Coram'
                  : mode === 'signup'
                    ? 'Create your account'
                    : 'Reset password'}
              </h1>
              <p className="text-sm leading-6 text-muted-foreground">
                {mode === 'signin'
                  ? 'Enter your credentials to open your firm workspace.'
                  : mode === 'signup'
                    ? 'Set up your account to create or join a chambers workspace.'
                    : 'Enter your email address and we will send a password recovery link.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div className="space-y-2">
                <label htmlFor="auth-email" className="text-sm font-medium text-foreground">
                  Email address
                </label>
                <Input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder="counsel@chambers.ng"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  className="h-10"
                />
              </div>

              {mode !== 'reset' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="auth-password" className="text-sm font-medium text-foreground">
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <Input
                    id="auth-password"
                    type="password"
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    minLength={6}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    className="h-10"
                  />
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-lg border border-emerald-600/25 bg-emerald-500/10 px-3.5 py-3 text-sm text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-300"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{notice}</span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-destructive/25 bg-destructive/10 px-3.5 py-3 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <Button type="submit" className="h-10 w-full" disabled={isLoading}>
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Please wait…
                  </>
                ) : mode === 'signin' ? (
                  'Sign in'
                ) : mode === 'signup' ? (
                  'Create account'
                ) : (
                  'Send reset link'
                )}
              </Button>
            </form>

            <div className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
              {mode === 'signin' ? (
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="transition-colors hover:text-foreground"
                >
                  New to Coram?{' '}
                  <span className="font-semibold text-foreground underline underline-offset-4">
                    Create an account
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="transition-colors hover:text-foreground"
                >
                  Already have an account?{' '}
                  <span className="font-semibold text-foreground underline underline-offset-4">
                    Sign in
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
