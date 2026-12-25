'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Brand } from '@/components/Brand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createClient } from '@/lib/supabase';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.updateUser({ password });
    if (error) {
      setError(`${error.message} Open the link from your email again, or request a new one.`);
      setBusy(false);
      return;
    }
    router.push('/workspace');
    router.refresh();
  };

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4">
        <Brand />
        <h1 className="font-serif text-3xl">Choose a new password</h1>
        <label htmlFor="password" className="block text-sm font-medium">New password</label>
        <Input id="password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} className="h-11" />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="h-11 w-full" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</Button>
      </form>
    </main>
  );
}
