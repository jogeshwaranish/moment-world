// Makes sure a world makes sense. The AI says in words where things go ("on the
// couch", "against the left wall"), and this turns that into numbers by measuring:
// people sit on real seats, things rest on something, nothing stands inside
// anything else, everyone looks where they should, and the camera sees them.
import { KINDS } from '../src/kinds.js';
import { POSES } from '../src/person.js';
import { info, isThing, known, extras } from '../src/things.js';
import { Scene, facts, isScenery, isSmall, onSeat, onFloor, lying } from './place.js';
import { layOut } from './lay.js';
import { farPoint } from './scenery.js';
import { read, find, clean, isDeck, isAloft } from './where.js';
import { ahead, toward, between, clamp, num, point, under, faceOf, jointsAt, alive, isPet } from './measure.js';
import { film } from './film.js';
import { judge, touches, hangs, UP } from './judge.js';
import { tidy, tidyPart, FIREWORKS } from './tidy.js';

const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);
const words = (v) => list(v).flatMap((s) => (typeof s === 'string' ? s.split(/\s*(?:,|&|\band\b)\s*/) : typeof s === 'object' && s?.name ? [s.name] : [])).filter(Boolean);

// The world as the AI wrote it, without anything that was worked out here.
export function plain(moment) {
  const m = structuredClone(moment), back = (o) => { if (o?.was) { for (const [k, v] of Object.entries(o.was)) if (v === null) delete o[k]; else o[k] = v; delete o.was; } return o; };
  m.parts = list(m.parts).filter((p) => p && typeof p === 'object' && !p.added && !(p.copyOf?.i > 0)).map(back);
  for (const p of m.parts) if (p.copyOf) { p.name = p.copyOf.name; p.count = p.copyOf.n; delete p.copyOf; }
  back(m.light); back(m.camera); back(m.weather);
  if (Array.isArray(m.light?.lamps)) { m.light.lamps = m.light.lamps.filter((l) => l && !l.auto); if (!m.light.lamps.length) delete m.light.lamps; }
  m.shots = list(m.shots).filter((s) => s && typeof s === 'object' && !s.auto).map(back);
  return m;
}
export const inWords = (m) => list(m?.parts).some((p) => typeof p?.where === 'string');

// "four chairs" written as one part with a count becomes four chairs, and a crowd
// becomes people who don't all look the same.
const OWN_COUNT = new Set(['steps', 'balloons']), TOPS = ['#b5473c', '#3f6f9c', '#d9a13b', '#5a7f4f', '#7d5a96', '#c9c2b4', '#2f3e55', '#c86f8f', '#4b8f8a', '#8a5a3c', '#e07f45', '#5d6470'];
function spreadOut(parts, groups) {
  return parts.flatMap((p) => {
    const n = Math.min(Math.round(Number(p.count)) || 1, 12);
    if (n < 2 || point(p.at) || !(alive(p) || (isThing(p) && !OWN_COUNT.has(p.kind)))) return [p];
    return Array.from({ length: n }, (_, i) => {
      const c = { ...structuredClone(p), name: `${p.name} ${i + 1}`, copyOf: { name: p.name, n: p.count, i } };
      delete c.count; groups.set(c, { key: p.name, i, n });
      if (p.kind === 'person' && i) { c.top = { style: 'tee', ...(typeof p.top === 'object' && p.top), color: TOPS[(i * 5 + p.name.length) % TOPS.length] }; if (!p.age && !p.height) c.height = +(0.93 + ((i * 37) % 11) * 0.012).toFixed(3); if (p.looks) { c.looks = { ...p.looks }; delete c.looks.hair; } if (['arms-up', 'cheer', 'dance'].includes(p.pose)) c.pose = ['arms-up', 'cheer', 'dance', 'stand'][(i * 3) % 4]; }
      return c;
    });
  });
}

