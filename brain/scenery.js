// What is far away or all around: mountains, water, trees, a city. The AI only
// says roughly where ("ahead", "behind", "outside the window"), and this fills in
// the rest, so nothing far away ends up in the middle of a room.
import { random } from '../src/shapes.js';
import { point } from './measure.js';

const rad = (a) => (a * Math.PI) / 180, lerp = (a, b, k) => a + (b - a) * k;
// 0 is ahead (−z), 90 to the left, 180 behind, −90 to the right.
const spin = ([x, y, z], a) => [x * Math.cos(rad(a)) + z * Math.sin(rad(a)), y, -x * Math.sin(rad(a)) + z * Math.cos(rad(a))].map((v) => +v.toFixed(2));
const flat = ([x, z], a) => { const p = spin([x, 0, z], a); return [p[0], p[2]]; };
const box = (from, to, a) => { const [p, q] = [flat(from, a), flat(to, a)]; return { from: [Math.min(p[0], q[0]), Math.min(p[1], q[1])], to: [Math.max(p[0], q[0]), Math.max(p[1], q[1])] }; };
const said = (p) => String(p.where ?? '').toLowerCase();
const way = (t, otherwise) => (/\b(all )?(around|everywhere)\b/.test(t) ? 'around' : /behind|back/.test(t) ? 180 : /left/.test(t) ? 90 : /right/.test(t) ? -90 : /ahead|front|far|distance|horizon|background/.test(t) ? 0 : otherwise);
const plain = (p) => !['list', 'scatter', 'from', 'to', 'at'].some((k) => p[k] !== undefined);

const filler = (s) => (p, o) => { for (const [k, v] of Object.entries(o)) if (p[k] === undefined || p.was?.[k] !== undefined) s.set(p, k, v); };
const firstWindow = (s) => (Array.isArray(s.room?.windows) ? s.room.windows.find((w) => w?.at)?.wall : undefined);
const windowSide = (s) => (s.inside ? { back: 0, left: 90, right: -90, front: 180 }[firstWindow(s)] ?? 0 : 0);
const POOL = /pool|pond|puddle|fountain|bath/;
// The water comes first: where the shore runs decides where everything else can be.
export function coast(s) {
  const { parts } = s, set = filler(s), sea = parts.find((p) => p.kind === 'water');
  s.sea = null;
  if (!sea || !plain(sea) || (s.byHand && !sea.where)) return;
  const on = (p, l) => (s.rels.get(p) ?? []).some((r) => r.A && l.includes(r.A)), dock = parts.find((p) => p.kind === 'dock'), boat = parts.find((p) => p.kind === 'boat' && !/shore|beach|sand|dock|ground|grass|roof/.test(said(p))), aboard = boat && s.people.some((p) => on(p, [boat]));
  if (POOL.test(String(sea.name).toLowerCase()) && !s.inside && !dock) {
    const [w, d] = Array.isArray(sea.size) && sea.size[0] < 30 ? [sea.size[0], sea.size.at(-1)] : [5.4, 3.4], z = -(2.1 + d / 2), rim = (x, y, a, b) => ({ shape: 'box', size: [a, 0.12, b], at: [x, 0.05, y], color: '#d9d2c4' });
    set(sea, { at: [0, 0.035, z], size: [w, d], waves: 0.02 });
    s.sea = { part: sea, y: 0.035, pool: true, dir: [0, -1], side: [1, 0], off: 2.1, mid: [0, z], low: -0.75 };
    s.set(s.add({ name: `edge of ${sea.name}`, parts: [rim(0, d / 2 + 0.14, w + 0.56, 0.28), rim(0, -d / 2 - 0.14, w + 0.56, 0.28), rim(w / 2 + 0.14, 0, 0.28, d), rim(-w / 2 - 0.14, 0, 0.28, d)] }), 'at', [0, 0, z]);
    return;
  }
  const a = s.inside ? windowSide(s) : way(said(sea), 0), all = !!dock || aboard || a === 'around', turn = all ? 0 : a, close = /edge|close|near|beside|by|next/.test(said(sea)) || parts.some((p) => p !== sea && !isAfloat(s, p, sea) && on(p, [sea]));
  const near = s.inside ? Math.max(s.room.wide, s.room.deep) / 2 + 5 : 0, off = s.inside ? near + 14 : all ? 0 : close ? 2.7 : 5.2, y = dock ? -0.55 : s.inside ? -1.2 : -0.28, deep = 220, d = spin([0, 0, -1], turn), q = spin([1, 0, 0], turn);
  set(sea, { at: all ? [0, y, 0] : spin([0, y, -(off + deep / 2 - 6)], turn), turn: [0, all ? 0 : turn, 0], size: [360, all ? 360 : deep], waves: 0.12, ...(!all && { near: [0, deep / 2 - 16] }) });
  s.sea = { part: sea, y, all, way: turn, aboard: aboard ? boat : null, dir: [d[0], d[2]], side: [q[0], q[2]], off: dock ? -(dock.deep ?? 6) / 2 + 0.6 : aboard ? -34 : off, low: y - 0.3 };
}
export const isAfloat = (s, p, sea) => (s.rels.get(p) ?? []).some((r) => r.A === sea && ['on', 'in', 'middle'].includes(r.how));

