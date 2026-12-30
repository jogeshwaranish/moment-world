// How the website keeps moments and reaches an AI. Moments stay in the visitor's
// browser; only words go out, to the website's server, which asks the AI. This
// answers the same requests as server/app.mjs does on your own computer, so the
// screens don't need to know the difference.
import './web.css';
import { director, inOrder } from '../brain/director.js';
import { START, slug, fold } from '../brain/rules.js';
import { single } from '../brain/single.js';
import * as store from './store.js';
import * as ai from './ask.js';
import dock from './examples/dock.json';
import bonfire from './examples/bonfire.json';
import porch from './examples/porch.json';

export const web = true, who = 'The AI', deleted = 'Deleted from this browser.';
const EXAMPLES = { 'example-dock': dock, 'example-bonfire': bonfire, 'example-porch': porch };
const code = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
// Visitors have no look until they pick one, so the AI can go by their words. The
// check is off because it uses up one more of the free requests everyone shares.
const DEFAULTS = { ...START, look: {}, review: false };

// ---------- moments ----------
const tried = {}; // settings tried on an example last until the page is closed
async function record(id) {
  if (EXAMPLES[id]) return { id, example: true, moment: structuredClone(EXAMPLES[id]), settings: (tried[id] ??= {}), history: [] };
  const r = await store.get('moments', id);
  if (!r) throw new Error('That moment is no longer in this browser.');
  return r;
}
// A world made before anything was measured is put in order the first time it is
// opened. The way it was stays one Undo away.
async function measured(r) {
  if (r.example || r.measured) return r;
  const better = inOrder(r.moment), next = { ...r, measured: true, ...(better && { moment: better, news: true, history: [...r.history, r.moment].slice(-30) }) };
  await store.put('moments', next);
  return next;
}
// The home page loads the newest world as its background, so this waits until the
// visitor steps into it themselves, which is when its picture is taken.
const NEWS = 'This world was put in order, so everything stands where it should. “Undo last change” in Settings brings the old one back.';
const whole = (r) => ({ id: r.id, example: !!r.example, moment: structuredClone(r.moment), settings: r.settings, voice: !!r.voice, history: r.history.length, note: r.news ? NEWS : undefined });
// Changing an example makes the visitor their own copy.
const mine = (r) => (r.example ? { ...r, id: `${slug(r.moment.title)}-${code().slice(0, 6)}`, example: undefined, made: new Date().toISOString() } : r);
async function keep(r, moment) { r = mine(r); const next = { ...r, moment, settings: {}, news: undefined, history: [...r.history, r.moment].slice(-30) }; await store.put('moments', next); return next; }
const me = async () => { const m = (await store.get('me', 'me').catch(() => null)) ?? {}; return { ...DEFAULTS, ...m, look: { ...DEFAULTS.look, ...m.look }, volume: { ...DEFAULTS.volume, ...m.volume } }; };

