// Asks the AI from the visitor's browser. The website's own server (api/ai.js)
// holds the key and writes the instructions; only what the visitor made goes there.
const AT = '/api/ai', KEPT = 'ai-choices';

// What was chosen in Settings: a model, and whether models that may store or
// train on words are allowed.
export function prefs(change) {
  const now = { model: 'auto', training: false };
  try {
    Object.assign(now, JSON.parse(localStorage.getItem(KEPT)), change);
    if (change) localStorage.setItem(KEPT, JSON.stringify(now));
  } catch { /* this browser saves nothing, so the usual choices stay */ }
  return now;
}

export const clock = (back) => new Date(back).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// Whether a world can be built now. The server only knows about everyone's
// requests, so a visitor who ran out of their own share is remembered here.
let over = null;
export async function status() {
  let now = {};
  try { const r = await fetch(AT); if (r.ok) now = await r.json(); } catch { /* then it isn't working */ }
  const { open = false, back = null, models = [] } = now;
  return over && new Date(over.back) > new Date() ? { open: false, models, ...over } : { open, back, models };
}

const CUT = 'The connection was cut before the AI finished. Try again.';
function refusal({ error = "The AI didn't answer. Try again in a few minutes.", back, consent }) {
  if (back) over = { back, why: error };
  return Object.assign(new Error(back ? `${error} More at ${clock(back)}.` : error), { consent });
}

// Returns the whole answer. While it arrives, onText gets everything so far, and
// '' when another model starts over. onModel gets a name, and why the one before
// it was given up on.
export async function ask({ task, pictures = [], onText, onModel, signal }) {
  const { model, training } = prefs();
  let r;
  try {
    r = await fetch(AT, { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task, pictures, model, training }) });
  } catch { signal?.throwIfAborted(); throw new Error("This website couldn't be reached. Check your internet connection, then try again."); }
  if (!r.ok) throw refusal((await r.json().catch(() => null)) ?? {});
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '', all = '';
  for (;;) {
    let got;
    try { got = await reader.read(); } catch { signal?.throwIfAborted(); throw new Error(CUT); }
    const lines = (rest + (got.value ?? '')).split('\n');
    rest = got.done ? '' : lines.pop(); // the last line may still be arriving
    for (const l of lines.filter((x) => x.trim())) {
      let m;
      try { m = JSON.parse(l); } catch { throw new Error(CUT); }
      if (m.error) throw refusal(m);
      if (m.done) return all;
      if (m.model) onModel?.(m.model, m.why);
      if (m.again || m.text) { all = m.again ? '' : all + m.text; onText?.(all); }
    }
    if (got.done) throw new Error(CUT);
  }
}
