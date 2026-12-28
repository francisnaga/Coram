/** Start the real API against the made-up chambers. */
/// <reference path="../src/types/express.d.ts" />
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/createApp';
import { day, FIRM, startChambers } from './chambers';

export const start = async () => {
  process.env.NODE_ENV = 'test';
  delete process.env.ANTHROPIC_API_KEY;
  const chambers = await startChambers();
  process.env.SUPABASE_URL = chambers.url;
  process.env.SUPABASE_ANON_KEY = 'anon';
  const api = createApp().listen(0);
  const base = `http://127.0.0.1:${(api.address() as AddressInfo).port}/api/capture`;
  let call = 0;
  // A fresh address each time, so the app's own per-person limit does not interfere.
  const headers = () => ({ Authorization: 'Bearer good', 'X-Firm-Id': FIRM, 'X-Forwarded-For': `10.0.${call >> 8}.${call++ & 255}` });
  const weekday = new Date().toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Africa/Lagos' });
  const time = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' });
  return {
    say: (body: Record<string, unknown>) => fetch(base, {
      method: 'POST',
      headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ today: `${day(0)}T${time} (${weekday})`, ...body }),
    }),
    patch: (path: string, body: Record<string, unknown>) => fetch(base.replace('/api/capture', path), { method: 'PATCH', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    hear: (audio: Buffer, type: string) => fetch(`${base}/transcribe`, { method: 'POST', headers: { ...headers(), 'Content-Type': type }, body: new Uint8Array(audio) }),
    stop: () => { api.close(); chambers.server.close(); },
  };
};
