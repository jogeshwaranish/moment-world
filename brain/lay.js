// Lays out a world. Everything waits for what it depends on: the couch for the TV,
// people for the couch, the drums for the singer they stand behind. Then each finds
// its own best place.
import { isThing } from '../src/things.js';
import { facts, isScenery, isSmall, onSeat, onFloor, onGate, lying } from './place.js';
import { scenery, coast, isAfloat, lift } from './scenery.js';
import { find, isAloft } from './where.js';
import { ahead, toward, between, clamp, num, point, alive, isPet } from './measure.js';
import { makeRoom } from './shift.js';

const rad = (a) => (a * Math.PI) / 180, PLACE = ['on', 'in', 'at', 'around'], LOOSE = ['backpack', 'suitcase', 'shoes', 'skateboard', 'ball', 'cardboard box', 'gift', 'toys', 'balloons', 'umbrella', 'guitar', 'bat', 'fishing rod', 'sign', 'snowman'], CHAIRS = ['chair', 'gaming chair', 'log', 'bench', 'stool', 'sofa'];
// People who sit on nothing get a chair, or share a couch.
function seatFor(s) {
  const need = s.people.filter((p) => onSeat(p.pose) && !s.has(p) && !(s.rels.get(p) ?? []).some((r) => r.A && PLACE.includes(r.how))).length;
  return !s.inside ? { name: 'log', kind: 'log', seats: clamp(need, 1, 3) } : need > 1 ? { name: 'couch', kind: 'sofa', seats: Math.min(need, 5) } : { name: 'chair', kind: 'chair' };
}

