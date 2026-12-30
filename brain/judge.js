// Measures a finished world and says what doesn't make sense: who sits on nothing,
// what floats, what stands inside something else, which screen faces away.
import { POSES } from '../src/person.js';
import { facts, isScenery, onSeat, isSmall } from './place.js';
import { under, overlap, toward, between, alive, isPet } from './measure.js';

// Things that may well be in the air.
export const UP = /balloon|kite|bird|star|moon|sun|cloud|lantern|light|snow|smoke|steam|spark|firefl|plane|bubble|heart|ghost|halo|thought|soul|memory|memories|dream|wish|glow|hang|string|banner|flag|leaf|leaves|petal|rain|drop|flying|float|drift|rising|music|note|word|swing|chandelier|fan|beam|ray/i;
const close = (a, b, gap) => a.min.every((v, i) => v - gap < b.max[i] && a.max[i] + gap > b.min[i]);
export const touches = (P, all, gap = 0.05) => all.some((o) => o !== P && !facts(o.part).flat && close(P.world, o.world, gap) && o.world.list.some((b) => P.world.list.some((c) => close(b, c, gap))));
// Flat against a wall and well above the floor: it hangs there.
export function hangs(s, P) {
  if (!s.room || alive(P.part)) return false;
  const { min, max } = P.world, { w, d } = s.size, off = Math.min(w / 2 - max[0], w / 2 + min[0], d / 2 - max[2], d / 2 + min[2]);
  return min[1] > 0.5 && off < 0.3 && off > -0.2;
}
// Rods and strings may well go through things.
const thin = (b) => (b.thin ??= (() => { const e = b.m.elements, l = [0, 4, 8].map((i) => Math.hypot(e[i], e[i + 1], e[i + 2])).sort((x, y) => x - y); return l[1] < 0.08; })());
// Someone may be meant to be out there.
const OUT = /outside|window|balcony|porch|yard|garden|street/i;
const m = (v) => `${Math.abs(v).toFixed(2)} m`;