// Smaller models build a couch or a TV out of a few boxes. The ready-made one is
// better and has the right size, so it steps in under the same name.
const NEVER = new Set(['road', 'dock', 'house', 'shop', 'stage', 'sign', 'fence']);
function swapClumsy(p) {
  // A few furry balls called "cat" become a real one.
  const pet = p.kind === 'furry' && /\b(cat|kitten|kitty|dog|puppy)\b/i.exec(p.name ?? '')?.[1].toLowerCase();
  if (pet) { const dog = /dog|puppy/.test(pet), { color } = p; for (const k of ['balls', 'color', 'belly', 'length', 'lean', 'seed']) delete p[k]; Object.assign(p, { kind: dog ? 'dog' : 'cat', pose: 'lie', swapped: true, ...(!dog && { fur: 'tabby' }), ...(color && { coat: { main: color } }) }); return; }
  if (p.kind || !(p.shape || Array.isArray(p.parts))) return;
  // A few glowing balls called "fireworks" become real bursts, in the same colours.
  if (FIREWORKS.test(p.name) && !point(p.at)) {
    const colors = [...new Set([p, ...list(p.parts)].map((c) => c?.color).filter((c) => typeof c === 'string'))];
    for (const k of ['shape', 'size', 'parts', 'finish', 'scale', 'from', 'to', 'thick', 'color', 'move', 'turn']) delete p[k];
    Object.assign(p, { kind: 'fireworks', swapped: true, ...(colors.length && { colors }) });
    return;
  }
  const kind = known(p.name), count = (o) => (o.shape ? 1 : 0) + list(o.parts).reduce((n, c) => n + (c && typeof c === 'object' ? count(c) : 0), 0);
  if (!kind || NEVER.has(kind) || count(p) > 14 || isAloft(p.where)) return; // a hot air balloon is not a party balloon
  let color, most = 0;
  const walk = (o) => { const s = list(o.size).filter(num), v = s.length === 3 ? s[0] * s[1] * s[2] : 0; if (typeof o.color === 'string' && v > most && o.finish !== 'glow') { most = v; color = o.color; } for (const c of list(o.parts)) if (c && typeof c === 'object') walk(c); };
  walk(p);
  for (const k of ['shape', 'size', 'parts', 'finish', 'scale', 'from', 'to', 'thick', 'fur']) delete p[k];
  Object.assign(p, { kind, ...extras(p.name), ...(color && !['tv', 'computer', 'pizza', 'can'].includes(kind) && { color }), swapped: true });
}

// ---------- whose words mean what ----------
const BODY = /(?:^| )(hands?|lap|arms?|feet|foot|side|shoulders?|head|knees?|palm)$/, US = /^(us|everyone|everybody|all|we|them|group|others|each other|rest|people|family|friends|boys|girls|kids|guys)$/;
const INDOORS = new Set(['sofa', 'armchair', 'tv', 'bed', 'desk', 'counter', 'cabinet', 'nightstand', 'wardrobe', 'bookcase', 'fridge', 'stove', 'lamp', 'ceiling lamp', 'fireplace', 'door', 'curtain', 'picture', 'clock', 'mirror', 'wall shelf', 'arcade machine', 'lockers', 'blackboard', 'hospital bed', 'crib', 'computer', 'gaming chair', 'table lamp', 'double seat', 'rug']);
const OUTDOORS = new Set(['ground', 'grass', 'dock', 'road', 'street lamp', 'boat', 'swing', 'slide', 'goal', 'hoop', 'house', 'fence', 'parasol', 'gravestone', 'snowman', 'log', 'fire', 'fireworks', 'car', 'pickup', 'bicycle', 'scooter', 'trees', 'shop', 'mailbox']);

export function people(ref, parts, self) {
  const all = parts.filter((p) => p.kind === 'person');
  return words(ref).flatMap((w) => { const c = clean(w); if (/^(us|everyone|everybody|all|we|group|people|family|the two of us)$/.test(c)) return all; if (/^(them|others|friends|boys|girls|kids|guys|rest)$/.test(c)) { const l = all.filter((p) => p !== self && !p.isUser); return l.length ? l : all; } const p = find(w, parts, self); return p ? [p] : []; }).filter((p, i, l) => p !== self && l.indexOf(p) === i);
}