export function layOut(s, { raw, nearWindow }) {
  const { m } = s, rels = (p) => s.rels.get(p) ?? [];
  // Something written with only numbers is left where the AI put it.
  if (s.room) {
    const r = s.room;
    if (s.keepRoom) { r.wide ??= 5; r.deep ??= 5; r.high ??= 2.8; } else { for (const [k, v] of Object.entries({ closed: true, openSide: undefined, at: undefined, turn: undefined, wide: num(r.wide) ? clamp(r.wide, 3.4, 11) : 5.2, deep: num(r.deep) ? clamp(r.deep, 3.4, 11) : 4.8, high: num(r.high) ? clamp(r.high, 2.35, 5) : 2.7 })) s.set(r, k, v); }
  }
  grow(s, rels, raw);
  onStands(s, rels, raw);
  coast(s);
  s.platform = m.parts.find((p) => p.kind === 'dock') ?? null;
  for (const p of m.parts) if (!p.kind && !raw(p) && isAloft(p.where) && !rels(p).some((r) => r.A && !isScenery(r.A) && ['on', 'in'].includes(r.how))) s.aloft.add(p);
  for (const p of s.aloft) lift(s, p);
  const far = m.parts.filter((p) => isScenery(p) || s.aloft.has(p) || p.kind === 'room' || p === s.tent || facts(p).far), single = far.filter((p) => p.kind === 'trees' && isSingle(p) && !raw(p) && !s.inside), road = m.parts.find((p) => p.kind === 'road');
  const flat = m.parts.filter((p) => facts(p).flat && !facts(p).platform && !facts(p).far), walls = m.parts.filter((p) => facts(p).wall !== undefined), hung = m.parts.filter((p) => facts(p).hang);
  const things = m.parts.filter((p) => !far.includes(p) && !flat.includes(p) && !walls.includes(p) && !hung.includes(p) && !alive(p) && !p.floats && !raw(p) && p !== s.platform);
  const onTop = (p) => { const r = rels(p)[0], a = r?.A; return a && !tooBig(s, p, a) && ['on', 'in'].includes(r.how) && !alive(a) && !facts(a).flat && !facts(a).platform && !facts(a).far && (!facts(p).seats || (facts(a).deck && fitsIn(s, p))) && (s.topOf(a) || facts(a).seats); };
  // A small thing that people gather around counts as furniture, unless it's on a table.
  const wanted = (p) => m.parts.some((q) => q !== p && rels(q).some((r) => r.A === p) && !isScenery(q) && (alive(q) || !isSmall(s.piece(q))));
  const small = things.filter((p) => onTop(p) || (isSmall(s.piece(p)) && !wanted(p)));
  for (const q of m.parts) for (const r of rels(q)) if (r.A && small.includes(r.A) && !small.includes(q) && rels(r.A)[0]?.A && !alive(rels(r.A)[0].A)) { const to = rels(r.A)[0].A; if (facts(r.A).screen && facts(r.A).big) s.under.add(to); r.how = ['front', 'at', 'on', 'around', 'beside'].includes(r.how) ? 'at' : r.how; r.A = to; }
  const large = things.filter((p) => !small.includes(p)), folk = m.parts.filter((p) => alive(p) && !raw(p));
  s.single = single;
  for (let round = 0; ; round++) {
    s.clearFloor();
    m.parts = s.parts = m.parts.filter((p) => !(p.added && CHAIRS.includes(p.kind) && !s.rels.has(p)));
    for (const p of m.parts) if (raw(p) && !isScenery(p) && p.kind !== 'room' && p !== s.tent) s.done.push(s.piece(p));
    if (road && !raw(road)) s.put(road, [0, 0.012, 0], 0);
    if (s.platform && !raw(s.platform)) s.put(s.platform, [0, 0, -0.6], 90);
    if (s.sea?.aboard && !raw(s.sea.aboard)) s.put(s.sea.aboard, [0, s.sea.y - 0.1, 0], -65);
    for (const p of walls) if (!raw(p) && s.room && m.parts.some((q) => q !== p && ((large.includes(q) || folk.includes(q)) && rels(q).some((r) => r.A === p) || s.targets.get(q)?.[0] === p))) s.pin(p, rels(p));
    for (const p of single) if (!rels(p).some((r) => r.A)) plantTree(s, p);
    let left = [...large, ...folk].filter((p) => !s.has(p));
    for (const g of rowsOf(s, left, rels)) if (g.every((p) => !rels(p).some((r) => r.A && left.includes(r.A)))) inRows(s, g);
    left = left.filter((p) => !s.has(p));
    const rank = (p) => (alive(p) ? 9 + (isPet(p) ? 1 : 0) + (rels(p).length ? 0 : 0.5) : p.kind === 'tent' ? 8 : rels(p).some((r) => r.how === 'wall') || (facts(p).wallSide && !rels(p).some((r) => r.A)) || p === s.focus ? 0 : facts(p).platform ? 0 : facts(p).lie ? 1 : ['sofa', 'bench', 'log', 'car', 'pickup', 'boat'].includes(p.kind) ? 2 : facts(p).around ? 3 : facts(p).seats ? 4 : 5);
    while (left.length) {
      const waits = (a, p) => a && a !== p && left.includes(a), ready = left.filter((p) => !rels(p).some((r) => waits(r.A, p) || waits(r.B, p)) && !(waits(s.targets.get(p)?.[0], p) && !alive(s.targets.get(p)[0]) && !rels(s.targets.get(p)[0]).some((r) => r.A === p))), p = (ready.length ? ready : left).reduce((a, b) => (rank(b) < rank(a) ? b : a));
      left = left.filter((q) => q !== p);
      if (alive(p)) placeOne(s, p, rels(p)); else setDown(s, p, rels(p));
      for (const t of single) if (!s.has(t) && rels(t).some((r) => r.A === p)) plantTree(s, t);
    }
    // A tight room grows a little. When that doesn't help, things move to where they fit.
    const fits = !s.room || s.tight < 0.12 || !s.room.closed, enough = round >= 6 || (s.room?.wide >= 9.4 && s.room?.deep >= 9.4);
    if (fits || enough || round >= 2) { const clear = makeRoom(s, raw); if (fits || enough || clear) break; }
    s.set(s.room, 'wide', Math.min(s.room.wide + (round % 2 ? 0.3 : 0.7), 9.5)); s.set(s.room, 'deep', Math.min(s.room.deep + (round % 2 ? 0.7 : 0.3), 9.5));
  }
  // Whoever looks at someone who came later turns to them now.
  for (const p of folk) if (!s.sits.has(p) && s.by.has(p) && s.targets.get(p)?.length && !['hug', 'lie-down', 'lie', 'sleep'].includes(p.pose)) s.put(p, p.at, s.stance(p, s.by.get(p) ?? {}, p.at[0], p.at[2], s.piece(p).yaw));
  // The rail of a hospital bed is folded down where a visitor sits.
  for (const a of m.parts) if (a.kind === 'hospital bed' && s.has(a) && !raw(a)) for (const p of s.people) if (s.has(p) && !lying(p.pose)) { const b = s.piece(a).rect(), z = (p.at[0] - b.x) * b.s + (p.at[2] - b.z) * b.c; if (Math.abs(z) < b.hz + 1) s.set(a, 'down', Math.sign(z) || 1); }
  for (const p of flat) if (!raw(p) && !s.has(p)) layDown(s, p, rels(p));
  if (s.room?.closed && !s.keepRoom) openWindows(s, nearWindow);
  if (s.room) for (const p of walls) if (!raw(p) && !s.has(p)) s.pin(p, rels(p));
  if (!s.room) for (const p of walls) if (!raw(p)) onHouse(s, p, rels(p));
  for (const p of hung) if (!raw(p)) s.hang(p, rels(p));
  // Small things last, the biggest first, each on what it was said to be on.
  const bulk = (p) => { const { min, max } = s.piece(p).size; return (max[0] - min[0]) * (max[2] - min[2]); };
  for (let left = small.filter((p) => !s.has(p)).sort((a, b) => bulk(b) - bulk(a)); left.length;) { const p = left.find((q) => !rels(q).some((r) => r.A && left.includes(r.A) && r.A !== q)) ?? left[0]; left = left.filter((q) => q !== p); setSmall(s, p, rels(p)); }
  makeRoom(s, raw, [...small, ...folk.filter((p) => !s.sits.has(p))]);
  scenery(s);
  if (!s.byHand) turnIn(s);
  for (const p of s.people) if (!s.byHand || !raw(p)) s.plant(p);
}

