// How the app on your own computer keeps moments and reaches Claude: through
// the small server in server/app.mjs. The website swaps this for web/backend.js.
export const web = false, who = 'Claude', deleted = 'Deleted. The files are still in moments/.deleted if you change your mind.';
export async function api(method, url, body) {
  const raw = body instanceof Blob, r = await fetch(url, { method, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Something went wrong.');
  return r.json();
}
// Reads updates line by line while Claude works, and returns the final result.
export async function live(url, body, hear) {
  let r;
  try { r = await fetch(url, { method: 'POST', body: JSON.stringify(body) }); } catch { throw new Error("The app's server isn't running. Start it again with: npm start"); }
  if (!r.ok) throw new Error((await r.json()).error);
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '', end = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    rest += value;
    const lines = rest.split('\n'); rest = lines.pop();
    for (const l of lines) { const m = JSON.parse(l); if (m.error) throw new Error(m.error); if (m.stopped) return null; if (m.done) end = m.done; else hear?.(m); }
  }
  if (!end) throw new Error('The connection to the app ended early.');
  return end;
}
export const pictureOf = (m) => m.picture && `/api/moments/${m.id}/picture?${m.picture}`;
export const voiceOf = (w) => `/api/moments/${w.id}/voice`;
export const saveFile = async (w) => { Object.assign(document.createElement('a'), { href: `/api/moments/${w.id}/file`, download: '' }).click(); };
// Only the website needs these.
export const promise = '', line = async () => '', foot = () => [], panel = () => [];
