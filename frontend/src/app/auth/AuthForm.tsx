'use client';

import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import Courthouse from '../courthouse';
import styles from './auth.module.css';
import { Brand } from '@/components/Brand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createClient } from '@/lib/supabase';

type Mode = 'signin' | 'signup' | 'forgot' | 'reset';
const titles = { signin: 'Sign in', signup: 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password' };
const descriptions = {
  signin: 'Enter your details to open your workspace.',
  signup: 'Use your work email so you can receive invitations from your firm.',
  forgot: 'Enter your account email and we will send a password reset link.',
  reset: 'Set a new password for your Coram account.',
};
const actions = { signin: 'Sign in', signup: 'Create account', forgot: 'Send reset link', reset: 'Save password' };
const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export default function AuthForm({ mode }: { mode: Mode }) {
  const [visible, setVisible] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!configured || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Authentication took too long. Check your connection and try again.')), 18000);
    });
    const waitFor = <T,>(request: Promise<T>) => Promise.race([request, timeout]);
    try {
      const { auth } = createClient();
      const origin = window.location.origin;
      if (mode === 'reset') {
        const { error } = await waitFor(auth.updateUser({ password }));
        if (error) throw error;
        window.location.replace('/workspace');
      } else if (mode === 'signin') {
        const { error } = await waitFor(auth.signInWithPassword({ email, password }));
        if (error) throw error;
        window.location.replace('/dashboard');
      } else if (mode === 'signup') {
        const { data, error } = await waitFor(auth.signUp({ email, password, options: { emailRedirectTo: `${origin}/workspace` } }));
        if (error) throw error;
        if (data.session) window.location.replace('/workspace');
        else setNotice('Check your email to confirm your account, then sign in.');
      } else {
        const { error } = await waitFor(auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/reset` }));
        if (error) throw error;
        setNotice('If that address has an account, a reset link is on its way.');
      }
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : '';
      setError(/failed to fetch|networkerror|timed out|timeout|aborted/i.test(message)
        ? 'Could not reach the sign-in service. Check your connection and try again.'
        : message || 'Something went wrong. Try again.');
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  };

  const newPassword = mode === 'signup' || mode === 'reset';
  return (
    <main className={styles.page}>
      <div className={mode === 'signin' || mode === 'signup' ? styles.panel + ' ' + styles.open : styles.panel}>
        <div className={styles.cover}>
          <Link href="/" aria-label="Coram home" className="inline-flex self-start"><Brand /></Link>
          <div className={styles.print}>
            <p className="text-[2.6rem] leading-[1.05] font-semibold tracking-tight">
              {mode === 'signup' ? <>One workspace.<br /><span className="text-primary">Your chambers.</span></> :
                <>Your day in<br />chambers,<br /><span className="text-primary">in order.</span></>}
            </p>
            <div className={styles.art}><Courthouse /></div>
          </div>
        </div>
        <section className={styles.form}>
          <h1 className="text-3xl sm:text-[2.125rem] font-semibold tracking-tight">{titles[mode]}</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{descriptions[mode]}</p>
          <form onSubmit={submit} className="mt-7 space-y-5">
            {mode !== 'reset' && (
              <div className="space-y-2">
                <label htmlFor="email" className="text-sm font-medium">Email address</label>
                <div className={styles.field}>
                  <Mail aria-hidden="true" />
                  <Input id="email" type="email" autoComplete="email" required placeholder="you@firm.com"
                    value={email} onChange={event => setEmail(event.target.value)} className="h-12 pl-11 sm:h-12" />
                </div>
              </div>
            )}
            {mode !== 'forgot' && (
              <div className="space-y-2">
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <label htmlFor="password" className="font-medium">{mode === 'reset' ? 'New password' : 'Password'}</label>
                  {mode === 'signin' && <Link href="/auth?mode=forgot" className="font-medium underline-offset-4 hover:underline">Forgot password?</Link>}
                </div>
                <div className={styles.field}>
                  <LockKeyhole aria-hidden="true" />
                  <Input id="password" type={visible ? 'text' : 'password'} required minLength={newPassword ? 8 : undefined}
                    autoComplete={newPassword ? 'new-password' : 'current-password'} aria-describedby={newPassword ? 'hint' : undefined}
                    value={password} onChange={event => setPassword(event.target.value)} className="h-12 pr-12 pl-11 sm:h-12" />
                  <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}
                    className="absolute inset-y-0 right-0 grid size-12 place-items-center rounded-md text-muted-foreground hover:text-foreground">
                    {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {newPassword && <p id="hint" className="text-xs text-muted-foreground">Use at least 8 characters.</p>}
              </div>
            )}
            {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
            {notice && <p role="status" className="rounded-md border border-success/30 bg-success/5 p-3 text-sm text-success">{notice}</p>}
            {!configured && <p role="status" className="rounded-md bg-muted p-3 text-sm text-muted-foreground">Authentication is unavailable in this environment. You can preview the forms only.</p>}
            <Button type="submit" className={styles.submit} disabled={busy || !configured}>
              {busy ? <><LoaderCircle className="animate-spin" />{mode === 'signin' ? 'Signing in...' : 'Please wait...'}</> : <>{actions[mode]} <ArrowRight /></>}
            </Button>
          </form>
          <div className="mt-6 border-t pt-5 text-center text-sm text-muted-foreground">
            {mode === 'signin' ? <>New to Coram? <Link className="font-semibold text-foreground hover:underline" href="/auth?mode=signup">Create an account</Link></> :
              <Link className="font-semibold text-foreground hover:underline" href={mode === 'reset' ? '/auth?mode=forgot' : '/auth'}>
                {mode === 'reset' ? 'Request a new reset link' : 'Back to sign in'}
              </Link>}
          </div>
        </section>
      </div>
    </main>
  );
}
