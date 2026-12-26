/** Read-only Gmail search with the user's own short-lived access token. Nothing is stored. */
type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };
type Message = { snippet?: string; payload?: Part & { headers?: { name: string; value: string }[] } };

const API = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';

const plain = (part?: Part): string => {
  if (!part) return '';
  if (part.mimeType === 'text/plain' && part.body?.data) return Buffer.from(part.body.data, 'base64url').toString('utf8');
  return (part.parts ?? []).map(plain).filter(Boolean).join('\n');
};

export const searchMail = async (token: string, query: string): Promise<string> => {
  const headers = { authorization: `Bearer ${token}` };
  const get = async <T>(url: string) => {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(res.status === 401 ? 'The Gmail connection has expired. Ask the user to reconnect Gmail.' : 'Gmail did not respond.');
    return await res.json() as T;
  };
  const list = await get<{ messages?: { id: string }[] }>(`${API}?maxResults=8&q=${encodeURIComponent(query || 'newer_than:7d in:inbox')}`);
  const mail = await Promise.all((list.messages ?? []).map((m) => get<Message>(`${API}/${encodeURIComponent(m.id)}?format=full`)));
  return mail.map((m, i) => {
    const header = (name: string) => m.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? '';
    const body = (plain(m.payload) || m.snippet || '').replace(/\s+\n/g, '\n').slice(0, 1500);
    return `EMAIL ${i + 1}\nFrom: ${header('from')}\nDate: ${header('date')}\nSubject: ${header('subject')}\n${body}`;
  }).join('\n\n') || 'No emails matched.';
};