// ---------- sizes that depend on who uses them ----------
function grow(s, rels, raw) {
  const { m } = s, on = (a) => s.people.filter((p) => !raw(p) && rels(p).some((r) => r.A === a && PLACE.includes(r.how)));
  for (const a of m.parts) {
    if (!isThing(a) || raw(a)) continue;
    const n = on(a).length, dogs = m.parts.filter((p) => isPet(p) && rels(p).some((r) => r.A === a && ['on', 'in'].includes(r.how))).length, need = n + dogs * 1.5;
    if (['sofa', 'bench', 'log'].includes(a.kind)) s.set(a, 'seats', clamp(Math.max(Math.ceil(need), num(a.seats) ? a.seats : 2), 1, 7));
    if (['steps', 'dock', 'stage'].includes(a.kind) && need * 0.62 + 0.7 > (a.wide ?? 1.8)) s.set(a, 'wide', +(need * 0.62 + 0.7).toFixed(2));
    if (a.kind === 'bed' && on(a).filter((p) => lying(p.pose) || p.pose === 'sit' || !onSeat(p.pose)).length > 1) s.set(a, 'wide', Math.max(a.wide ?? 0, 1.7));
    if (facts(a).deck) { // its tailgate comes down for whoever sits in the back
      const back = new Set(m.parts.filter((p) => alive(p) && !raw(p) && rels(p).some((r) => r.A === a && (r.side === 'back' || r.how === 'on'))));
      for (let more = true; more;) { more = false; for (const p of m.parts) if (alive(p) && !raw(p) && !back.has(p) && !rels(p).some((r) => r.A && !alive(r.A)) && rels(p).some((r) => ['beside', 'left', 'right'].includes(r.how) && back.has(r.A)) && (isPet(p) || onSeat(p.pose))) { back.add(p); more = true; } }
      const sit = [...back].filter((p) => p.kind === 'person' && onGate(s, a, p.pose)).length, gate = Math.min(sit, 3);
      s.set(a, 'gate', gate || undefined); s.set(a, 'back', Math.min(back.size - gate, 4) || undefined);
    }
    if (a.kind === 'armchair' && n > 1) { s.set(a, 'kind', 'sofa'); s.set(a, 'seats', n); }
    if (a.kind === 'table' && !a.round && !s.groups.has(a)) { const l = m.parts.filter((p) => rels(p).some((r) => r.A === a && r.how === 'on')).length, side = Math.max(0, n - 2); s.set(a, 'wide', Math.max(a.wide ?? 1.3, side * 0.66 + 0.1, Math.min(1 + l * 0.07, 2.2))); }
  }
}
// Nobody puts a fridge on a counter or a TV on a game console.
function tooBig(s, p, a) {
  const P = s.piece(p).size, A = s.piece(a).size, long = (v) => Math.max(v.max[0] - v.min[0], v.max[2] - v.min[2]), i = facts(p);
  return !facts(a).flat && !facts(a).platform && (long(P) > long(A) * 1.75 + 0.1 || (!i.screen && (i.wallSide || i.lie || i.around) && P.max[1] - P.min[1] > 0.65));
}
// A cooler or a stool rides along in the back of a truck, a couch doesn't.
const fitsIn = (s, p) => { const { min, max } = s.piece(p).size; return Math.max(max[0] - min[0], max[2] - min[2]) < 0.75; };
// A TV stands on its cabinet, hangs on the wall, or has its own stand.
function onStands(s, rels, raw) {
  for (const p of s.parts) {
    if (p.kind !== 'tv' || raw(p)) continue;
    if (rels(p).some((r) => r.A && r.how === 'on' && isSmall(s.piece(r.A)))) s.rels.set(p, rels(p).filter((r) => !(r.A && r.how === 'on')));
    const stand = rels(p).find((r) => r.A && r.how === 'on'), c = s.parts.find((q) => q.kind === 'cabinet' && /tv|media|entertain|console/i.test(q.name));
    if (stand) s.set(p, 'bare', true);
    else if (rels(p).some((r) => r.how === 'wall') && /\bon the\b[^,]*\bwall\b|\bmounted\b|\bhang/i.test(p.where ?? '')) s.set(p, 'hung', true);
    else if (c) { if (!rels(c).some((r) => ['wall', 'corner'].includes(r.how))) s.rels.set(c, [{ how: 'wall', wall: rels(p).find((r) => r.wall)?.wall ?? 'any' }]); s.rels.set(p, [{ how: 'on', to: c.name, A: c }]); s.set(p, 'bare', true); }
  }
}
const isSingle = (p) => !p.list && !p.scatter && (Number(p.count) === 1 || (!Number(p.count) && /\b(tree|oak|pine|palm|maple|willow|mango|banyan|birch)\b(?!s)/i.test(p.name)));
function plantTree(s, p) {
  const r = s.rels.get(p)?.find((x) => x.A && s.has(x.A)), h = num(p.height) ? p.height : p.style === 'palm' ? 5.2 : 4.4, a = r && s.piece(r.A).rect(), over = r && ['above', 'over'].includes(r.how);
  const way = a ? (r.how === 'behind' || over ? [-a.c, a.s] : r.how === 'front' ? [a.c, -a.s] : [a.s, a.c]) : [0.45, -0.9], off = a ? (['behind', 'front'].includes(r.how) || over ? a.hx : a.hz) + 0.9 : 2.1, c = a ? [a.x, a.z] : [0, 0];
  s.set(p, 'list', [[+(c[0] + way[0] * off).toFixed(2), 0, +(c[1] + way[1] * off).toFixed(2), h]]);
  s.done.push(s.piece(p));
}

