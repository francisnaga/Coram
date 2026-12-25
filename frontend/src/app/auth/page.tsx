'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Brand } from '@/components/Brand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createClient } from '@/lib/supabase';

type Mode = 'signin' | 'signup' | 'forgot';
const titles = { signin: 'Sign in', signup: 'Create your account', forgot: 'Reset your password' };

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const change = (next: Mode) => { setMode(next); setError(null); setNotice(null); };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { auth } = createClient();
      const origin = window.location.origin;
      if (mode === 'signin') {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.push('/workspace');
        router.refresh();
      } else if (mode === 'signup') {
        const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: `${origin}/workspace` } });
        if (error) throw error;
        if (data.session) router.push('/workspace');
        else setNotice('Check your email to confirm your account, then sign in.');
      } else {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/reset` });
        if (error) throw error;
        setNotice('If that address has an account, a reset link is on its way.');
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <Link href="/"><Brand /></Link>
        <h1 className="font-serif text-3xl">{titles[mode]}</h1>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="email" className="text-sm font-medium">Email</label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="h-11" />
          </div>
          {mode !== 'forgot' && (
            <div className="space-y-1.5">
              <label htmlFor="password" className="text-sm font-medium">Password</label>
              <Input id="password" type="password" required minLength={mode === 'signup' ? 8 : undefined}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} className="h-11" />
              {mode === 'signup' && <p className="text-xs text-muted-foreground">At least 8 characters.</p>}
            </div>
          )}
          {error && <p role="alert" className="rounded-lg border border-destructive/50 px-3 py-2 text-sm text-destructive">{error}</p>}
          {notice && <p role="status" className="rounded-lg border border-success/50 px-3 py-2 text-sm">{notice}</p>}
          <Button type="submit" className="h-11 w-full" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
          </Button>
        </form>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <Button variant="link" className="px-0" onClick={() => change(mode === 'signin' ? 'signup' : 'signin')}>
            {mode === 'signin' ? 'Create an account' : 'Back to sign in'}
          </Button>
          {mode === 'signin' && <Button variant="link" className="px-0" onClick={() => change('forgot')}>Forgot password?</Button>}
        </div>
      </div>
    </main>
  );
}
