// Turns words into a moment file: asks an AI model, works out where everything
// goes, checks the result, and passes what has arrived along while it is written.
// Runs in Node (with Claude) and in the browser (with OpenRouter).
import { check, rescue } from './check.js';
import { arrange, plain } from './sense.js';
import { judge } from './judge.js';
import { instructions, words } from './prompts.js';

export function readJson(text) {
  const from = text.indexOf('{'), to = text.lastIndexOf('}');
  if (from < 0 || to < from) throw new Error('There was no JSON in the answer.');
  try { return JSON.parse(text.slice(from, to + 1)); } catch (e) { try { return JSON.parse(neaten(text.slice(from))); } catch { throw e; } }
}
// Smaller models leave commas before closing brackets, add comments, break lines
// inside quotes, or forget the last brackets.
function neaten(text) {
  let out = '', quoted = false; const open = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '\\') { out += c + (text[++i] ?? ''); continue; } if (c === '"') quoted = false; out += c === '\n' ? '\\n' : c === '\t' ? ' ' : c === '\r' ? '' : c; continue; }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i) + 1 || text.length; continue; }
    if (c === '"') quoted = true; else if (c === '{' || c === '[') open.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') { if (!open.includes(c)) continue; while (open.at(-1) !== c) out = out.replace(/,\s*$/, '') + open.pop(); open.pop(); out = out.replace(/,\s*$/, ''); }
    out += c;
    if (!open.length) break;
  }
  if (quoted) out += '"';
  return out.replace(/(,|"[^"]*"\s*:)\s*$/, '') + open.reverse().join('');
}