export function arrange(moment, { swap = false, partial = false, lens = true, said = moment.said } = {}) {
  const m = tidy(plain(moment)), notes = [], wrong = [], waiting = [];
  // A world written in numbers was set by hand: whatever has no spot of its own
  // stands in the middle, and nothing moves unless something is really wrong.
  const spots = m.parts.filter((p) => point(p.at)).length;
  let byHand = m.place === undefined && spots > 0 && spots > m.parts.filter((p) => typeof p.where === 'string').length;
  // Smaller models get this wrong often, so theirs is measured as it is first. One or
  // two things in the air just come down. Anything worse, and it is laid out again.
  let leave = byHand;
  if (byHand && swap) { const { bad, bare } = arrange(moment, { lens: false }); leave = !bad.length && !bare; swap = bare || bad.length > 2 || bad.some((w) => w.what !== 'float' || w.alive); }
  if (swap) m.parts.forEach(swapClumsy);
  const groups = new Map();
  m.parts = spreadOut(m.parts, groups);
  const names = new Set(); for (const p of m.parts) { while (names.has(p.name)) p.name += ' again'; names.add(p.name); }
  // Nothing here can fix a kind nobody knows. It is left out, or sent back to the AI.
  for (const p of m.parts) if (p.kind && !KINDS[p.kind]) wrong.push(`"${p.name}": there is no kind "${p.kind}". Build it from basic shapes, or use a kind from the list.`);
  m.parts = m.parts.filter((p) => !p.kind || KINDS[p.kind]);
  if (!m.parts.length) return { moment: m, notes, wrong, waiting };

  // ---------- inside, outside, or in a tent ----------
  const room = m.parts.find((p) => p.kind === 'room'), tent = m.parts.find((p) => p.kind === 'tent' && !/behind|next|beside|far|distance|background|left|right/.test(p.where ?? '')), place = String(m.place ?? '').toLowerCase();
  const votes = m.parts.reduce((n, p) => n + (INDOORS.has(p.kind) ? 1 : OUTDOORS.has(p.kind) ? -1.4 : 0), 0);
  // While parts are still arriving, the room or the car they are in may be on its way.
  const inside = !tent && (!!room || (!partial || m.parts.length > 5) && /inside|indoor|room|house|home/.test(place) && !m.parts.some((p) => ['car', 'pickup', 'boat', 'dock'].includes(p.kind)) || (!partial && !/outside|outdoor/.test(place) && votes > 0.5));
  const s = new Scene(m, { inside, tent: tent && !room ? tent : null, notes });
  s.byHand = byHand;
  s.far = (p) => (p.kind ? farPoint(s, p) : null);
  s.groups = groups;
  const walls = m.parts.some((p) => !p.kind && /\b(walls?|room|ceiling|interior)\b/i.test(p.name));
  if (inside) s.room = room ?? (byHand && (!swap || walls) ? null : s.add({ name: 'the room', kind: 'room', wall: '#c9b8a4', floor: '#8a5f42' }));
  s.inside = !!s.room;
  // Things the AI placed itself, with numbers.
  const centred = byHand ? m.parts.filter((p) => !p.where && !p.at && !p.added && !isScenery(p) && !['room', 'tent'].includes(p.kind)) : [];
  for (const p of centred) p.at = [0, 0, 0];
  const numbered = new Set(m.parts.filter((p) => !p.where && (byHand || point(p.at)) && !p.added)), raw = (p) => numbered.has(p) && !p.where;
  // A room the AI built around its own numbers keeps its shape.
  s.keepRoom = !!s.room && byHand && !s.room.added;

  // "The truck bed" as a thing of its own is the back of the truck that is there already.
  const decks = m.parts.filter((p) => facts(p).deck), beds = m.parts.some((p) => p.kind === 'bed');
  let deck = decks.find((p) => !isDeck(p.name, true)) ?? decks[0];
  if (deck) m.parts = s.parts = m.parts.filter((p) => p === deck || point(p.at) || !/(?:bed|back|tail ?gate)$/.test(clean(p.name)) || !isDeck(p.name, true) || !(!p.kind || facts(p).deck || ['bench', 'bed', 'stage', 'mat', 'table', 'sofa'].includes(p.kind)));

  // ---------- reading where everything goes ----------
  const hold = (who, p) => { who.holds = who.holds === undefined ? p.kind : [who.holds, p.kind].flat(); gone.add(p); }, gone = new Set();
  const nearWindow = [];
  const relations = (p) => {
    const out = [];
    // Mountains and seas only need a direction, but a tree can stand by a bench.
    if (isScenery(p)) return read(p.where).flatMap((r) => { const A = r.to && find(r.to, m.parts, p, 60); return A && !isScenery(A) && A.kind !== 'room' ? [{ ...r, A }] : []; });
    for (const r of read(p.where)) {
      let to = r.to, part = BODY.exec(to)?.[1];
      if (part) to = to.slice(0, -part.length).trim() || 'me';
      if (/^(ahead|front|here|center stage)$/.test(to)) continue;
      if (deck && p !== deck && isDeck(to, beds)) { const A = decks.length > 1 ? find(to, decks, p) ?? deck : deck; out.push({ ...r, A, ...(['on', 'in', 'at'].includes(r.how) && { how: 'on', side: 'back' }) }); continue; }
      if (/window|balcony door/.test(to) && s.room) { nearWindow.push(p); if (r.how === 'outside') out.push({ how: 'outside', to }); continue; }
      if (US.test(to)) { if (r.how === 'around') out.push({ how: 'around', to, all: true }); continue; }
      const A = to && !['wall', 'corner', 'hang', 'floor', 'side', 'far', 'near'].includes(r.how) ? find(to, m.parts, p) : null;
      let a = A;
      if (part && a && a.kind === 'person' && /hand|arm|palm|lap/.test(part) && isThing(p) && p.kind !== 'laptop') { hold(a, p); return []; }
      if (part && /hand|arm|palm/.test(part) && a && isThing(p)) { hold(a, p); return []; }
      if (!a && to && !part && !['wall', 'corner', 'hang', 'floor', 'side', 'far', 'near', 'middle'].includes(r.how)) {
        const k = known(to);
        if (k && !partial) { a = s.add({ name: k === 'pickup' ? 'truck' : to, kind: k, ...extras(to) }); notes.push(`added "${to}", because "${p.name}" is ${p.where}`); tidyPart(a); s.rels.set(a, []); if (facts(a).deck) { decks.push(a); deck ??= a; if (isDeck(to, beds)) { out.push({ ...r, A: a, ...(['on', 'in', 'at'].includes(r.how) && { how: 'on', side: 'back' }) }); continue; } } } else if (partial && !/^(room|edge|end|ground|floor|grass|sand|water)$/.test(to)) { if (k || !/view|sunset|sun|sky|light|distance/.test(to)) waiting.push(p.name); } else if (!/view|sun|sky|light|room|water|side|edge|end|shore|beach|ground|grass/.test(to)) notes.push(`"${p.name}": there is no "${to}"`);
      }
      const side = ['left', 'right', 'front', 'back'].find((w) => w === r.side || w === r.how);
      // The front of a class or a hall is where everyone looks.
      if (side === 'front' && (!a || a.kind === 'room') && /class|hall|church|audience|crowd|theat|cinema/.test(to)) { const f = m.parts.find((q) => q !== p && ['blackboard', 'stage', 'tv'].includes(q.kind)); if (f) { out.push({ ...r, how: 'front', A: f, side: undefined }); continue; } }
      if (a?.kind === 'room' || (!a && side && r.side && !r.and)) { out.push(/mid|cent/.test(r.side ?? '') ? { how: 'middle' } : side ? { how: 'side', side } : { how: 'floor' }); continue; }
      if (a && ['ground', 'grass', 'flowers'].includes(a.kind)) { out.push({ how: 'floor' }); continue; }
      const B = r.and ? find(r.and, m.parts, p) : null;
      if (a || !to || ['wall', 'corner', 'hang', 'floor', 'side', 'far', 'near', 'middle', 'around'].includes(r.how)) out.push({ ...r, A: a, B: B ?? undefined, part, nth: /\d|first|second|third|fourth|last/.test(to) || undefined });
    }
    return out;
  };
  for (const p of [...m.parts]) if (!s.rels.has(p)) s.rels.set(p, relations(p));
  m.parts = s.parts = m.parts.filter((p) => !gone.has(p) && !waiting.includes(p.name));
  for (const p of m.parts) for (const r of s.rels.get(p) ?? []) if ((r.A && !m.parts.includes(r.A)) || (r.B && !m.parts.includes(r.B))) { r.A = m.parts.includes(r.A) ? r.A : null; r.B = null; if (partial && !waiting.includes(p.name)) waiting.push(p.name); }
  if (waiting.length) m.parts = s.parts = m.parts.filter((p) => !waiting.includes(p.name));
  const rels = (p) => s.rels.get(p) ?? [];
  // Whoever is on a blanket in the back of a truck, or next to a cooler there, is in the back too.
  const loaded = (a) => rels(a).find((x) => x.A && facts(x.A).deck && ['on', 'in', 'at'].includes(x.how) && (x.side === 'back' || x.how === 'on'));
  if (deck) for (const p of m.parts) for (const r of rels(p)) { const x = r.A && !alive(r.A) && !facts(r.A).deck && loaded(r.A); if (x && (facts(r.A).flat ? ['on', 'in', 'at', 'middle'].includes(r.how) : alive(p) && !rels(p).some((q) => q.A === x.A))) Object.assign(r, { A: x.A, how: 'on', side: 'back' }); }

  // ---------- who looks at what ----------
  const see = (ref, p) => {
    const c = clean(ref);
    if (/^(camera|viewer|photographer|audience|us all)$/.test(c)) return 'camera';
    if (/^(each other|one another)$/.test(c)) return 'each';
    if (/^(down|ground|floor|feet|hands?|lap|own hands)$/.test(c)) return 'down';
    if (/^(up|above|ceiling)$/.test(c)) return [0, 40, -30];
    const a = find(ref, m.parts, p);
    if (a) return a;
    if (p.holds && JSON.stringify(p.holds).toLowerCase().includes(c.split(' ').at(-1))) return 'down';
    if (/stars?|sky|moon|cloud|firework|aurora|lights|kite|plane/.test(c)) return [Math.sin(0.2) * 40, 34, -44];
    if (/view|horizon|sun|distance|away|outside|window|scenery|sea|lake|water|mountain|city/.test(c)) return s.far({ kind: 'hills', where: 'ahead' });
    return null;
  };
  for (const p of m.parts) {
    if (p.kind === 'person' || isPet(p)) {
      const eyes = list(p.lookAt).flatMap((r) => (typeof r === 'string' ? (US.test(clean(r)) && clean(r) !== 'each other' ? people(r, m.parts, p) : words(r).map((w) => see(w, p))) : [])).filter(Boolean), body = list(p.facing).flatMap((r) => (typeof r === 'string' ? [see(r, p)] : [])).filter((t) => t && t !== 'down');
      s.eyes.set(p, eyes); s.body.set(p, body);
      s.targets.set(p, [...body, ...eyes].filter((t) => t !== 'camera' && t !== 'each' && t !== 'down'));
    } else if (typeof p.facing === 'string') { const t = see(p.facing, p); if (t && typeof t !== 'string') s.targets.set(p, [t]); }
  }
  // A laptop or a phone faces whoever looks at it.
  for (const p of m.parts) if (facts(p).screen && !facts(p).big && facts(p).wall === undefined && !s.targets.has(p)) { const q = s.people.find((x) => (s.eyes.get(x) ?? []).includes(p)); if (q) s.targets.set(p, [q]); }
  const looked = new Map();
  for (const p of s.people) for (const t of s.eyes.get(p) ?? []) if (t && typeof t === 'object' && !Array.isArray(t) && !alive(t) && !isScenery(t)) looked.set(t, (looked.get(t) ?? 0) + 1);
  s.focus = [...looked].sort((a, b) => b[1] - a[1])[0]?.[0] ?? m.parts.find((p) => p.kind === 'tv' && p.shows !== 'off') ?? m.parts.find((p) => p.kind === 'fire') ?? m.parts.find((p) => ['fireplace', 'arcade machine', 'christmas tree', 'stage', 'piano'].includes(p.kind)) ?? null;
  // Seats turn toward what the people on them look at.
  // A truck is parked with its open back to what the people in it came to see.
  for (const p of decks) if (!s.targets.has(p)) { const t = s.people.filter((q) => rels(q).some((r) => r.A === p && (r.side === 'back' || r.how === 'on'))).flatMap((q) => s.targets.get(q) ?? []).find((t) => !alive(t) && t !== p && !rels(t).some?.((r) => r.A === p)); if (t) { s.targets.set(p, [t]); s.backs.add(p); } }
  for (const p of m.parts) if (facts(p).seats && !s.targets.has(p)) { const t = s.people.filter((q) => rels(q).some((r) => r.A === p)).flatMap((q) => s.targets.get(q) ?? []).find((t) => !alive(t) && t !== p && !rels(t).some?.((r) => r.A === p)); if (t) s.targets.set(p, [t]); }

  let before, bad = [], bare = false; // what is wrong with a world written in numbers
  if (byHand) {
    s.done = m.parts.filter((p) => raw(p) && !isScenery(p) && p.kind !== 'room').map((p) => s.piece(p));
    before = judge(s); bad = before.filter((w) => w.by > 0.12); bare = inside && !room && !walls;
    for (const w of bad) w.alive = s.people.some((p) => p.name === w.who);
    if (!leave) notes.push(...bad.map((w) => w.text));
    if (swap) loosen(s, relations);
  }
  layOut(s, { raw, nearWindow });
  if (!leave) settle(s, raw);
  lamps(s, raw);
  gaze(s, raw);
  if (lens) film(s, { said });
  for (const p of centred) if (!p.where && !p.was?.at && point(p.at) && !p.at.some(Boolean)) delete p.at;
  return { moment: m, notes, wrong, waiting, scene: s, before, bad, bare };
}