// ---------- rows, roads and water ----------
// Desks in a classroom, chairs before a stage: several of the same, all facing one way.
function rowsOf(s, left, rels) {
  const by = new Map();
  for (const p of left) { const g = s.groups.get(p); if (g && g.n > 1 && !alive(p) && (facts(p).seats || facts(p).around || p.kind === 'desk') && !rels(p).some((r) => ['around', 'at', 'wall', 'beside', 'on'].includes(r.how) && (r.A || r.wall)) && (g.n > 2 || s.targets.get(p)?.length) && !(facts(p).seats && s.parts.some((q) => facts(q).around))) by.set(g.key, [...(by.get(g.key) ?? []), p]); }
  return [...by.values()];
}
function inRows(s, group) {
  const n = group.length, p0 = group[0], T = s.targets.get(p0)?.[0], t = T && s.pointOf(T), { min, max } = s.piece(p0).size, table = !facts(p0).seats, c = s.centre;
  const yaw = t ? Math.round(toward(t[0] - c[0], t[2] - c[1]) / 90) * 90 : 90, [fx, fz] = ahead(yaw), q = [Math.sin(rad(yaw)), Math.cos(rad(yaw))], cols = n <= 3 ? n : n === 4 ? 2 : n <= 9 ? 3 : 4, rows = Math.ceil(n / cols), wide = max[2] - min[2] + (table ? 0.65 : 0.14), deep = max[0] - min[0] + (table ? 0.95 : 0.5), first = 2.5;
  const at = t ? [t[0] - fx * first, t[2] - fz * first] : [c[0] + (fx * (rows - 1) * deep) / 2, c[1] + (fz * (rows - 1) * deep) / 2], mid = t ? (s.inside ? 0 : at[0] * q[0] + at[1] * q[1]) : 0;
  const base = t && s.inside ? [at[0] * Math.abs(fx) + mid, at[1] * Math.abs(fz) + mid] : at;
  group.forEach((p, i) => { const row = Math.floor(i / cols), k = (i % cols) - (Math.min(cols, n - row * cols) - 1) / 2; s.fit(p, [{ how: 'spot', at: [base[0] - fx * row * deep + q[0] * k * wide, base[1] - fz * row * deep + q[1] * k * wide], yaw, firm: 1.4 }]); });
}
// Where something goes on or along a road, which runs from left to right.
function byRoad(s, p, r) {
  const g = s.groups.get(p), i = g ? g.i - (g.n - 1) / 2 : 0, drives = ['car', 'pickup', 'bicycle', 'scooter'].includes(p.kind), { min, max } = s.piece(p).size, half = (s.parts.find((q) => q.kind === 'road')?.deep ?? 6) / 2, wide = Math.max(max[2] - min[2] + 1, p.kind === 'street lamp' ? 8 : 0);
  if (['on', 'in', 'at', 'middle'].includes(r.how) && (drives || alive(p) || !g)) return { how: 'spot', at: [i * 5, drives ? half / 2 - 0.1 : 0], yaw: drives ? 0 : undefined };
  return { how: 'spot', at: [i * wide + (g ? 0 : 1.5), -(half + 0.35 - min[0])], yaw: alive(p) ? undefined : -90, firm: 1.2 };
}
function toWater(s, p, r) {
  const { dir, side, off, y, low, pool, mid } = s.sea, g = s.groups.get(p), i = g ? g.i : 0, on = (a, b) => [dir[0] * a + side[0] * b, dir[1] * a + side[1] * b];
  if (alive(p)) { const at = pool ? [mid[0] + i * 0.9 - 0.6, mid[1] + 0.5] : on(off + 1.5, i * 0.9); s.fit(p, [{ how: 'spot', at, yaw: s.targets.get(p)?.length ? undefined : toward(-dir[0], -dir[1]) }], { y: low }); if (onSeat(p.pose) || onFloor(p.pose)) s.set(p, 'pose', 'stand'); return true; }
  const dock = s.platform && s.piece(s.platform).rect(), at = pool ? mid : dock ? [dock.x + (dock.hz + 2.2) * (i % 2 ? -1 : 1), dock.z - 0.9 - i] : on(off + 5, 3 + i * 3);
  return s.fit(p, [{ how: 'spot', at, yaw: toward(...dir) + (i % 2 ? 14 : -9) }], { y: y - 0.08 });
}