export function scenery(s) {
  const { m, parts } = s, side = windowSide(s), near = s.inside ? Math.max(s.room.wide, s.room.deep) / 2 + 5 : 0, set = filler(s), sea = s.sea && !s.sea.pool ? s.sea.part : null, shore = s.sea ?? {};
  s.shore = sea ? s.sea : null;
  if (!s.byHand && !s.inside && !s.tent && !parts.some((p) => p.kind === 'ground' || p.kind === 'dock') && !sea) s.add({ name: 'the ground', kind: 'ground', color: '#86a066' });
  if (sea && !parts.some((p) => p.kind === 'ground')) s.add({ name: 'the shore', kind: 'ground', color: '#b9a57c' });
  for (const p of parts) {
    if (s.byHand && !p.where) continue;
    const w = said(p), a = s.inside ? side : way(w, 0), rnd = random([...String(p.name)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 3));
    const anchor = (s.rels.get(p) ?? []).find((r) => r.A && s.has(r.A)), turn = a === 'around' ? 0 : a;
    if (p.kind === 'ground') { set(p, { size: s.inside ? [120, 120] : [110, 110], at: s.inside ? [0, -0.14, 0] : [0, 0, 0], flat: 9, bumps: 0.4 }); if (sea) s.set(p, 'shore', { way: shore.way, off: shore.off }); } else if (p.kind === 'peaks' && !p.list) set(p, { turn: [0, turn, 0], list: Array.from({ length: a === 'around' ? 13 : 8 }, (_, i, l = a === 'around' ? 13 : 8) => { const t = a === 'around' ? (i / l) * 360 : (i - (l - 1) / 2) * 19 + rnd() * 6, far = 140 + rnd() * 70; return { at: spin([0, -6, -far], t), wide: Math.round(80 + rnd() * 50), high: Math.round(42 + rnd() * 40), seed: 2 + i * 3, snow: p.snow ?? 0.45 }; }) });
    else if (p.kind === 'hills' && !p.list) set(p, { turn: [0, turn, 0], list: Array.from({ length: a === 'around' ? 12 : 7 }, (_, i, l = a === 'around' ? 12 : 7) => { const t = a === 'around' ? (i / l) * 360 : (i - (l - 1) / 2) * 23 + rnd() * 8, far = (s.shore && !s.shore.all ? 95 : 62) + rnd() * 50, wide = 55 + rnd() * 45; return { at: spin([0, -1.5, -far], t), wide: Math.round(wide), high: Math.round(7 + rnd() * 10), deep: Math.round(wide * 0.8) }; }) });
    else if (p.kind === 'city' && !p.from) { const low = /below|down|under/.test(w) || /below|rooftop|high floor/.test(String(p.name)) ? -24 : 0; set(p, { turn: [0, turn, 0], from: [-58, low, -98], to: [58, low, -(30 + near)], count: p.count ?? 60 }); } else if (p.kind === 'clouds' && !p.from) { const low = /below|under/.test(w); set(p, { from: low ? [-150, -20, -190] : [-130, 32, -190], to: low ? [150, -14, 40] : [130, 56, -80], count: low ? 110 : 16 }); } else if (p.kind === 'birds' && !p.at) set(p, { at: spin([-5, 9, -26], turn) }); else if (p.kind === 'fireworks' && !p.at) set(p, { at: spin(s.inside ? [0, 15, -(near + 62)] : [0, 23, -76], turn) });
    else if (p.kind === 'trees' && !p.list && !p.scatter && !s.has(p)) {
      const n = Number(p.count) || (/forest|woods|jungle/.test(`${p.name} ${w}`) ? 90 : 34), size = p.style === 'palm' ? [4, 6.5] : p.style === 'pine' || p.style === 'snowy' ? [4.5, 8] : [3.4, 6], land = s.shore && !s.shore.all;
      if (s.inside) set(p, { scatter: { count: Math.min(n, 60), ...box([-26, -44], [26, -(near + 3)], turn), size } });
      else set(p, { scatter: { count: n, ...(a === 'around' || (!/ahead|behind|left|right|front/.test(w)) ? box([-32, land ? -s.shore.off + 1 : -38], [32, 22], land ? s.shore.way : 0) : box([-34, -40], [34, -8], turn)), clear: [0, 0, 8.5], size } });
    } else if (p.kind === 'grass' && !p.scatter) set(p, { scatter: { count: Math.min(Number(p.count) || 2200, 3000), ...(s.inside ? box([-12, -20], [12, -near], turn) : box([-10, s.shore && !s.shore.all ? -s.shore.off + 1.6 : -10], [10, 8], s.shore?.way ?? 0)), size: [0.07, 0.17] } });
    else if (p.kind === 'flowers' && !p.scatter) set(p, { scatter: { count: Math.min(Number(p.count) || 130, 900), ...(s.inside ? box([-7, -near - 6], [7, -near], turn) : box([-7, s.shore && !s.shore.all ? -s.shore.off + 2 : -7], [7, 5], s.shore?.way ?? 0)), clear: [0, 0, 1.6], size: [0.14, 0.28] } });
    else if (p.kind === 'lights' && !p.from) {
      const [x, z] = anchor ? [s.piece(anchor.A).middle[0], s.piece(anchor.A).middle[2]] : s.heart, r = s.room;
      set(p, r && !anchor ? (() => { const b = ['back', 'left', 'right', 'front'].reduce((u, v) => (s.behindPeople(v) > s.behindPeople(u) ? v : u)), q = s.wall(b), [ax, az] = q.spot(-(q.across / 2 - 0.15)), [bx, bz] = q.spot(q.across / 2 - 0.15), i = 0.96; return { from: [ax * i, r.high - 0.32, az * i], to: [bx * i, r.high - 0.32, bz * i], count: 18, sag: 0.18 }; })() : { from: [x - 2.6, 2.7, z - 0.9], to: [x + 2.6, 2.75, z - 1.1], count: 18, sag: 0.35 });
    } else if (p.kind === 'specks' && !p.at) { const c = anchor && s.piece(anchor.A), b = c?.world; set(p, { at: c ? [c.middle[0], +(b.max[1] + 0.06).toFixed(2), c.middle[2]] : [s.heart[0], 1.3, s.heart[1]], ...(c ? {} : { area: [2.4, 1.6, 2.4] }) }); } else if (p.kind === 'fire' && !point(p.at)) set(p, { at: [0, 0, 0] });
    if (p.list && p.kind === 'hills') for (const h of p.list) if (h && point(h.at)) { h.wide ??= 60; h.high ??= 10; }
  }
  if (m.weather && s.inside && !m.weather.area && ['snow', 'rain', 'petals', 'leaves', 'fireflies'].includes(m.weather.kind)) { const c = spin([0, 0, -(near + 5)], side); s.setOn(m.weather, 'area', { from: [c[0] - 9, 0, c[2] - 6], to: [c[0] + 9, 8, c[2] + 6].map((v, i) => (i === 2 ? c[2] + 3.4 : v)) }); }
}
// A kite, a balloon or a moon the AI built itself, when the words put it in the sky:
// further away the larger it is, so that it always looks about as big.
export function lift(s, p) {
  const { min, max } = s.piece(p).size, far = Math.min(Math.max(Math.hypot(...max.map((v, i) => v - min[i])) * 8, 13), 75), a = s.inside ? windowSide(s) : way(said(p), 0), n = [...s.aloft].indexOf(p), at = spin([(n % 2 ? -1 : 1) * Math.ceil(n / 2) * far * 0.22, 1.5 + far * 0.3, -far], a === 'around' ? 0 : a);
  s.set(p, 'at', at); s.set(p, 'turn', [0, +(a === 'around' ? -90 : a - 90).toFixed(1), 0]);
}
// Where to look for something far away.
export function farPoint(s, p) {
  if (p.kind === 'fire') return null;
  const a = s.inside ? { back: 0, left: 90, right: -90, front: 180 }[firstWindow(s)] ?? 0 : way(said(p), 0), high = { water: -3, peaks: 14, hills: 4, city: 6, clouds: 40, fireworks: 18, birds: 22, trees: 5, lights: 2.4, grass: 0, flowers: 0, ground: 0 }[p.kind] ?? 3;
  if (p.kind === 'lights' && p.from && p.to) return p.from.map((v, i) => (v + p.to[i]) / 2);
  return spin([0, high, -60], a === 'around' ? 0 : a);
}
