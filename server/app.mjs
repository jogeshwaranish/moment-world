// The app: a small server only this computer can reach. Moments are plain files
// in moments/, so they are easy to back up, move or delete.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, readdir, rename, stat, rm } from 'node:fs/promises';
import path from 'node:path';
import { ask } from './claude.mjs';
import { pack } from './pack.mjs';
import { director } from '../brain/director.js';
import { START, slug, fold } from '../brain/rules.js';
import { single } from '../brain/single.js';

const root = path.join(import.meta.dirname, '..');
const DIR = process.env.MOMENTS_DIR ?? path.join(root, 'moments');
const PORT = Number(process.env.PORT ?? 4747), HOST = '127.0.0.1';
const DRAFTS = path.join(DIR, '.recordings'), TRASH = path.join(DIR, '.deleted'), ME = path.join(DIR, 'me.json');

const brain = path.join(root, 'brain'), text = (f) => readFile(path.join(brain, f), 'utf8');
const { create, change, review } = director({ ask, guide: await text('guide.md'), example: await text('example.json'), who: 'Claude' });

await mkdir(DRAFTS, { recursive: true });
// Recordings that never became a moment are cleared after a day.
for (const f of await readdir(DRAFTS)) { const p = path.join(DRAFTS, f); if (Date.now() - (await stat(p)).mtimeMs > 864e5) await rm(p); }

const json = async (p, otherwise) => { try { return JSON.parse(await readFile(p, 'utf8')); } catch (e) { if (otherwise !== undefined && e.code === 'ENOENT') return otherwise; throw e; } };
// Write next to the file, then swap, so a crash can't leave half a file.
const save = async (p, v) => { await writeFile(p + '.new', typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v, null, 1)); await rename(p + '.new', p); };
const me = async () => { const m = await json(ME, {}); return { ...START, ...m, look: { ...START.look, ...m.look }, volume: { ...START.volume, ...m.volume } }; };
class Oops extends Error { constructor(code, message) { super(message); this.code = code; } }
const place = (id) => { if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(id)) throw new Oops(404, 'No such moment.'); const p = path.join(DIR, id); if (!existsSync(path.join(p, 'moment.json'))) throw new Oops(404, 'No such moment.'); return p; };

async function whole(id) {
  const p = place(id);
  const history = existsSync(path.join(p, 'history')) ? (await readdir(path.join(p, 'history'))).length : 0;
  return { id, moment: await json(path.join(p, 'moment.json')), settings: await json(path.join(p, 'settings.json'), {}), voice: existsSync(path.join(p, 'voice.webm')), history };
}
async function shelf() {
  const list = [];
  for (const d of await readdir(DIR, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith('.')) continue;
    const p = path.join(DIR, d.name);
    try { const m = await json(path.join(p, 'moment.json')), pic = path.join(p, 'picture.jpg'); list.push({ id: d.name, title: m.title, made: m.made ?? '', picture: existsSync(pic) ? Math.round((await stat(pic)).mtimeMs) : 0 }); } catch { /* a folder that isn't a moment */ }
  }
  return list.sort((a, b) => b.made.localeCompare(a.made));
}
async function keep(id, moment) {
  const p = place(id), h = path.join(p, 'history');
  await mkdir(h, { recursive: true });
  const n = (await readdir(h)).length + 1;
  await save(path.join(h, `${String(n).padStart(4, '0')}.json`), await readFile(path.join(p, 'moment.json')));
  await save(path.join(p, 'moment.json'), moment);
}

async function settle(id) {
  const p = place(id), m = await json(path.join(p, 'moment.json')), s = await json(path.join(p, 'settings.json'), {});
  if (!Object.keys(s).length) return m;
  fold(m, s);
  await save(path.join(p, 'moment.json'), m);
  await save(path.join(p, 'settings.json'), {});
  return m;
}

function transcribe(sound) {
  return new Promise((done, fail) => {
    const wav = spawn('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-ar', '16000', '-ac', '1', '-f', 's16le', 'pipe:1']);
    const words = spawn('uv', ['run', '--no-project', '--with', 'faster-whisper', 'python', '-I', path.join(import.meta.dirname, 'listen.py')], { env: { ...process.env, HF_HUB_OFFLINE: '1' } });
    let text = '', err = '';
    for (const p of [wav, words]) { p.on('error', (e) => fail(new Oops(500, e.code === 'ENOENT' ? `Speech to text needs "${p.spawnfile}", which isn't installed.` : e.message))); p.stderr.on('data', (d) => { err = (err + d).slice(-600); }); }
    wav.stdout.pipe(words.stdin).on('error', () => {});
    wav.stdin.on('error', () => {}); wav.stdin.end(sound);
    words.stdout.on('data', (d) => { text += d; });
    words.on('close', (c) => (c ? fail(new Oops(500, `I couldn't turn the recording into text. ${err.trim().split('\n').pop()}`)) : done(text.trim())));
  });
}