let shown = [];
const link = (blob) => { const u = URL.createObjectURL(blob); shown.push(u); return u; };
const routes = {
  'GET /api/me': me,
  'PUT /api/me': async ({ body }) => { await store.put('me', body, 'me'); return body; },
  'GET /api/moments': async () => {
    shown.splice(0).forEach(URL.revokeObjectURL);
    for (const d of await store.all('drafts')) if (Date.now() - d.at > 864e5) await store.drop('drafts', d.id);
    const own = (await store.all('moments')).sort((a, b) => b.made.localeCompare(a.made)).map((r) => ({ id: r.id, title: r.moment.title, picture: r.picture && link(r.picture) }));
    return [...own, ...Object.entries(EXAMPLES).map(([id, m]) => ({ id, example: true, title: m.title, picture: `/examples/${id.slice(8)}.jpg` }))];
  },
  'POST /api/stop': async () => { job?.abort(); return { ok: true }; },
  'POST /api/voice': async ({ body, hear }) => {
    const sound = await samples(body), text = await listen(sound, hear), id = code();
    if (!text || /^[\[(].*[\])]$/.test(text)) throw new Error("I couldn't hear any words. Check your microphone and try again.");
    await store.put('drafts', { id, sound: body, at: Date.now() });
    return { voice: id, text };
  },
  'GET /api/moments/:id': async ({ id }) => whole(await measured(await record(id))),
  'POST /api/moments/:id/undo': async ({ id }) => {
    const r = await record(id), last = r.history.at(-1);
    if (!last) throw new Error('There is nothing to undo.');
    const next = { ...r, moment: last, settings: {}, news: undefined, history: r.history.slice(0, -1) };
    await store.put('moments', next); return whole(next);
  },
  'PUT /api/moments/:id/settings': async ({ id, body }) => { const r = await record(id); if (r.example) tried[id] = body; else await store.put('moments', { ...r, settings: body }); return { ok: true }; },
  'PUT /api/moments/:id/picture': async ({ id, body }) => { const r = await record(id); if (!r.example) await store.put('moments', { ...r, picture: body, news: undefined }); return { ok: true }; },
  'DELETE /api/moments/:id': async ({ id }) => { await store.drop('moments', id); return { ok: true }; },
  'POST /api/moments': async ({ body: { said, voice }, tell, signal }) => {
    if (said.trim().length < 3) throw new Error('Describe your moment first.');
    const made = await create({ said: said.trim(), me: (await me()).look, tell, signal });
    const draft = voice && (await store.get('drafts', voice)), r = { id: `${slug(made.title)}-${code().slice(0, 6)}`, made: new Date().toISOString(), measured: true, moment: { said: said.trim(), ...made }, settings: {}, history: [], voice: draft?.sound };
    await store.put('moments', r);
    if (draft) await store.drop('drafts', voice);
    navigator.storage?.persist?.().catch(() => {}); // asks the browser not to clear it to save space
    return whole(r);
  },
  'POST /api/moments/:id/change': async ({ id, body: { wish }, tell, signal }) => {
    const r = await record(id), was = fold(structuredClone(r.moment), r.settings);
    const { moment, note } = await change({ moment: was, wish: wish.trim(), me: (await me()).look, tell, signal });
    return { ...whole(await keep({ ...r, moment: was }, { said: was.said, ...moment })), note };
  },
  'POST /api/moments/:id/review': async ({ id, body: { pictures }, tell, signal }) => {
    const r = await record(id), done = await review({ moment: r.moment, pictures, me: (await me()).look, tell, signal });
    return { ...whole(done.changed ? await keep(r, { said: r.moment.said, ...done.moment }) : r), changed: done.changed, note: done.note };
  },
};
async function answer(method, url, extra) {
  for (const [route, run] of Object.entries(routes)) {
    const [verb, shape] = route.split(' '), m = new RegExp(`^${shape.replace(':id', '([^/]+)')}$`).exec(url);
    if (verb === method && m) return run({ id: m[1], ...extra });
  }
  throw new Error('Not found.');
}
export const api = (method, url, body, hear) => answer(method, url, { body: body instanceof Blob ? body : structuredClone(body), hear });

// ---------- working with the AI ----------
let job = null, telling = () => {};
const { create, change, review } = director({
  who, quick: true, ask: (o) => ai.ask({ ...o, onModel: (name, why) => telling({ step: `${why ? `${why}. ` : ''}${o.pictures ? 'Checking the result with' : 'Asking'} ${name}` }) }),
});
export async function live(url, body, hear) {
  if (job) throw new Error('The AI is still working on something. Wait for it to finish, or stop it.');
  const mine = (job = new AbortController());
  telling = (m) => hear?.(m);
  let awake;
  try {
    awake = await navigator.wakeLock?.request('screen').catch(() => null); // a sleeping phone would cut the AI off
    for (;;) {
      try { return await answer('POST', url, { body, tell: telling, signal: mine.signal }); } catch (e) {
        if (mine.signal.aborted) return null;
        if (!e.consent) throw e;
        if (!(await askConsent())) throw new Error('The models that keep your words private are all busy. Try again later.');
        ai.prefs({ training: true });
      }
    }
  } finally { job = null; awake?.release?.().catch(() => {}); }
}