export function judge(s) {
  const all = s.done.filter((o) => !isScenery(o.part) && o.part.kind !== 'room'), out = [], say = (what, who, by, text, ...parts) => out.push({ what, who, by: +by.toFixed(2), text, parts });
  const floor = (P) => (s.sea && P.at[1] < -0.2 ? P.at[1] : s.floorAt(P.at[0], P.at[2]));
  for (const P of all) {
    const p = P.part, i = facts(p), name = `"${p.name}"`, others = all.filter((o) => o !== P);
    if (p.floats || p.move || i.far || i.flat || i.hang || i.wall !== undefined || p === s.tent) continue;
    if (p.kind === 'person') {
      if (p.walkTo) continue;
      if (onSeat(p.pose)) {
        const h = p.height ?? 1, hips = P.spot(...POSES[p.pose].hips), low = hips[1] - 0.085 * h, u = under(hips[0], hips[2], hips[1] + 0.2, others.filter((o) => !alive(o.part)), undefined, floor(P)), slot = s.sits?.get(p), sat = slot && facts(slot.a).seats && Math.hypot(slot.slot.x - hips[0], slot.slot.y - hips[1], slot.slot.z - hips[2]) < 0.12, d = sat ? 0 : low - u.y; // a car's seat lies inside the car
        if (Math.abs(d) > 0.13) say('seat', p.name, Math.abs(d), d > 0 ? `${name} sits ${m(d)} above ${u.piece ? `"${u.piece.part.name}"` : 'the floor'}, with no seat under them` : `${name} has sunk ${m(d)} into "${u.piece?.part.name}"`, p, ...(d < 0 && u.piece ? [u.piece.part] : []));
      } else { const u = under(p.at?.[0] ?? 0, p.at?.[2] ?? 0, P.at[1] + 0.45, others.filter((o) => !alive(o.part)), undefined, floor(P)), d = P.at[1] - u.y; if (Math.abs(d) > 0.1) say('float', p.name, Math.abs(d), d > 0 ? `${name} stands ${m(d)} up in the air` : `${name} has sunk ${m(d)} into ${u.piece ? `"${u.piece.part.name}"` : 'the floor'}`, p, ...(d < 0 && u.piece ? [u.piece.part] : [])); }
    } else if (!UP.test(p.name) && P.world.list.length && P.world.min[1] < 2) {
      const { min, max } = P.world, low = min[1], cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2, pts = [[cx, cz], ...[[-1, 0], [1, 0], [0, -1], [0, 1], [-0.7, -0.7], [0.7, 0.7]].map(([a, b]) => [cx + (a * (max[0] - min[0])) / 2.6, cz + (b * (max[2] - min[2])) / 2.6])], y = Math.max(...pts.map(([x, z]) => under(x, z, low + 0.12, others, undefined, floor(P)).y));
      if (low - y > 0.06 && !touches(P, others) && !hangs(s, P)) say('float', p.name, low - y, `${name} floats ${m(low - y)} above what is under it`);
    }
    if (s.room) { const r = P.rect(), rx = r.hx * Math.abs(r.c) + r.hz * Math.abs(r.s), rz = r.hx * Math.abs(r.s) + r.hz * Math.abs(r.c), { w, d } = s.size, o = Math.max(Math.abs(r.x) + rx - w / 2, Math.abs(r.z) + rz - d / 2); if (o > 0.12 && !(p.kind === 'person' && o < 0.3) && Math.abs(r.x) - rx < w / 2 && Math.abs(r.z) - rz < d / 2) say('wall', p.name, o, `${name} sticks ${m(o)} through a wall`, p); else if (o > 0.3 && alive(p) && !OUT.test(p.where ?? '')) say('wall', p.name, o, `${name} is outside the room, behind a wall`, p); }
  }
  // Two solid things in the same place.
  const solid = all.filter((o) => { const i = facts(o.part); return !i.flat && !i.hang && i.wall === undefined && !i.far && !o.part.floats && !o.part.move && o.part !== s.tent && o.part.kind !== 'fire' && o.world.list.length; });
  for (let a = 0; a < solid.length; a++) for (let b = a + 1; b < solid.length; b++) {
    const A = solid[a], B = solid[b], uses = [[A, B], [B, A]].some(([x, y]) => alive(x.part) && !alive(y.part) && (facts(y.part).seats || facts(y.part).lie || !y.part.kind || facts(y.part).around || facts(y.part).sitAt || isSmall(y)));
    if (uses || (s.bases?.get(A.part) === B.part) || (s.bases?.get(B.part) === A.part) || !close(A.world, B.world, -0.04)) continue;
    if (alive(A.part) && alive(B.part) && (A.part.pose === 'hug' || B.part.pose === 'hug' || A.part.pose === 'hold-hands' || isPet(A.part) || isPet(B.part))) continue;
    if (alive(A.part) && alive(B.part)) { const h = ((A.part.height ?? 1) + (B.part.height ?? 1)) / 2, d = 0.42 * h - Math.hypot(A.at[0] - B.at[0], A.at[2] - B.at[2]); if (d > 0.02 && Math.abs(A.at[1] - B.at[1]) < 0.5) say('inside', `${A.part.name} + ${B.part.name}`, d, `"${A.part.name}" and "${B.part.name}" are in the same place`, A.part, B.part); continue; }
    const ra = A.rect(), rb = B.rect(), up = Math.min(ra.high, rb.high) - Math.max(ra.low, rb.low), d = Math.min(overlap(ra, rb), up);
    if (d < 0.1) continue;
    if (!A.world.list.some((x) => !thin(x) && B.world.list.some((y) => !thin(y) && close(x, y, -0.05)))) continue;
    say('inside', `${A.part.name} + ${B.part.name}`, d, `"${A.part.name}" and "${B.part.name}" are ${m(d)} inside each other`, A.part, B.part);
  }
  // A screen shows its back to the people who watch it.
  for (const p of s.people) for (const t of s.eyes?.get(p) ?? []) if (t && !Array.isArray(t) && typeof t === 'object' && facts(t).screen && s.has(t) && s.has(p)) {
    const T = s.piece(t), c = T.spot(...facts(t).screen.at), a = Math.abs(between(toward(p.at[0] - c[0], p.at[2] - c[2]), T.yaw));
    if (a > 88) say('screen', t.name, a / 90, `"${t.name}" shows its back to "${p.name}"`, p);
  }
  return out;
}
