// The last step of laying out: what was measured and doesn't fit is moved to the
// nearest place where it does, together with whoever sits on it.
import { facts, isScenery } from './place.js';
import { judge } from './judge.js';
import { ahead, toward, between, alive } from './measure.js';

const rad = (a) => (a * Math.PI) / 180, PLACE = ['on', 'in', 'at', 'around'];
// A table goes with its chairs and everyone at it, a couch with who is on it.
function together(s, p) {
  const seat = s.sits.get(p)?.a ?? s.sits.get([...(s.taken.get(p)?.values() ?? [])].find((q) => q && s.sits.get(q) && s.sits.get(q).a !== p))?.a; // a chair at a desk belongs to the desk
  if (seat && seat !== p && s.has(seat)) return together(s, seat);
  const rels = (q) => s.rels.get(q) ?? [], table = facts(p).seats && !facts(p).around && rels(p).find((r) => r.A && facts(r.A).around && PLACE.includes(r.how))?.A;
  if (table && s.has(table)) return together(s, table);
  const here = s.parts.filter((q) => s.sits.get(q)?.a === p), chairs = s.parts.filter((c) => c !== p && !alive(c) && s.has(c) && facts(c).seats && ([...(s.taken.get(c)?.values() ?? [])].some((q) => here.includes(q)) || (facts(p).around && rels(c).some((r) => r.A === p && PLACE.includes(r.how))))), folk = s.parts.filter((q) => here.includes(q) || chairs.includes(s.sits.get(q)?.a));
  const hug = p.pose === 'hug' ? s.parts.filter((q) => q !== p && q.pose === 'hug' && Math.hypot(q.at[0] - p.at[0], q.at[2] - p.at[2]) < 0.5) : [];
  return [p, ...chairs, ...folk, ...hug];
}
// How badly someone could see the screen they watch from somewhere: 0 is well.
export function offScreen(s, p, x, z) {
  const t = s.targets.get(p)?.[0];
  if (!t || typeof t !== 'object' || Array.isArray(t) || t === p || !facts(t).screen || !s.has(t)) return 0;
  const T = s.piece(t), c = T.spot(...facts(t).screen.at), off = Math.abs(between(toward(x - c[0], z - c[2]), T.yaw));
  return off > 66 ? 0.5 + (off - 66) * 0.04 : 0;
}
function move(s, unit, most) {
  const lead = unit[0], P = s.piece(lead), base = s.bases.get(lead), B = base && s.has(base) ? s.piece(base).rect() : null, skip = new Set([...unit, base].filter(Boolean)), alone = unit.length === 1 && alive(lead);
  const own = unit.map((q) => { const Q = s.piece(q); return { q, Q, x: Q.at[0] - P.at[0], y: Q.at[1], z: Q.at[2] - P.at[2], turn: Q.yaw - P.yaw }; }), spots = [];
  if (facts(lead).wallSide && s.room) for (const o of s.offers(lead, { how: 'wall', wall: 'any' })) spots.push([o.x, o.z, o.yaw]);
  else for (let d = 0.1; d <= most; d += d < 1 ? 0.1 : 0.2) for (let a = 0; a < 360; a += 15) { const [ux, uz] = ahead(a), x = P.at[0] + ux * d, z = P.at[2] + uz * d; spots.push([x, z, alone ? s.aim(lead, x, z, P.yaw) : P.yaw]); }
  const over = (r) => { const x = Math.abs((r.x - B.x) * B.c - (r.z - B.z) * B.s), z = Math.abs((r.x - B.x) * B.s + (r.z - B.z) * B.c), k = Math.max(r.hx, r.hz) * 0.8; return Math.max(0, x + k - B.hx) + Math.max(0, z + k - B.hz); };
  const cost = ([x, z, yaw], limit) => {
    const turn = between(yaw, P.yaw), c = Math.cos(rad(turn)), t = Math.sin(rad(turn));
    let bad = Math.hypot(x - P.at[0], z - P.at[2]) * 0.3 + Math.abs(turn) * 0.002;
    for (const o of own) {
      if (bad > limit) return Infinity;
      const at = [x + o.x * c + o.z * t, o.y, z - o.x * t + o.z * c], r = o.Q.rect(0.02, at, o.Q.yaw + turn), hit = s.clash(r, skip), out = s.out(r) + (B ? over(r) : 0);
      bad += (hit > 0.01 ? 0.3 + hit * 6 : 0) + (out > 0.01 ? 0.3 + out * 6 : 0) + offScreen(s, o.q, at[0], at[2]);
    }
    return bad;
  };
  const now = cost([P.at[0], P.at[2], P.yaw], Infinity);
  let best = null, least = now - 0.12;
  for (const o of spots) { const bad = cost(o, least); if (bad < least) { least = bad; best = o; } }
  if (!best) return false;
  const [x, z, yaw] = best, turn = between(yaw, P.yaw), c = Math.cos(rad(turn)), t = Math.sin(rad(turn)), put = own.map((o) => [o.q, [x + o.x * c + o.z * t, o.y, z - o.x * t + o.z * c], o.Q.yaw + turn]);
  // Its places to sit come along, with who has which.
  const from = [P.at[0], P.at[2]], spin = (o) => { const dx = o.x - from[0], dz = o.z - from[1]; o.x = x + dx * c + dz * t; o.z = z - dx * t + dz * c; o.yaw += turn; };
  for (const q of unit) for (const o of s.slots.get(q) ?? []) spin(o);
  for (const [q, at, way] of put) s.put(q, at, way);
  return true;
}
// True when nothing that matters is left. `raw` things were placed by hand and stay.
// With `only`, just those things move.
export function makeRoom(s, raw, only) {
  const tried = new Set(), bulk = (u) => u.reduce((n, p) => { const r = s.piece(p).rect(); return n + r.hx * r.hz + (alive(p) ? 0 : 0.2) + (facts(p).wallSide ? 0.5 : 0) + (p === s.focus ? 3 : 0); }, 0);
  const found = () => judge(s).filter((w) => w.by > 0.11 && (['inside', 'wall', 'screen'].includes(w.what) || w.parts.length > 1));
  for (let n = 0; n < 14; n++) {
    const left = found().sort((a, b) => b.by - a.by);
    if (!left.length) return true;
    let done = false;
    for (const w of left) {
      const units = w.parts.filter((p) => p && s.has(p)).map((p) => together(s, p)).filter((u) => !u.some((p) => raw(p) || facts(p).platform || p === s.platform || isScenery(p)) && (!only || (only.includes(u[0]) && s.piece(u[0]).at[1] < 0.05))).sort((a, b) => bulk(a) - bulk(b));
      for (const u of units) { const key = `${w.what}|${w.who}|${u[0].name}`; if (tried.has(key)) continue; tried.add(key); if (move(s, u, s.room ? 5 : 7)) { done = true; break; } }
      if (done) break;
    }
    if (!done) return false;
  }
  return !found().length;
}