// ---------- furniture and other large things ----------
// Where a thing goes when nothing was said about it, or not enough.
function usual(s, p) {
  const f = s.focus && s.focus !== p && s.has(s.focus) ? s.focus : null, i = facts(p), here = (...kinds) => s.parts.find((q) => q !== p && kinds.includes(q.kind) && s.has(q)), sofa = here('sofa', 'armchair'), table = here('table');
  if (i.rail) return [{ how: 'side', side: 'back' }];
  if (p.kind === 'tent') return [{ how: 'spot', at: [s.heart[0] - 1.6, s.heart[1] - 4.4], firm: 0.5 }];
  if (['house', 'shop'].includes(p.kind)) return [{ how: 'spot', at: [s.heart[0] + 1, s.heart[1] - 6], yaw: -90, firm: 0.5 }];
  if (!s.inside) return p.kind === 'fence' ? [{ how: 'spot', at: [0, -5], yaw: -90 }] : i.seats && f && !i.big && !['bicycle', 'scooter'].includes(p.kind) ? [{ how: f.kind === 'fire' ? 'around' : 'front', A: f }] : [{ how: 'middle' }];
  if (p.kind === 'nightstand' && here('bed', 'hospital bed')) return [{ how: 'beside', A: here('bed', 'hospital bed') }];
  if (i.wallSide || i.lie) return [{ how: 'wall', wall: 'any' }];
  if (p.kind === 'coffee table' && sofa) return [{ how: 'front', A: sofa }];
  if (['chair', 'stool', 'bench'].includes(p.kind) && table) return [{ how: 'around', A: table }];
  if (i.seats) return f && !facts(f).seats ? [{ how: 'front', A: f }] : [{ how: 'middle' }];
  return [{ how: i.around || p.kind === 'fire' || s.focus === p ? 'middle' : 'corner' }];
}
function setDown(s, p, rels) {
  const i = facts(p), road = rels.find((r) => r.A?.kind === 'road'), sea = rels.find((r) => r.A?.kind === 'water');
  if (sea && s.sea && isAfloat(s, p, s.sea.part)) return toWater(s, p, sea);
  if (road || (!rels.length && !s.inside && ['car', 'pickup', 'street lamp', 'scooter', 'mailbox', 'sign'].includes(p.kind) && s.parts.some((q) => q.kind === 'road'))) return s.fit(p, [byRoad(s, p, road ?? { how: ['car', 'pickup', 'scooter'].includes(p.kind) ? 'on' : 'beside' })]);
  const base = rels.find((r) => ['on', 'in', 'at', 'middle'].includes(r.how) && facts(r.A ?? {}).platform && s.has(r.A))?.A ?? sameBase(s, rels);
  let use = rels.filter((r) => r.A !== base && (!r.A || s.has(r.A)) && r.how !== 'faces').map((r) => {
    if (!r.A) return r;
    if (r.A.kind === 'fire' && ['beside', 'at', 'against', 'on', 'around', 'front'].includes(r.how)) return { ...r, how: 'around' };
    if (r.how === 'against') return { ...r, how: 'beside' };
    if (r.how === 'under' && i.seats && facts(r.A).around) return { ...r, how: 'around' };
    if (r.how === 'at') return { ...r, how: i.seats && facts(r.A).around ? 'around' : 'front' };
    // Nothing large stands on a counter: it goes next to it.
    return ['on', 'under', 'above', 'in'].includes(r.how) ? { ...r, how: facts(r.A).flat || facts(r.A).platform || isScenery(r.A) || !isThing(r.A) ? 'middle' : 'beside' } : r;
  }).filter((r) => r.how !== 'hang' && !(r.how === 'floor' && rels.length > 1));
  if (base && !use.length) { const g = s.groups.get(p), k = g ? (g.i - (g.n - 1) / 2) / Math.max(1, (g.n - 1) / 2) : 0, b = s.piece(base).rect(); use = [k ? { how: 'spot', at: [b.x + b.s * k * b.hz * 0.8, b.z + b.c * k * b.hz * 0.8], yaw: s.piece(base).yaw } : { how: 'middle', A: base }]; }
  if (!use.length || use.every((r) => r.how === 'floor')) use = usual(s, p);
  if (use.some((r) => r.how === 'wall' || r.how === 'corner') && !s.room) use = [{ how: s.tent ? 'middle' : 'spot', at: [-2, -2], firm: 0.4 }];
  // A couch that faces the TV stands where you'd watch it from.
  const t = s.targets.get(p)?.[0], thing = t && typeof t === 'object' && !Array.isArray(t) && !isScenery(t) && s.has(t) ? t : null;
  if (i.seats && !i.wallSide && !i.big && !use.some((r) => ['front', 'around', 'wall', 'beside', 'left', 'right', 'across', 'spot'].includes(r.how))) { const f = thing ?? (s.focus && s.focus !== p && s.has(s.focus) && facts(s.focus).screen ? s.focus : null); if (f && !use.some((r) => r.A === f)) use.unshift({ how: 'front', A: f }); }
  if (i.seats && use[0]?.how === 'around' && facts(use[0].A).around) { // a chair at a table takes one of its places
    const slot = s.free(use[0].A).sort((a, b) => (a.end ? 0.3 : 0) + a.z * 0.2 - (b.end ? 0.3 : 0) - b.z * 0.2)[0];
    if (slot) { s.take(use[0].A, slot, null); return s.put(p, [slot.x, slot.y, slot.z], slot.yaw); }
  }
  // Around a table, people need space for their chairs.
  const chairs = i.around && p.kind !== 'coffee table' && s.parts.some((q) => (onSeat(q.pose) || facts(q).seats) && (s.rels.get(q) ?? []).some((r) => r.A === p && PLACE.includes(r.how)));
  s.fit(p, use, { on: base, gap: chairs ? 0.5 : 0.02, skip: new Set([base, use[0]?.how === 'middle' ? use[0].A : null].filter(Boolean)) });
  // Nothing tall goes between people and what they watch.
  const f = i.seats && s.focus && s.has(s.focus) && facts(s.focus).screen ? s.piece(s.focus) : null;
  if (f && Math.hypot(f.at[0] - p.at[0], f.at[2] - p.at[2]) < 4.5) { const [ax, , az] = f.spot(...facts(s.focus).screen.at), [bx, , bz] = p.at, yaw = toward(bx - ax, bz - az), len = Math.hypot(bx - ax, bz - az); s.lanes.push({ x: (ax + bx) / 2, z: (az + bz) / 2, c: Math.cos(rad(yaw)), s: Math.sin(rad(yaw)), hx: len / 2, hz: 0.55, low: 0.6, high: 1.5, of: p }); }
}

