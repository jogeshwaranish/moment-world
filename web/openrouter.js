// Asks free AI models on OpenRouter with the site owner's key. Only the server
// uses this (api/ai.js), so the key never reaches a visitor's browser.
const SITE = process.env.OPENROUTER_URL ?? 'https://openrouter.ai';
const RESTING = "The AI isn't working right now. The example worlds still are.";
const pass = () => ({ authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` });

// The message is for the visitor. `owner` is something only the site's owner can
// fix, and goes to the site's logs. Neither ever holds what someone wrote.
export class Sorry extends Error { constructor(message, more) { super(message); Object.assign(this, more); } }
class Next extends Error {} // this model can't help right now; try another
export const midnight = () => new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString(); // when OpenRouter's daily count starts over

// ---------- choosing a model ----------
// The free list changes often, so it is read again every ten minutes. Models known
// to be large come first, then unknown ones, newest first, then small ones. Models
// that can't write an answer as long as a whole world are left out. So that nobody
// waits for long, models that are down, slow, or were trouble a moment ago go last.
const GOOD = [/glm-5/, /intellect-4/, /particle-1/, /nemotron-3\.5-super/, /flint/, /nemotron-3-ultra/, /gemma-4-31b/, /gemma-4/];
const SMALL = /nano|lightning|mini|(^|[^\da-z])[1-9](\.\d)?b(?!\d)/i, NOT_WRITERS = /toolcall|guard|embed|lyria/i;
// Thinking is most of the wait, so each model is asked for the least it allows.
const thinking = ({ reasoning: r, supported_parameters: p }) => (r?.supported_efforts?.includes('low') || (!r && p?.includes('reasoning')) ? 'low' : r && !r.mandatory ? 'none' : undefined);
const trouble = new Map(); // model → when it was last busy, slow or broken
const last = (m) => m.late || Date.now() - (trouble.get(m.id) ?? 0) < 600_000;
const costsNothing = (m) => m.id.endsWith(':free') && !Number(m.pricing?.prompt) && !Number(m.pricing?.completion);
let kept = null;
export async function models() {
  if (kept && Date.now() - kept.at < 600_000) return kept.list;
  try {
    const r = await fetch(`${SITE}/api/v1/models`, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`error ${r.status}`);
    const rank = (m) => { const i = GOOD.findIndex((g) => g.test(m.id)); return i >= 0 ? i : GOOD.length + SMALL.test(m.id); };
    const list = (await r.json()).data
      .filter((m) => costsNothing(m) && !m.id.startsWith('~') && !NOT_WRITERS.test(m.id) && m.context_length >= 48000 && (m.top_provider?.max_completion_tokens ?? 16000) >= 12000 && (m.architecture?.output_modalities ?? ['text']).includes('text'))
      .sort((a, b) => rank(a) - rank(b) || (b.created ?? 0) - (a.created ?? 0))
      .map((m) => ({ id: m.id, name: m.name.replace(/^[^:]+: /, '').replace(/ *\(free\) *$/, '').trim(), sees: !!m.architecture?.input_modalities?.includes('image'), json: !!m.supported_parameters?.includes('response_format'), think: thinking(m), late: !!m.reasoning?.mandatory && !thinking(m), most: m.top_provider?.max_completion_tokens ?? 32000 }));
    await Promise.all(list.map(health));
    list.sort((a, b) => a.late - b.late);
    kept = { at: Date.now(), list };
  } catch (e) { if (!kept) throw new Sorry(RESTING, { owner: `OpenRouter's list of models couldn't be read: ${e.message}` }); }
  return kept.list;
}
// OpenRouter says how each model has done in the last half hour. A world is about
// 4,000 tokens, so one that writes fewer than 25 a second would take minutes.
async function health(m) {
  try {
    const r = await fetch(`${SITE}/api/v1/models/${m.id}/endpoints`, { headers: pass(), signal: AbortSignal.timeout(5000) }), places = (await r.json()).data.endpoints;
    const speed = Math.max(0, ...places.map((e) => e.throughput_last_30m?.p50 ?? 0)), up = Math.max(...places.map((e) => e.uptime_last_30m ?? 100));
    if (up < 50 || (speed && speed < 25)) m.late = true;
  } catch { /* not knowing is fine */ }
}

// ---------- the owner's account ----------
// How many free requests it gets in a day, and how many are left today.
let purse = null;
export async function account() {
  if (!process.env.OPENROUTER_API_KEY) throw new Sorry(RESTING, { owner: 'OPENROUTER_API_KEY is not set.' });
  if (purse && Date.now() - purse.at < 60_000) return purse;
  let r;
  try { r = await fetch(`${SITE}/api/v1/key`, { headers: pass(), signal: AbortSignal.timeout(10_000) }); } catch { return { limit: 50, left: 1 }; } // unknown: let the request itself find out
  if (r.status === 401) throw new Sorry(RESTING, { owner: 'OpenRouter refused the key. Check OPENROUTER_API_KEY.' });
  const today = r.ok ? (await r.json()).data?.free_model_daily_requests : null;
  return (purse = { at: Date.now(), limit: today?.limit ?? 50, left: today?.remaining ?? 1 });
}

// ---------- asking ----------
// How long a model may take to show any sign of life, to start writing, and to pause.
const SIGN = 30_000, START = 75_000, PAUSE = 30_000, ENOUGH = 90_000; // ENOUGH: time another model would need
export async function ask({ system, prompt, pictures = [], model, training, size = 10_000, onModel, onText, signal, until = Infinity }) {
  const all = (await models()).filter((m) => !pictures.length || m.sees);
  const order = [...all.filter((m) => m.id === model), ...all.filter((m) => m.id !== model).sort((a, b) => last(a) - last(b))].slice(0, 5);
  if (!order.length) throw new Sorry(pictures.length ? 'No free model can look at pictures right now.' : 'No free model is available right now. Try again later.');
  let tried = 0, blocked = 0, why = '';
  for (const m of order) {
    signal?.throwIfAborted();
    if (tried && until - Date.now() < ENOUGH) break;
    tried++; onModel?.(m, why);
    const another = () => m !== order.at(-1) && until - Date.now() > ENOUGH;
    try { return await one(m, { system, prompt, pictures, training, size, onText, signal, until, another }); } catch (e) {
      if (!(e instanceof Next)) throw e;
      if (e.message === 'policy') blocked++; else { why = e.message; trouble.set(m.id, Date.now()); }
      onText?.('');
    }
  }
  if (blocked && !training) throw new Sorry('Every free model that promises to keep your words private is busy or gone.', { consent: true });
  if (blocked === tried) throw new Sorry(RESTING, { owner: 'The privacy settings of your OpenRouter account block the free models. You can allow them at https://openrouter.ai/settings/privacy' });
  throw new Sorry(`None of the free models managed it this time. Wait a few minutes, then try again.${why ? ` (${why})` : ''}`);
}

async function one(m, job) {
  const { system, prompt, pictures, training, size, onText, signal, until, another, plain } = job, slow = new AbortController(), began = Date.now();
  let timer, writing = 0;
  const wait = (ms) => { clearTimeout(timer); timer = setTimeout(() => slow.abort(), ms); };
  wait(SIGN);
  try {
    let r;
    try {
      r = await fetch(`${SITE}/api/v1/chat/completions`, {
        method: 'POST', signal: AbortSignal.any([slow.signal, ...(signal ? [signal] : [])]),
        headers: { ...pass(), 'content-type': 'application/json', 'X-Title': 'Moment World' },
        body: JSON.stringify({
          model: m.id, stream: true, max_tokens: Math.min(m.most, 24000), temperature: 0.7,
          ...(m.json && !plain && { response_format: { type: 'json_object' } }), ...(m.think && !plain && { reasoning: { effort: m.think } }),
          provider: { data_collection: training ? 'allow' : 'deny' },
          messages: [{ role: 'system', content: system }, { role: 'user', content: pictures.length ? [{ type: 'text', text: prompt }, ...pictures.map((p) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${p}` } }))] : prompt }],
        }),
      });
    } catch { signal?.throwIfAborted(); throw new Next(slow.signal.aborted ? `${m.name} took too long` : `${m.name} couldn't be reached`); }
    if (r.status === 400 && !plain) return await one(m, { ...job, plain: true }); // it may not know one of the extra settings
    if (!r.ok) await fail(r, m);
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '', all = '', end = null;
    for (;;) {
      let got;
      try { got = await reader.read(); } catch { signal?.throwIfAborted(); throw new Next(`${m.name} ${slow.signal.aborted ? 'took too long' : 'stopped answering'}`); }
      if (got.done) break;
      rest += got.value;
      const lines = rest.split('\n'); rest = lines.pop();
      for (const l of lines) {
        if (!l.startsWith('data:') || l.includes('[DONE]')) continue; // lines starting with ":" only keep the connection open
        let d; try { d = JSON.parse(l.slice(5)); } catch { continue; }
        if (d.error) throw new Next(`${m.name} stopped halfway`);
        const c = d.choices?.[0];
        if (c?.delta?.content) {
          writing ||= Date.now(); all += c.delta.content; onText?.(all); wait(PAUSE);
          // At this pace, would it finish in time? If not, a faster model gets a turn.
          const took = Date.now() - writing;
          if (took > 15_000 && Date.now() + took * (size / all.length - 1) > until && another()) throw new Next(`${m.name} is too slow right now`);
        } else if (!writing && (c?.delta?.reasoning || c?.delta?.reasoning_details)) wait(another() ? Math.min(PAUSE, began + START - Date.now()) : PAUSE);
        if (c?.finish_reason) end = c.finish_reason;
      }
    }
    if (!all.includes('}') || end === 'length' || end === 'error') throw new Next(`${m.name} didn't finish its answer`);
    return all;
  } finally { clearTimeout(timer); slow.abort(); }
}
async function fail(r, m) {
  const error = (await r.json().catch(() => ({}))).error, said = String(error?.message ?? '');
  if (r.status === 401) throw new Sorry(RESTING, { owner: 'OpenRouter refused the key. Check OPENROUTER_API_KEY.' });
  if (r.status === 402) throw new Sorry(RESTING, { owner: 'OpenRouter says the account or the key has run out of credit, which blocks free models too.' });
  if (r.status === 429 && /per.?day|daily/i.test(said)) {
    if (purse) purse.left = 0;
    const reset = Number(r.headers.get('x-ratelimit-reset') ?? error?.metadata?.headers?.['X-RateLimit-Reset']), soon = reset > Date.now() && reset < Date.now() + 86_400_000;
    throw new Sorry("Today's free worlds are used up.", { back: soon ? new Date(reset).toISOString() : midnight(), owner: "Today's free requests on your OpenRouter account are used up." });
  }
  if (r.status === 429 && /per.?min/i.test(said)) throw new Sorry('Many people are building worlds right now. Wait a minute, then try again.');
  if (/data policy|privacy|data_collection/i.test(said) || (r.status === 404 && /no endpoints/i.test(said))) throw new Next('policy');
  throw new Next(`${m.name} is ${r.status === 429 ? 'busy' : `not working, error ${r.status}`}`);
}
