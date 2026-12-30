// The website's only server code. It passes a request for a world on to a free AI
// model with the owner's OpenRouter key, and keeps nothing that people write.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getCache } from '@vercel/functions';
import { instructions, words } from '../brain/prompts.js';
import { account, ask, midnight, models, Sorry } from '../web/openrouter.js';

const TIME = 285_000; // Vercel stops a request after 300 seconds
const SHORT = '\n\nSomeone is watching this being written, so keep the whole answer under about 7,000 characters: 12 to 20 parts, and few extras.';
const file = (f) => readFile(path.join(import.meta.dirname, '../brain', f), 'utf8');
const system = instructions(await file('guide.md'), await file('example.json'));

// ---------- what may be asked ----------
// Visitors send what a world is made from, never the AI's instructions, so this
// can't be used as a free AI for other things.
const refuse = (code, message, more) => { throw new Sorry(message, { code, ...more }); };
async function read(request) {
  const raw = await request.text(), bad = () => refuse(400, 'That request could not be read.');
  if (raw.length > 4_000_000) refuse(413, 'That is too big.');
  let v; try { v = JSON.parse(raw); } catch { bad(); }
  const text = (s, most) => (typeof s !== 'string' || !s.trim() ? bad() : s.length > most ? refuse(413, `That is too long. Keep it under ${most.toLocaleString('en')} characters.`) : s);
  const t = v?.task ?? bad(), task = { kind: ['create', 'change', 'review'].includes(t.kind) ? t.kind : bad(), me: { skin: /^#[0-9a-f]{6}$/i.test(t.me?.skin) ? t.me.skin : undefined, hair: !!t.me?.hair, hairColor: !!t.me?.hairColor } };
  if (task.kind === 'create') task.said = text(t.said, 12_000);
  else {
    if (!Array.isArray(t.moment?.parts) || !Array.isArray(t.moment.shots) || JSON.stringify(t.moment).length > 150_000) bad();
    text(t.moment.said, 12_000); task.moment = t.moment;
  }
  if (task.kind === 'change') task.wish = text(t.wish, 4_000);
  if (t.answer !== undefined) {
    task.answer = text(t.answer, 200_000);
    task.wrong = Array.isArray(t.wrong) && t.wrong.length ? t.wrong.slice(0, 25).map((w) => String(w).slice(0, 400)) : bad();
  }
  const pictures = task.kind === 'review' && !task.answer ? v.pictures : [];
  if (!Array.isArray(pictures) || pictures.length > 8 || !pictures.every((p) => typeof p === 'string' && /^[A-Za-z0-9+/=]+$/.test(p))) bad();
  return { task, pictures, model: String(v.model ?? 'auto'), training: v.training === true };
}
function fromThisSite(request) {
  const origin = request.headers.get('origin'), from = request.headers.get('sec-fetch-site');
  return !!origin && URL.canParse(origin) && new URL(origin).host === request.headers.get('host') && (!from || from === 'same-origin');
}

// ---------- sharing fairly ----------
// Everyone shares the owner's daily requests, so each visitor gets a share. They
// are counted under a scrambled form of their address, forgotten after a day.
const here = new Map();
function visitor(request) {
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim(), home = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
  return createHash('sha256').update(`${midnight()} ${home} ${process.env.OPENROUTER_API_KEY}`).digest('hex').slice(0, 32);
}
async function count(who, by) {
  const shared = getCache({ namespace: 'visits' }), known = Number(await shared.get(who).catch(() => 0)) || 0;
  if (here.size > 5000) here.clear();
  // Nothing waits between reading and saving, so requests sent at the same moment all count.
  const n = Math.max(here.get(who) ?? 0, known) + by;
  here.set(who, n);
  await shared.set(who, n, { ttl: 86_400 }).catch(() => {});
  return n;
}

// ---------- answering ----------
// Logs never include an error's own message, in case it quotes what someone wrote.
const log = (e) => { if (e.owner) console.error(`Moment World: ${e.owner}`); else if (!(e instanceof Sorry)) console.error(`Moment World: ${e.name} ${e.stack?.split('\n').find((l) => l.trim().startsWith('at ')) ?? ''}`); };
const plain = (e) => (e instanceof Sorry ? { error: e.message, back: e.back, consent: e.consent } : { error: e.name === 'TimeoutError' ? 'The AI took too long this time. Try again, or describe a slightly simpler moment.' : 'Something went wrong. Try again in a minute.' });

export async function GET() {
  try {
    const [{ left }, list] = await Promise.all([account(), models()]);
    return Response.json({ open: left > 0, back: left > 0 ? null : midnight(), models: list.map(({ id, name, sees }) => ({ id, name, sees })) }, { headers: { 'cache-control': 'public, max-age=0, s-maxage=60' } });
  } catch (e) { log(e); return Response.json({ open: false, back: null, models: [] }, { headers: { 'cache-control': 'no-store' } }); }
}

export async function POST(request) {
  let job, who;
  try {
    if (!fromThisSite(request)) refuse(403, 'Not allowed.');
    job = await read(request);
    const { limit } = await account(), share = Number(process.env.REQUESTS_PER_VISITOR) || (limit >= 1000 ? 40 : 10);
    who = visitor(request);
    if ((await count(who, 1)) > share) { await count(who, -1); refuse(429, "You've used your share of today's free worlds.", { back: midnight() }); }
  } catch (e) { log(e); return Response.json(plain(e), { status: e instanceof Sorry ? e.code ?? 503 : 500, headers: { 'cache-control': 'no-store' } }); }

  const left = new AbortController(), signal = AbortSignal.any([request.signal, left.signal, AbortSignal.timeout(TIME)]), until = Date.now() + TIME, bytes = new TextEncoder();
  return new Response(new ReadableStream({
    async start(out) {
      const tell = (m) => { try { out.enqueue(bytes.encode(`${JSON.stringify(m)}\n`)); } catch { /* the visitor has gone */ } };
      const beat = setInterval(tell, 10_000, { alive: true });
      let sent = 0, any = false;
      try {
        await ask({
          ...job, system, prompt: `${words(job.task)}${job.task.kind === 'create' ? SHORT : ''}`, size: job.task.kind === 'create' ? 8000 : 3000, signal, until,
          onModel: (m, why) => tell({ model: m.name, why: why || undefined }),
          onText: (all) => {
            if (all.length < sent) { sent = 0; tell({ again: true }); }
            if (all.length > sent) { tell({ text: all.slice(sent) }); sent = all.length; any = true; }
          },
        });
        tell({ done: true });
      } catch (e) {
        if (e.name === 'AbortError') return; // the visitor stopped it
        if (!any) await count(who, -1); // nothing came back, so it doesn't cost them their share
        log(e); tell(plain(e));
      } finally { clearInterval(beat); try { out.close(); } catch { /* already closed */ } }
    },
    cancel: () => left.abort(),
  }), { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}