// ---------- the last check: measured, not guessed ----------
function settle(s, raw) {
  const all = s.done.filter((o) => !isScenery(o.part));
  for (const P of all) {
    const p = P.part, i = facts(p);
    if (!raw(p) || p.floats || i.wall !== undefined || i.hang || i.far || p.kind === 'fire' || p.kind === 'furry') continue;
    const others = all.filter((o) => o !== P && !(alive(o.part) && !alive(p))), name = `"${p.name}"`;
    if (p.kind === 'person') {
      if (onSeat(p.pose)) {
        const h = p.height ?? 1, hips = P.spot(...POSES[p.pose].hips), low = hips[1] - 0.085 * h, u = under(hips[0], hips[2], hips[1] + 0.25, others, undefined, s.floorAt(hips[0], hips[2]));
        if (Math.abs(u.y - low) > 0.13) {
          // Nothing under them: the nearest free seat, or a new one right there.
          const near = s.parts.filter((a) => !alive(a) && s.has(a) && (facts(a).seats || !isThing(a))).flatMap((a) => (facts(a).seats || s.softSpots(a).length ? s.free(a).filter((t) => !t.table && !t.lie).map((t) => ({ a, t, d: Math.hypot(t.x - hips[0], t.z - hips[2]) })) : [])).sort((x, y) => x.d - y.d)[0];
          if (near && near.d < 0.95) { s.take(near.a, near.t, p); s.put(p, [near.t.x, near.t.y - 0.44 * h, near.t.z], near.t.yaw); s.notes.push(`${name} sat on nothing and now sits on "${near.a.name}"`); } else if (Math.abs(u.y - low) < 0.3 && u.piece) s.put(p, [p.at[0], p.at[1] + u.y - low, p.at[2]], P.yaw);
          else { const seat = s.add({ name: s.inside ? 'chair' : 'log', kind: s.inside ? 'chair' : 'log', ...(s.inside ? {} : { seats: 1 }) }); s.put(seat, [hips[0], s.floorAt(hips[0], hips[2]), hips[2]], P.yaw); s.put(p, [hips[0], seat.at[1] + (s.inside ? 0.44 : 0.4) - 0.44 * h, hips[2]], P.yaw); s.notes.push(`${name} sat on nothing, so a seat was added`); }
          s.plant(p);
        }
        continue;
      }
      const u = under(p.at[0], p.at[2], p.at[1] + 0.5, others.filter((o) => !alive(o.part)), undefined, s.floorAt(p.at[0], p.at[2]));
      if (Math.abs(u.y - p.at[1]) > 0.1 && !p.floats && !p.walkTo && !(p.at[1] < 0 && !s.inside)) { s.put(p, [p.at[0], u.y, p.at[2]], P.yaw); s.notes.push(`${name} ${u.y < p.at[1] ? 'stood in the air' : 'was sunk in the floor'}`); }
      continue;
    }
    if (UP.test(p.name) || p.move || p.at[1] > 2) continue;
    const { min, max } = P.world, low = min[1], cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
    if (!isPet(p) && !isThing(p) && !['box', 'sphere', 'cylinder', 'rock', 'half', 'cone'].includes(p.shape) && !Array.isArray(p.parts)) continue;
    if (low > 0.06 && !touches(P, all) && !hangs(s, P) && !(s.room && !s.room.closed)) {
      const pts = [[cx, cz], [min[0] * 0.6 + cx * 0.4, cz], [max[0] * 0.6 + cx * 0.4, cz], [cx, min[2] * 0.6 + cz * 0.4], [cx, max[2] * 0.6 + cz * 0.4]], y = Math.max(...pts.map(([x, z]) => under(x, z, low + 0.12, others, undefined, s.floorAt(x, z)).y));
      if (low - y > 0.05) { s.set(p, 'at', [p.at[0], +(p.at[1] - (low - y)).toFixed(3), p.at[2]]); s.notes.push(`${name} floated ${(low - y).toFixed(2)} m above what is under it`); }
    } else if (low < -0.06 && low > -0.6 && max[1] > 0.1 && max[1] - min[1] < 1.6 && (isThing(p) || isPet(p)) && s.inside) { s.set(p, 'at', [p.at[0], +(p.at[1] - low).toFixed(3), p.at[2]]); s.notes.push(`${name} was sunk in the floor`); }
  }
}
// A world written only in numbers that don't add up: the numbers are dropped and
// the places worked out again from what was near what. What is found is written
// down in words, so laying the world out again later gives the same world.
function loosen(s, relations) {
  if (!s.inside) return;
  s.keepRoom = s.byHand = false;
  const { m } = s, main = m.parts.filter((p) => point(p.at) && !isScenery(p) && !['room', 'tent'].includes(p.kind)), at = new Map(main.map((p) => [p, s.piece(p)])), d = (a, b) => Math.hypot(at.get(a).middle[0] - at.get(b).middle[0], at.get(a).middle[2] - at.get(b).middle[2]);
  const near = (p, l, most = 9) => l.filter((q) => q !== p).map((q) => ({ q, d: d(p, q) })).filter((x) => x.d < most).sort((a, b) => a.d - b.d)[0]?.q;
  const folk = main.filter((p) => p.kind === 'person'), large = main.filter((p) => { const i = facts(p); return !alive(p) && p.kind !== 'furry' && !isSmall(at.get(p)) && !i.flat && i.wall === undefined && !i.hang; }), seats = large.filter((p) => facts(p).seats && !facts(p).wallSide), tables = large.filter((p) => { const i = facts(p); return (i.around || i.top) && !i.screen && !i.lie && !['cardboard box', 'steps'].includes(p.kind); });
  const go = new Map(), say = (p, how, a) => go.set(p, a ? `${how} ${a.name}` : 'in the room');
  // Everyone gets the nearest seat that is still free.
  const left = new Map(seats.map((a) => [a, a.kind === 'sofa' ? 4 : ['bench', 'log'].includes(a.kind) ? 3 : 1])), full = new Map(left);
  const pairs = folk.flatMap((p) => (onSeat(p.pose) ? [2] : onFloor(p.pose) ? [0.5] : []).flatMap((most) => seats.map((a) => ({ p, a, d: d(p, a) })).filter((x) => x.d < most))).sort((x, y) => x.d - y.d);
  for (const { p, a } of pairs) if (!go.has(p) && left.get(a)) { left.set(a, left.get(a) - 1); say(p, 'on', a); if (!onSeat(p.pose)) p.pose = 'sit'; }
  const best = seats.slice().sort((a, b) => full.get(b) - left.get(b) - full.get(a) + left.get(a) || full.get(b) - full.get(a))[0], screen = s.focus && facts(s.focus).screen ? s.focus : null, round = tables.filter((q) => facts(q).around && q.kind !== 'coffee table');
  for (const p of folk) if (!go.has(p)) { const t = near(p, round, 1.4); if (onSeat(p.pose)) say(p, 'at', t); else if (onFloor(p.pose)) say(p, 'in front of', best); else say(p, 'next to', near(p, large, 1.6)); }
  for (const p of seats) { const t = near(p, round, 1.3); if (t) say(p, 'at', t); else if (p !== best) say(p, 'next to', best); else say(p, 'in front of', screen); }
  // Food and drinks that hang in the air before a couch were meant to be on a table.
  const airy = (p) => at.get(p).world.min[1] > 0.12;
  if (best && main.some((p) => isThing(p) && isSmall(at.get(p)) && airy(p) && at.get(p).world.min[1] < 0.8 && !near(p, tables, 1.1))) { const t = s.add({ name: 'coffee table', kind: 'coffee table' }); s.rels.set(t, relations({ ...t, where: `in front of ${best.name}` })); at.set(t, { middle: at.get(best).middle, world: at.get(best).world }); tables.push(t); }
  for (const p of main) {
    if (go.has(p)) continue;
    const i = facts(p), P = at.get(p), own = !p.kind || p.kind === 'furry';
    if (own && (UP.test(p.name) || P.world.min[1] > 1.2)) continue;
    if (isPet(p) || p.kind === 'furry') say(p, 'next to', near(p, folk, 2.5));
    else if (p.kind === 'coffee table') say(p, 'in front of', best);
    else if (isSmall(P) && !i.flat && i.wall === undefined && !i.hang) { const t = airy(p) && near(p, tables, 3); if (t) say(p, 'on', t); else say(p, 'next to', near(p, [...large, ...folk], 1.5)); } else say(p);
  }
  for (const [p, where] of go) { delete p.at; delete p.turn; p.where = where; }
  for (const p of go.keys()) s.rels.set(p, relations(p));
  if (screen) for (const p of folk) if (!(s.eyes.get(p) ?? []).length) { p.lookAt = screen.name; s.eyes.set(p, [screen]); s.targets.set(p, [screen]); }
  // Lamps, camera and view were made for the old places.
  for (const p of m.parts) if (p.kind === 'city' && Array.isArray(p.from)) for (const k of ['from', 'to', 'tall']) delete p[k];
  for (const k of ['lamps', 'focus', 'shadowSize']) delete m.light[k];
  delete m.weather?.area;
  m.place = 'inside'; m.camera = {}; m.shots = list(m.shots).map(({ words, seconds }) => ({ words, seconds }));
}