// ---------- voice ----------
async function samples(blob) {
  try { return (await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer())).getChannelData(0); } catch { throw new Error('That recording was empty.'); }
}
let ear;
function listen(sound, hear) {
  ear ??= new Worker('/voice/listen.js', { type: 'module' });
  return new Promise((done, fail) => {
    const sorry = (why) => { ear.terminate(); ear = undefined; fail(new Error(`I couldn't turn the recording into text: ${why}`)); };
    ear.onerror = (e) => sorry(e.message ?? 'the speech reader did not load');
    ear.onmessage = ({ data }) => {
      if (data.error) return sorry(data.error);
      if (data.text !== undefined) return done(data.text);
      hear?.(data.part < 1 ? `Getting the speech reader, once only: ${Math.round(data.part * 100)}%` : 'Turning your voice into text on this device');
    };
    ear.postMessage({ sound }, [sound.buffer]);
  });
}

// ---------- pictures, recordings and files ----------
export const pictureOf = (m) => m.picture;
export async function voiceOf(w) { return link((await record(w.id)).voice); }
const asText = (blob) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = fail; r.readAsDataURL(blob); });
export async function saveFile(w) {
  const r = await record(w.id), { look, volume, quality } = await me();
  const [html, js, css] = await Promise.all(['/', '/app.js', '/app.css'].map(async (u) => (await fetch(u)).text()));
  const page = new Blob([single({ html, js, css }, { ...whole(r), voice: r.voice ? await asText(r.voice) : null, me: { look, volume, quality } })], { type: 'text/html' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(page), download: `${slug(r.moment.title)}.html` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// ---------- the website's own words and questions ----------
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
function dialog(title, kids, yes, no) {
  return new Promise((done) => {
    const d = el('dialog', { className: 'ask' }, el('h2', { textContent: title }), ...kids, el('div', { className: 'stack' },
      el('button', { type: 'button', className: 'main', textContent: yes, onclick: () => d.close('yes') }), el('button', { type: 'button', className: 'quiet', textContent: no, onclick: () => d.close('') })));
    d.onclose = () => { d.remove(); done(d.returnValue === 'yes'); };
    document.body.append(d); d.showModal();
  });
}
const p = (textContent) => el('p', { textContent });
const askConsent = () => dialog('Use a model that may keep your words?', [p('No free model that promises to keep your words private is answering right now. The others are free because the companies behind them may store what you write, and may train their AI on it.'), p('If this moment is private, wait and try again later. If you use them, they stay allowed until you turn that off in Settings.')], 'Use them', 'Not for this');
// The line under the form: where the words go, or why nothing can be built now.
let known = null; // the models on offer, from the last time the server was asked
export const promise = 'Your words go to a free AI model through OpenRouter. Recordings stay on this device, and worlds are saved only in this browser.';
export async function line() {
  const { open, back, why = "Today's free requests are used up.", models } = await ai.status();
  known = models;
  if (open) return promise;
  return back ? `${why} More at ${ai.clock(back)}. Until then, you can step into the worlds below.` : "The AI isn't working right now, so nothing new can be built. You can still step into the worlds below.";
}
export const foot = () => [el('details', {}, el('summary', { textContent: 'Where do my words go?' }),
  p('Your words go through this website to OpenRouter, and from there to a free AI model. If you picked how you look, that goes with them, and so does the world you are changing. This website keeps no copy.'),
  p('Models that may store or train on what you write are skipped, unless you allow them.'),
  p('Your voice is turned into text on your own device. Recordings and finished worlds are kept only in this browser, so clearing its data deletes them. “Save as one file” in Settings gives you a copy to keep.'),
  p('Everyone shares a limited number of free requests a day. To keep that fair, this website counts how many you use, under a scrambled form of your internet address that is forgotten after a day.'))];
export function panel(redraw) {
  const now = ai.prefs();
  if (!known) ai.status().then(({ models }) => { if (models.length) { known = models; redraw(); } });
  return [
    el('h3', { textContent: 'AI model' }),
    p('If the one you pick is busy, the next free one steps in.'),
    el('select', { ariaLabel: 'AI model', onchange: (e) => ai.prefs({ model: e.target.value }) }, ...[{ id: 'auto', name: 'Automatic' }, ...(known ?? [])].map((m) => el('option', { value: m.id, textContent: m.name, selected: m.id === now.model }))),
    el('label', { className: 'tick' }, el('input', { type: 'checkbox', checked: now.training, onchange: (e) => ai.prefs({ training: e.target.checked }) }), 'Allow models that may store or train on my words'),
  ];
}
