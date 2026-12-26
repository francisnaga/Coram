/**
 * Read-only Gmail and Google Calendar entries from the browser (Google Identity Services).
 * The token lasts about an hour, stays in this tab, and is never stored on the server.
 */
export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '';
const KEY = 'coram.google';
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.events';

type TokenResponse = { access_token?: string; expires_in?: number; error?: string };
type Gis = { accounts: { oauth2: {
  initTokenClient(config: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: () => void }): { requestAccessToken(): void };
  revoke(token: string): void;
} } };
const gis = () => (window as unknown as { google?: Gis }).google;

export const googleToken = (): string | null => {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as { token: string; until: number } | null;
    return saved && saved.until > Date.now() ? saved.token : null;
  } catch { return null; }
};

/** Call early, so the sign-in window can open straight from the user's tap. */
export const loadGoogle = () => new Promise<void>((resolve, reject) => {
  if (gis()) return resolve();
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.onload = () => resolve();
  script.onerror = () => reject(new Error('Could not reach Google. Check your connection.'));
  document.head.appendChild(script);
});

export const connectGoogle = () => new Promise<string>((resolve, reject) => {
  const g = gis();
  if (!g) return reject(new Error('Google is still loading. Try again in a moment.'));
  g.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: SCOPE,
    callback: (r) => {
      if (!r.access_token) return reject(new Error('Gmail was not connected.'));
      try { window.sessionStorage.setItem(KEY, JSON.stringify({ token: r.access_token, until: Date.now() + ((r.expires_in ?? 3600) - 60) * 1000 })); } catch { /* this visit only */ }
      resolve(r.access_token);
    },
    error_callback: () => reject(new Error('Gmail was not connected.')),
  }).requestAccessToken();
});

export const disconnectGoogle = () => {
  const token = googleToken();
  if (token) gis()?.accounts.oauth2.revoke(token);
  try { window.sessionStorage.removeItem(KEY); } catch { /* ignore */ }
};

export async function addToGoogleCalendar(event: { title: string; start: string; allDay: boolean; location?: string; description?: string }) {
  const token = googleToken();
  if (!token) throw new Error('Connect Google again from the + button.');
  const day = (plus: number) => new Date(Date.parse(event.start) + plus * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Lagos' });
  const reply = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      summary: event.title,
      location: event.location,
      description: event.description,
      start: event.allDay ? { date: day(0) } : { dateTime: event.start },
      end: event.allDay ? { date: day(1) } : { dateTime: new Date(Date.parse(event.start) + 3_600_000).toISOString() },
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 1440 }, { method: 'popup', minutes: 120 }] },
    }),
  });
  if (!reply.ok) throw new Error('Google Calendar refused. Connect Google again and allow the calendar.');
}