// ---------- heads and lamps ----------
function gaze(s, raw) {
  const folk = [...s.people, ...s.parts.filter((p) => isPet(p))].filter((p) => s.has(p));
  for (const p of folk) {
    const eyes = s.eyes.get(p) ?? [], f = faceOf(p, [0, 0]), P = s.piece(p), near = folk.filter((q) => q !== p && q.kind === 'person').map((q) => ({ q, d: Math.hypot(q.at[0] - p.at[0], q.at[2] - p.at[2]) })).filter((x) => x.d < 2.4).sort((a, b) => a.d - b.d)[0]?.q;
    if (raw(p) || lying(p.pose) && p.kind === 'person' && p.pose === 'lie-down' || p.looks?.mood === 'asleep' || p.pose === 'sleep') continue;
    const angles = (t) => {
      if (t === 'down') return [0, -26];
      if (t === 'each') t = near; if (t === 'camera') return 'camera';
      const at = t && s.pointOf(t); if (!at) return null;
      const dx = at[0] - f.at.x, dy = at[1] - f.at.y, dz = at[2] - f.at.z;
      return [clamp(Math.round(between(toward(dx, dz), P.yaw)), -70, 70), clamp(Math.round((Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI), -30, 30)];
    };
    let l = eyes.map(angles).filter(Boolean);
    if (!l.length && near && p.kind === 'person' && !p.look) l = [angles(near)].filter(Boolean);
    // Now and then people glance at whoever is next to them.
    if (l.length === 1 && near && !eyes.includes(near)) { const g = angles(near); if (g && g !== 'camera' && l[0] !== 'camera' && Math.abs(g[0] - l[0][0]) > 12) l.push(g); }
    if (l.length) s.glance = (s.glance ?? new Map()).set(p, l);
  }
  // People watching a view together look at each other first, so their faces are seen.
  for (const [p, l] of s.glance ?? []) {
    const [a, b] = l.filter((v) => v !== 'camera'); if (!a) continue;
    const t = s.eyes.get(p)?.[0], view = b && t && typeof t !== 'string' && Math.hypot(...(s.pointOf(t) ?? [0, 0, 0])) > 25;
    s.set(p, 'look', b ? (view ? { first: b, then: a, hold: [6, 4] } : { first: a, then: b, hold: [6.5, 2.2] }) : { first: a, then: [clamp(a[0] + 7, -70, 70), clamp(a[1] + 3, -30, 30)], hold: [6, 3] });
  }
}
function lamps(s, raw) {
  const { m } = s, own = list(m.light.lamps).filter((l) => point(l?.at)), out = [];
  for (const o of s.done) {
    const l = facts(o.part).light;
    if (!l || (s.byHand && raw(o.part)) || (o.part.kind === 'tv' && o.part.shows === 'off')) continue;
    if (own.some((q) => Math.hypot(...q.at.map((v, i) => v - o.middle[i])) < 1)) continue;
    out.push({ at: o.spot(...l.at).map((v) => +v.toFixed(2)), color: l.color, power: l.power, reach: l.reach, steady: true, auto: true });
  }
  for (const p of s.people) if (!s.byHand || !raw(p)) for (const h of list(p.holds).flatMap((h) => (typeof h === 'object' && h ? Object.values(h) : [h]))) { const k = known(typeof h === 'string' ? h : h?.kind); const l = k && s.has(p) && info({ kind: k }).light; if (l) { const [fx, fz] = ahead(p.turn?.[1] ?? 0), c = jointsAt(p).chest; out.push({ at: [c.x + fx * 0.42, c.y + 0.1, c.z + fz * 0.42].map((v) => +v.toFixed(2)), color: l.color, power: l.power * 0.9, reach: l.reach, steady: true, auto: true }); } }
  out.sort((a, b) => b.power * b.reach - a.power * a.reach);
  s.lights = out;
  const room = Math.max(0, (s.inside ? 3 : 4) - own.length);
  m.light.lamps = [...own, ...out.slice(0, room)];
  if (!m.light.lamps.length) delete m.light.lamps;
}