// ---------- people and animals ----------
function newSeat(s, p, how) {
  const a = s.add(seatFor(s)); s.targets.set(a, s.targets.get(p) ?? []);
  setDown(s, a, how);
  return s.seat(p, { how: 'on', A: a }, []);
}
// Next to someone on the stage is on the stage too.
const sameBase = (s, rels) => rels.map((r) => r.A && ['beside', 'left', 'right', 'front', 'behind', 'across', 'between'].includes(r.how) && s.bases.get(r.A)).find(Boolean);
function placeOne(s, p, rels) {
  if (p.was?.pose !== undefined) p.pose = p.was.pose;
  const pose = p.pose, person = p.kind === 'person', sea = rels.find((r) => r.A?.kind === 'water');
  if (sea && s.sea && !s.sea.aboard && isAfloat(s, p, s.sea.part) && person) return toWater(s, p, sea);
  const has = rels.filter((r) => !r.A || s.has(r.A) || r.A.kind === 'road').map((r) => {
    // "At the desks" means whichever of them is still free.
    const g = r.A && s.groups.get(r.A);
    if (!g || r.nth || alive(r.A)) return r;
    const all = s.parts.filter((q) => s.groups.get(q)?.key === g.key && s.has(q)).sort((a, b) => (s.taken.get(a)?.size ?? 0) - (s.taken.get(b)?.size ?? 0));
    return { ...r, A: all[0] ?? r.A };
  });
  const seats = (a) => a && !alive(a) && !isScenery(a) && facts(a).far === undefined && (!facts(a).flat || facts(a).platform);
  const r = has.find((x) => seats(x.A) && PLACE.includes(x.how)), work = r && facts(r.A).seats && !facts(r.A).deck && ['drive', 'ride', 'type'].includes(facts(r.A).seats[0].pose);
  // On a seat, in a bed, at a table. On a dock or a stage only those who sit take a seat.
  if (person && r && !(facts(r.A).platform && !onSeat(pose)) && !(['at', 'around'].includes(r.how) && facts(r.A).seats && !onSeat(pose) && !onFloor(pose) && !work) && s.slotsOf(r.A).length && s.seat(p, r, rels)) return;
  // The same seat as the person they are next to.
  const next = has.find((x) => ['beside', 'left', 'right'].includes(x.how) && s.sits.get(x.A) && !s.sits.get(x.A).slot.lie);
  if (person && next && !r && onSeat(pose) && s.free(s.sits.get(next.A).a).length && s.seat(p, { how: 'on', A: s.sits.get(next.A).a }, rels)) return;
  if (person && onSeat(pose) && !(r && facts(r.A).platform)) {
    // Sitting, but nobody said on what: a free seat close by, or a new one.
    const by = has.find((x) => x.A && s.has(x.A)), c = by ? s.piece(by.A).middle : [s.heart[0], 0, s.heart[1]];
    const open = r ? null : s.parts.filter((a) => !alive(a) && s.has(a) && (facts(a).seats || (facts(a).around && a.kind !== 'coffee table')) && !facts(a).platform && s.free(a).some((t) => !t.lie)).map((a) => ({ a, d: Math.hypot(s.piece(a).middle[0] - c[0], s.piece(a).middle[2] - c[2]) })).sort((x, y) => x.d - y.d)[0];
    if (open && s.seat(p, { how: facts(open.a).seats ? 'on' : 'at', A: open.a }, rels)) return;
    const ground = s.tent || (!s.inside && (pose === 'sit' || pose === 'sit-slump')) || (r && facts(r.A).flat);
    if (!ground && newSeat(s, p, r ? [{ how: 'beside', A: r.A }] : has)) return;
    s.set(p, 'pose', 'sit-cross');
  }
  // Whoever lies down gets the bed, unless the words put them somewhere else.
  if (person && lying(pose) && !has.some((x) => x.how === 'floor' || (x.A && (facts(x.A).lie || facts(x.A).seats || facts(x.A).flat) && PLACE.includes(x.how)))) {
    const bed = s.parts.find((a) => s.has(a) && facts(a).lie && s.free(a).some((t) => t.lie));
    if (bed && s.seat(p, { how: 'on', A: bed }, rels)) return;
  }
  if (!person && r && facts(r.A).seats && !facts(r.A).platform) { // a dog on the couch or the bed
    const by_ = rels.find((x) => x !== r && s.sits.get(x.A)?.a === r.A), open = facts(r.A).deck && (r.side === 'back' || !by_ || s.sits.get(by_.A).slot.open), A = s.piece(r.A), free = s.free(r.A).filter((t) => !t.lie && (!facts(r.A).deck || (open ? t.floor : !t.open))), top = facts(r.A).lie ? facts(r.A).lie[0].at[1] : null;
    if (free.length || top) {
      const by = rels.find((x) => x !== r && s.sits.get(x.A)), n = by && s.sits.get(by.A).slot, slot = top ? null : free.sort((a, b) => (n ? Math.hypot(a.x - n.x, a.z - n.z) - Math.hypot(b.x - n.x, b.z - n.z) : 0))[0], q = A.spot(0.55, 0, 0.22), [x, y, z] = slot ? [slot.x, slot.y, slot.z] : [q[0], A.at[1] + top, q[2]];
      if ((pose === 'walk' || pose === 'stand') && !slot?.floor) s.set(p, 'pose', 'lie');
      if (slot) s.take(r.A, slot, p);
      return s.put(p, [x, y, z], top || (slot.floor && p.pose !== 'lie' && p.pose !== 'sleep') ? A.yaw + 180 : p.pose === 'sit' ? A.yaw : A.yaw + 90);
    }
  }
  if (person && onSeat(p.pose)) s.set(p, 'pose', 'sit-cross');
  if (person && ['lie', 'sleep'].includes(p.pose)) s.set(p, 'pose', 'lie-down');
  // Somewhere on the floor, the grass, a blanket or a stage.
  const base = has.find((x) => x.A && s.has(x.A) && facts(x.A).platform && ['on', 'in', 'at', 'middle'].includes(x.how))?.A ?? sameBase(s, has), mat = has.find((x) => x.A && facts(x.A).flat && !facts(x.A).far && !facts(x.A).platform && ['on', 'in', 'at', 'middle'].includes(x.how));
  let use = has.filter((x) => x !== mat && x.A !== base && !(x.how === 'floor' && has.length > 1) && x.how !== 'hang').map((x) => {
    if (!x.A) return x.how === 'wall' && !s.room ? null : ['wall', 'corner', 'side', 'middle', 'floor', 'near', 'far'].includes(x.how) ? x : null;
    if (x.A.kind === 'road') return byRoad(s, p, x);
    if (isScenery(x.A)) return s.has(x.A) ? { ...x, how: x.how === 'behind' ? 'behind' : 'front' } : null;
    if (facts(x.A).rail && x.how !== 'far') return { ...x, how: 'behind' };
    if (x.A.kind === 'fire') return { ...x, how: 'around' };
    if (['against', 'at', 'on', 'in', 'under', 'above'].includes(x.how)) return { ...x, was: x.how, how: facts(x.A).lie ? 'beside' : 'front' };
    return x;
  }).filter(Boolean);
  if (mat && !use.length) use = s.has(mat.A) ? [{ how: 'middle', A: mat.A }] : [];
  if (!use.length && base) use = [{ how: 'middle', A: base }];
  if (!use.length) {
    const other = s.done.filter((o) => alive(o.part)).at(-1)?.part, f = s.focus && s.has(s.focus) ? s.focus : null, seat = s.inside && onFloor(p.pose) && s.parts.find((q) => s.has(q) && facts(q).seats && !facts(q).wallSide);
    use = [other ? { how: 'beside', A: other } : f?.kind === 'fire' ? { how: 'around', A: f } : seat ? { how: 'front', A: seat } : f && !facts(f).seats ? { how: 'front', A: f } : { how: s.inside ? 'floor' : 'middle' }];
  }
  s.fit(p, use, { on: base, skip: new Set([base, mat?.A].filter(Boolean)) });
  if (person && p.pose === 'hug') {
    const o = use.find((x) => x.A?.kind === 'person')?.A ?? s.people.find((q) => q !== p && s.has(q) && Math.hypot(q.at[0] - p.at[0], q.at[2] - p.at[2]) < 1.4);
    if (o && ['stand', 'hug', 'arms-up', 'wave', 'slump'].includes(o.pose)) { const q = s.piece(o), [fx, fz] = ahead(q.yaw); s.put(p, [q.at[0] + fx * 0.33, q.at[1], q.at[2] + fz * 0.33], q.yaw + 180); if (o.pose !== 'hug') s.set(o, 'pose', 'hug'); }
  }
}
// Two people watching the same view turn a little toward each other, as people do.
function turnIn(s) {
  const watch = s.people.filter((p) => { const t = s.eyes.get(p)?.[0]; return s.has(p) && !s.body.get(p)?.length && !['drive', 'ride', 'type'].includes(p.pose) && !lying(p.pose) && s.eyes.get(p)?.some((v) => Array.isArray(v) || (isScenery(v) && v.kind !== 'fire')) && t; }), was = new Map(watch.map((p) => [p, s.piece(p).yaw]));
  for (const p of watch) {
    const by = watch.filter((q) => q !== p && Math.abs(between(was.get(q), was.get(p))) < 45).map((q) => ({ q, d: Math.hypot(q.at[0] - p.at[0], q.at[2] - p.at[2]) })).filter((x) => x.d < 1.7).sort((a, b) => a.d - b.d)[0]?.q;
    if (by) s.put(p, p.at, was.get(p) + clamp(between(toward(by.at[0] - p.at[0], by.at[2] - p.at[2]), was.get(p)), -1, 1) * 25);
  }
}