const body = (req, max) => new Promise((done, fail) => { const all = []; let n = 0; req.on('data', (d) => { if ((n += d.length) > max) { fail(new Oops(413, 'That is too big.')); req.destroy(); } else all.push(d); }).on('end', () => done(Buffer.concat(all))).on('error', fail); });
const words = async (req, max = 2e6) => { try { return JSON.parse((await body(req, max)).toString() || '{}'); } catch (e) { throw e instanceof Oops ? e : new Oops(400, 'That request could not be read.'); } };

let files = await pack(), job = null;
// Long work with Claude: one job at a time, each update on its own line.
async function work(res, run) {
  if (job) throw new Oops(409, 'Claude is still working on something. Wait for it to finish, or stop it.');
  const mine = (job = new AbortController());
  res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
  const tell = (m) => { if (!res.destroyed) res.write(JSON.stringify(m) + '\n'); };
  try { tell({ done: await run(tell, mine.signal) }); } catch (e) { if (!mine.signal.aborted) console.error(e); tell(mine.signal.aborted ? { stopped: true } : { error: e.message }); } finally { job = null; res.end(); }
}

const routes = {
  'GET /api/me': async () => me(),
  'PUT /api/me': async ({ req }) => { const v = await words(req), now = await me(), next = { ...now, ...v, look: { ...now.look, ...v.look }, volume: { ...now.volume, ...v.volume } }; await save(ME, next); return next; },
  'GET /api/moments': shelf,
  'POST /api/stop': async () => { job?.abort(); return { ok: true }; },
  'POST /api/voice': async ({ req }) => {
    const sound = await body(req, 40e6), id = randomBytes(8).toString('hex');
    if (sound.length < 500) throw new Oops(400, 'That recording was empty.');
    const text = await transcribe(sound);
    if (!text) throw new Oops(422, "I couldn't hear any words. Check your microphone and try again.");
    await save(path.join(DRAFTS, `${id}.webm`), sound);
    return { voice: id, text };
  },
  'POST /api/moments': async ({ req, res }) => {
    const { said, voice } = await words(req);
    if (typeof said !== 'string' || said.trim().length < 3) throw new Oops(400, 'Describe your moment first.');
    if (said.length > 12000) throw new Oops(400, 'That is too long. Keep it under 12,000 characters.');
    if (voice && !/^[0-9a-f]{16}$/.test(voice)) throw new Oops(400, 'That recording was not found.');
    await work(res, async (tell, signal) => {
      const made = await create({ said: said.trim(), me: (await me()).look, tell, signal });
      const id = `${slug(made.title)}-${randomBytes(3).toString('hex')}`, p = path.join(DIR, id);
      await mkdir(p);
      if (voice && existsSync(path.join(DRAFTS, `${voice}.webm`))) await rename(path.join(DRAFTS, `${voice}.webm`), path.join(p, 'voice.webm'));
      await save(path.join(p, 'moment.json'), { said: said.trim(), made: new Date().toISOString(), ...made });
      return whole(id);
    });
  },
  'GET /api/moments/:id': async ({ id }) => whole(id),
  'POST /api/moments/:id/change': async ({ id, req, res }) => {
    const { wish } = await words(req); place(id);
    if (typeof wish !== 'string' || !wish.trim() || wish.length > 4000) throw new Oops(400, 'Say what you want changed.');
    await work(res, async (tell, signal) => {
      const was = await settle(id), { moment, note } = await change({ moment: was, wish: wish.trim(), me: (await me()).look, tell, signal });
      await keep(id, { said: was.said, made: was.made, ...moment });
      return { ...(await whole(id)), note };
    });
  },
  'POST /api/moments/:id/review': async ({ id, req, res }) => {
    const { pictures } = await words(req, 16e6), p = place(id);
    if (!Array.isArray(pictures) || !pictures.length || pictures.length > 8 || !pictures.every((x) => /^[A-Za-z0-9+/=]+$/.test(x))) throw new Oops(400, 'No pictures came through.');
    await work(res, async (tell, signal) => {
      const was = await json(path.join(p, 'moment.json')), r = await review({ moment: was, pictures, me: (await me()).look, tell, signal });
      if (r.changed) await keep(id, { said: was.said, made: was.made, ...r.moment });
      return { ...(await whole(id)), changed: r.changed, note: r.note };
    });
  },
  'POST /api/moments/:id/undo': async ({ id }) => {
    const p = place(id), h = path.join(p, 'history'), last = existsSync(h) ? (await readdir(h)).sort().pop() : null;
    if (!last) throw new Oops(409, 'There is nothing to undo.');
    await rename(path.join(h, last), path.join(p, 'moment.json'));
    return whole(id);
  },
  'PUT /api/moments/:id/settings': async ({ id, req }) => { await save(path.join(place(id), 'settings.json'), await words(req, 1e5)); return { ok: true }; },
  'PUT /api/moments/:id/picture': async ({ id, req }) => { const p = place(id), b = await body(req, 4e6); if (b[0] !== 0xff || b[1] !== 0xd8) throw new Oops(400, 'Not a picture.'); await save(path.join(p, 'picture.jpg'), b); return { ok: true }; },
  'GET /api/moments/:id/picture': async ({ id, res }) => file(res, path.join(place(id), 'picture.jpg'), 'image/jpeg'),
  'GET /api/moments/:id/voice': async ({ id, res }) => file(res, path.join(place(id), 'voice.webm'), 'audio/webm'),
  'GET /api/moments/:id/file': async ({ id, res }) => {
    const w = await whole(id), voice = w.voice ? `data:audio/webm;base64,${(await readFile(path.join(place(id), 'voice.webm'))).toString('base64')}` : null, { look, volume, quality } = await me();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-disposition': `attachment; filename="${slug(w.moment.title)}.html"` });
    res.end(single(files, { ...w, voice, me: { look, volume, quality } }));
  },
  'DELETE /api/moments/:id': async ({ id }) => { const p = place(id); await mkdir(TRASH, { recursive: true }); await rename(p, path.join(TRASH, `${id}-${Date.now()}`)); return { ok: true }; },
};
async function file(res, p, type) { if (!existsSync(p)) throw new Oops(404, 'Not there.'); res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' }); res.end(await readFile(p)); }

const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src data:; connect-src 'self'; form-action 'none'; base-uri 'none'" };
const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SAFE)) res.setHeader(k, v);
  try {
    // Other websites open in the browser must not be able to read or change moments.
    const mine = [`${HOST}:${PORT}`, `localhost:${PORT}`];
    if (!mine.includes(req.headers.host)) throw new Oops(403, 'Not allowed.');
    if (req.method !== 'GET' && !mine.some((h) => req.headers.origin === `http://${h}`)) throw new Oops(403, 'Not allowed.');
    if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']) && req.url.startsWith('/api')) throw new Oops(403, 'Not allowed.');
    const url = new URL(req.url, `http://${HOST}`).pathname;
    const page = { '/': ['html', 'text/html'], '/app.js': ['js', 'text/javascript'], '/app.css': ['css', 'text/css'] }[url];
    if (page && req.method === 'GET') { if (url === '/' && process.env.DEV) files = await pack(); res.writeHead(200, { 'content-type': `${page[1]}; charset=utf-8`, 'cache-control': 'no-store' }); return res.end(files[page[0]]); }
    for (const [route, run] of Object.entries(routes)) {
      const [method, shape] = route.split(' '), m = new RegExp(`^${shape.replace(':id', '([^/]+)')}$`).exec(url);
      if (method !== req.method || !m) continue;
      const answer = await run({ req, res, id: m[1] });
      if (answer !== undefined && !res.headersSent) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(answer)); }
      return;
    }
    throw new Oops(404, 'Not found.');
  } catch (e) {
    if (!(e instanceof Oops)) console.error(e);
    if (!res.headersSent) { res.writeHead(e instanceof Oops ? e.code : 500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); } else res.end();
  }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Moment World may already be open at http://localhost:${PORT}` : e.message); process.exit(1); });
server.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Moment World is running at ${url}\nPress Ctrl+C to stop it.`);
  if (process.argv.includes('--open')) spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
});