// Finds the parts that are already complete in a half-written answer.
export class Arriving {
  constructor(onStart, onPart) { this.onStart = onStart; this.onPart = onPart; this.at = -1; this.depth = 0; this.done = false; }
  read(all) {
    if (this.done) return;
    if (this.at < 0) {
      const m = /"parts"\s*:\s*\[/.exec(all);
      if (!m) return;
      this.at = m.index + m[0].length;
      try { this.onStart(JSON.parse(all.slice(all.indexOf('{'), m.index) + '"parts":[]}')); } catch { this.done = true; return; }
      this.from = -1; this.quoted = false;
    }
    for (; this.at < all.length; this.at++) {
      const c = all[this.at];
      if (this.quoted) { if (c === '\\') { if (this.at + 1 >= all.length) return; this.at++; } else if (c === '"') this.quoted = false; continue; }
      if (c === '"') this.quoted = true;
      else if (c === '{' || c === '[') { if (this.depth++ === 0) this.from = this.at; }
      else if (c === '}' || c === ']') {
        if (this.depth === 0) { this.done = true; return; }
        if (--this.depth === 0) { try { this.onPart(JSON.parse(all.slice(this.from, this.at + 1))); } catch { /* the full check will catch it */ } }
      }
    }
  }
}

const people = (m) => m.parts.filter((p) => p?.kind === 'person').length;
// What is wrong enough to ask the AI about, after everything the app can fix by itself.
const serious = (scene) => (scene ? judge(scene).filter((w) => w.by > 0.25 && (w.what !== 'float' || scene.people.some((p) => p.name === w.who))).map((w) => w.text) : []);

// What has arrived so far, laid out so that it already makes sense. A later part can
// move an earlier one: a table for the snacks makes the couch stand further back.
// Choosing the camera takes longest, so that waits until there is something new to show.
class Building {
  constructor(tell, swap) { Object.assign(this, { tell, swap, shown: new Map(), next: 0 }); }
  // Laying out takes a moment too, so parts that arrive together are done together.
  more(m) { clearTimeout(this.timer); const wait = this.next - Date.now(); if (wait <= 0) this.draw(m); else this.timer = setTimeout(() => this.draw(m), wait); }
  stop() { clearTimeout(this.timer); this.over = true; }
  draw(m) {
    if (this.over) return;
    const began = Date.now(), folk = people(m), lens = !this.view || folk !== this.folk || m.parts.length - this.parts >= 4;
    let now; try { now = arrange({ ...m, shots: [{}] }, { swap: this.swap, partial: true, lens }).moment; } catch { return; } // half a world may not add up yet
    this.next = Date.now() + Math.max(400, (Date.now() - began) * 4);
    if (lens) Object.assign(this, { folk, parts: m.parts.length, camera: now.camera });
    const { camera } = this, { light, weather } = now, bare = ({ was, ...p }) => p, view = JSON.stringify([camera, light, weather]);
    if (!camera?.at) return;
    if (!this.view) this.tell({ start: { title: now.title, light, weather, music: now.music, camera, parts: [] } });
    const names = new Set(now.parts.map((p) => p.name));
    for (const name of this.shown.keys()) if (!names.has(name)) { this.shown.delete(name); this.tell({ gone: name }); }
    for (const p of now.parts) { const text = JSON.stringify(bare(p)), was = this.shown.get(p.name); if (was === text) continue; this.shown.set(p.name, text); this.tell({ part: bare(p), again: was !== undefined }); }
    if (this.view && view !== this.view) this.tell({ view: { camera, light, weather } });
    this.view = view;
  }
}

// For a world made before anything was measured: the same world with everything
// where it should be, or null if nothing was wrong with it.
export function inOrder(world) {
  try {
    const { said, ...m } = world, before = arrange(m, { lens: false }), { moment, wrong, scene } = arrange(m, { swap: true, said });
    return (before.bare || before.bad?.length > judge(scene).filter((w) => w.by > 0.12).length) && !wrong.length && !check(moment).length ? { said, ...moment } : null;
  } catch { return null; }
}

export function apply(moment, edit) {
  const m = structuredClone(moment);
  for (const k of ['title', 'feeling', 'invented', 'light', 'weather', 'music', 'sounds', 'camera', 'shots']) if (edit.set?.[k] !== undefined) m[k] = edit.set[k];
  const all = (v) => [v ?? []].flat(), gone = new Set(all(edit.remove));
  m.parts = m.parts.filter((p) => !gone.has(p.name));
  for (const p of [...all(edit.replace), ...all(edit.add)]) {
    if (!p || typeof p !== 'object') continue;
    const i = m.parts.findIndex((q) => q.name === p.name);
    if (i < 0) m.parts.push(p); else m.parts[i] = p;
  }
  return m;
}

// `quick` is for slow free models: a world with a broken part left out beats a long
// wait for a whole new answer.
export function director({ ask, guide, example, who = 'The AI', tries = 2, quick = false }) {
const system = guide && instructions(guide, example);
const send = (task, more) => ask({ system, prompt: words(task), task, ...more });

// Everything goes to its place here, whoever wrote the file.
const settle = (m, said) => { const { moment, wrong, scene } = arrange(m, { swap: quick, said }); return { moment, scene, wrong: [...wrong, ...check(moment)] }; };

async function create({ said, me, tell, signal }) {
  tell({ step: 'Thinking about your moment' });
  let arriving, now, building, read = 0, fullest = { parts: [] };
  const listen = () => {
    building?.stop();
    const mine = now = { parts: [] }, picture = building = new Building(tell, quick);
    arriving = new Arriving((head) => { Object.assign(mine, head, { parts: [] }); }, (part) => { mine.parts.push(part); picture.more(mine); });
  };
  const keep = () => { if (now.parts.length > fullest.parts.length) fullest = now; };
  listen();
  // If a different model has to start over, so does the picture.
  const onText = (all) => { if (all.length < read) { keep(); listen(); } read = all.length; arriving.read(all); };
  const task = { kind: 'create', me, said };
  let answer;
  try { answer = await send(task, { signal, onText }); } catch (e) {
    keep();
    const saved = !signal?.aborted && fullest.parts.length >= 6 && rescue(settle(fullest, said).moment);
    if (!saved) throw e;
    tell({ note: 'The AI ran out of time, so a few things may be missing. Ask for anything you want added.' });
    return saved;
  } finally { building.stop(); }
  keep();
  const made = await repair({ answer, task, tell, signal, said, finish: (m) => { delete m.said; return m; }, spare: () => quick && fullest.parts.length >= 6 && fullest });
  return mend({ made, said, me, tell, signal });
}

// Something the app can't put right by itself goes back to the AI once, with what
// was measured. It answers with changes only, so this is much shorter than a new world.
async function mend({ made, said, me, tell, signal }) {
  const count = (m) => serious(arrange(m, { swap: quick, said }).scene), left = count(made);
  if (!left.length) return made;
  tell({ step: "Fixing what doesn't add up" });
  try {
    const { moment } = await change({ once: true, moment: { said, ...made }, wish: `This was measured in the finished world, and it can't be right:\n- ${left.slice(0, 8).join('\n- ')}\nPut each of these where it really belongs, with "where", a fitting pose, or a missing part to sit on or stand on. Keep everything else.`, me, signal, tell: () => {} });
    return count(moment).length < left.length && people(moment) >= people(made) ? moment : made;
  } catch (e) { if (signal?.aborted) throw e; return made; } // it can still be shown as it is
}

async function change({ moment, wish, me, tell, signal, once }) {
  tell({ step: 'Working out what to change' });
  const { said, ...file } = moment, own = plain(file);
  const task = { kind: 'change', me, moment: { said, ...own }, wish };
  let note = '';
  const answer = await send(task, { signal });
  const done = await repair({ answer, task, tell, signal, said, tries: once ? 0 : tries, finish: (edit) => { note = String(edit.note ?? ''); return apply(own, edit); } });
  return { moment: done, note };
}

// Claude looks at pictures of what it made and fixes what it couldn't see while writing.
async function review({ moment, pictures, me, tell, signal }) {
  tell({ step: `${who} is looking at the result` });
  const { said, ...file } = moment, own = plain(file);
  const task = { kind: 'review', me, moment: { said, ...own } };
  let edit;
  const answer = await send(task, { pictures, signal });
  const done = await repair({ answer, task, tell, signal, said, finish: (e) => { edit = e; return apply(own, e); } });
  return { moment: done, changed: ['set', 'remove', 'replace', 'add'].some((k) => edit[k] && Object.keys(edit[k]).length > 0), note: String(edit.note ?? '') };
}

async function repair({ answer, task, tell, signal, said, finish, spare, tries: most = tries }) {
  for (let round = 0; ; round++) {
    let wrong, moment = null, file;
    // `spare` is what could be read while the answer came in, for when the whole can't be.
    try { file = readJson(answer); } catch (e) { file = spare?.(); if (!file) wrong = [`The JSON can't be read: ${e.message}`]; }
    if (file) try { ({ moment, wrong } = settle(finish(file), said)); } catch (e) { wrong = [`The answer can't be used: ${e.message}`]; }
    if (!wrong.length) return moment;
    if (quick && moment && task.kind === 'create') { const saved = rescue(moment); if (saved && saved.parts.length >= moment.parts.length * 0.8 && people(saved) === people(moment)) return saved; }
    // Out of tries: keep everything that works and leave out what doesn't.
    if (round === most) { const saved = moment && rescue(moment); if (saved) return saved; }
    if (round === most) throw new Error(`The answer still had problems: ${wrong.slice(0, 3).join(' ')}`);
    tell({ step: 'Fixing small mistakes' });
    answer = await send({ ...task, answer, wrong }, { signal });
  }
}

return { create, change, review };
}