// ---------- rugs, windows, walls and small things ----------
function layDown(s, p, rels) {
  const r = rels.find((x) => x.A && s.has(x.A)), a = r?.A, on = s.people.filter((q) => s.has(q) && (s.rels.get(q) ?? []).some((x) => x.A === p)), sofa = s.parts.find((q) => ['sofa', 'armchair'].includes(q.kind) && s.has(q)), P = s.piece(p);
  const load = rels.find((x) => x.A && s.has(x.A) && facts(x.A).deck && ['on', 'in', 'at', 'middle'].includes(x.how));
  if (load) { // spread out in the back of a truck, between its sides
    const { x, y, z } = facts(load.A).top, A = s.piece(load.A);
    for (const [k, l] of [['wide', z], ['deep', x]]) s.set(p, k, +Math.min(num(p[k]) ? p[k] : 9, l[1] - l[0]).toFixed(2));
    return s.put(p, A.spot((x[0] + x[1]) / 2, y, 0), A.yaw);
  }
  let c = s.heart, yaw = 90;
  if (on.length) { c = [0, 2].map((k) => on.reduce((n, q) => n + q.at[k], 0) / on.length); yaw = s.piece(on[0]).yaw; } else if (a && alive(a)) { const A = s.piece(a); c = [A.middle[0], A.middle[2]]; yaw = A.yaw; } else if (a ?? sofa) { const A = s.piece(a ?? sofa), [fx, fz] = ahead(A.yaw), b = A.rect(), off = ['under', 'middle', 'on'].includes(r?.how) || facts(a ?? sofa).around ? 0 : b.hx + P.size.max[0] - 0.3; yaw = A.yaw; c = [b.x + fx * off, b.z + fz * off]; }
  yaw = Math.round(yaw / 90) * 90;
  if (s.room) { const q = P.rect(0, [0, 0, 0], yaw), rx = q.hx * Math.abs(q.c) + q.hz * Math.abs(q.s), rz = q.hx * Math.abs(q.s) + q.hz * Math.abs(q.c), { w, d } = s.size; c = [clamp(c[0], -(w / 2 - rx - 0.05), Math.max(0, w / 2 - rx - 0.05)), clamp(c[1], -(d / 2 - rz - 0.05), Math.max(0, d / 2 - rz - 0.05))]; }
  s.put(p, [c[0], s.floorAt(...c), c[1]], yaw);
}
function openWindows(s, nearWindow) {
  const r = s.room, want = r.was?.windows ?? r.windows ?? (r.window ? [r.window] : null), curtains = typeof r.curtains === 'string' ? r.curtains : undefined, sides = /back|left|right|front/;
  const outside = nearWindow.length || s.parts.some((p) => isScenery(p) && !['lights', 'specks', 'ground'].includes(p.kind));
  const l = Array.isArray(want) ? want : num(want) ? Array.from({ length: clamp(Math.round(want), 0, 4) }, () => ({})) : typeof want === 'string' ? [want] : want && typeof want === 'object' ? [want] : outside ? [{}] : [];
  s.windows(l.slice(0, 5).map((w) => (typeof w === 'string' ? { wall: sides.exec(w)?.[0], near: find(w.replace(/.*\b(?:behind|by|near|above|over|next to|beside)\b/, ''), s.parts.filter((p) => p.kind !== 'room')) } : { ...w, wall: sides.exec(w?.wall ?? '')?.[0] })).map((w, i) => ({ curtains, ...w, near: w.near ?? nearWindow[i] })));
}
function onHouse(s, p, rels) {
  const a = rels.find((r) => r.A && s.has(r.A))?.A ?? s.parts.find((q) => ['house', 'shop'].includes(q.kind) && s.has(q));
  if (p.kind === 'bunting') return s.put(p, [s.heart[0], 2.6, s.heart[1] - 1.2], -90);
  if (!a) return setDown(s, p, []);
  const A = s.piece(a), [fx, fz] = ahead(A.yaw), r = A.rect();
  return s.put(p, [r.x + fx * (r.hx + 0.02), Math.min(facts(p).wall, A.world.max[1] - 0.3), r.z + fz * (r.hx + 0.02)], A.yaw);
}
const TABLES = ['table', 'coffee table', 'desk', 'counter', 'cabinet', 'nightstand', 'bookcase'];
function setSmall(s, p, rels) {
  const on = rels.find((r) => r.A && s.has(r.A) && !alive(r.A) && ['on', 'in', 'at', 'under', 'above', 'middle'].includes(r.how)), base = on && facts(on.A).platform ? on.A : null;
  if (on?.how === 'under') {
    const A = s.piece(on.A), [x, , z] = A.middle, { min, max } = s.piece(p).size, above = Math.min(...A.world.list.filter((b) => b.min[0] < x && b.max[0] > x && b.min[2] < z && b.max[2] > z).map((b) => b.min[1]));
    return above > max[1] - min[1] ? s.fit(p, [{ how: 'middle', A: on.A }], { skip: new Set([on.A]) }) : s.fit(p, [{ how: 'beside', A: on.A }]); // it has to fit under there
  }
  if (on && isSmall(s.piece(on.A)) && !facts(on.A).top) { const A = s.piece(on.A); return s.put(p, [A.middle[0], A.world.max[1] - (p.kind === 'candle' ? 0.02 : 0), A.middle[2]], A.yaw); }
  if (on && !base && !facts(on.A).flat && s.rest(p, on, rels)) return;
  // Next to or in front of someone at a table means on that table.
  const by = rels.find((r) => r.A && s.has(r.A) && alive(r.A) && ['front', 'beside', 'left', 'right', 'on', 'at'].includes(r.how));
  if (!on && !rels.some((r) => ['floor', 'corner', 'wall'].includes(r.how)) && !LOOSE.includes(p.kind)) {
    const c = by ? s.piece(by.A).at : [s.heart[0], 0, s.heart[1]], built = (q) => !q.kind && s.topOf(q)?.y > 0.3 && s.topOf(q).y < 1.1 && !isSmall(s.piece(q)), t = s.parts.filter((q) => s.has(q) && (TABLES.includes(q.kind) || built(q))).map((q) => ({ q, d: Math.hypot(s.piece(q).middle[0] - c[0], s.piece(q).middle[2] - c[2]) - (facts(q).around ? 0.6 : 0) })).sort((a, b) => a.d - b.d)[0];
    if (t && t.d < (by ? 1.15 : 4) && s.rest(p, { how: 'on', A: t.q }, rels)) return;
  }
  const mat = on && facts(on.A).flat && !base ? on.A : null, floor = rels.filter((r) => r.A !== base && r.A !== mat && (r.A ? s.has(r.A) : !['floor', 'hang'].includes(r.how))).map((r) => (['on', 'in', 'at', 'against', 'above'].includes(r.how) ? { ...r, how: r.A ? 'beside' : 'wall' } : r)), near = s.done.find((o) => alive(o.part))?.part;
  s.fit(p, floor.length ? floor : mat ? [{ how: 'middle', A: mat }] : base ? [{ how: 'middle', A: base }] : near ? [{ how: 'beside', A: near }] : [{ how: 'floor' }], { on: base, skip: new Set([base, mat].filter(Boolean)) });
  if (facts(p).lean) leanOn(s, p);
}
// A guitar or a bat leans on whatever solid thing is nearest.
function leanOn(s, p) {
  const c = [p.at[0], p.at[2]], t = s.done.filter((o) => o.part !== p && !alive(o.part) && !isScenery(o.part) && !facts(o.part).flat && facts(o.part).wall === undefined && o.world.max[1] > 0.6).map((o) => { const r = o.rect(); return { o, r, d: Math.hypot(r.x - c[0], r.z - c[1]) }; }).sort((a, b) => a.d - b.d)[0];
  if (!t || t.d > 2.2) return;
  const { r } = t, lx = (c[0] - r.x) * r.c - (c[1] - r.z) * r.s, lz = (c[0] - r.x) * r.s + (c[1] - r.z) * r.c, end = Math.abs(lz) / r.hz > Math.abs(lx) / r.hx, k = end ? Math.sign(lz) || 1 : Math.sign(lx) || 1, off = 0.2;
  const [x, z] = end ? [clamp(lx, -r.hx + 0.1, r.hx - 0.1), k * (r.hz + off)] : [k * (r.hx + off), clamp(lz, -r.hz + 0.1, r.hz - 0.1)], yaw = t.o.yaw + (end ? (k > 0 ? -90 : 90) : k > 0 ? 0 : 180);
  s.put(p, [r.x + x * r.c + z * r.s, 0, r.z - x * r.s + z * r.c], yaw); s.set(p, 'turn', [0, p.turn[1], 11]);
}
