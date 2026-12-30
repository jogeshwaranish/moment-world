// Finds a place for every person and thing, so the AI only has to say in words
// where they go. It tries many spots, measures what each would touch or run into,
// and takes the best one.
import { info, isThing, known, extras } from '../src/things.js';
import { POSES } from '../src/person.js';
import { Piece, frontOf, overlap, ahead, toward, between, clamp, num, point, under, faceOf, jointsAt, alive } from './measure.js';
import { find } from './where.js';
import { offScreen } from './shift.js';

const rad = (a) => (a * Math.PI) / 180, range = (a, b, step) => Array.from({ length: Math.max(1, Math.floor((b - a) / step + 1.001)) }, (_, i) => a + i * step);
const SCENERY = new Set(['ground', 'hills', 'peaks', 'clouds', 'fireworks', 'water', 'trees', 'grass', 'flowers', 'city', 'lights', 'birds', 'specks']);
export const isScenery = (p) => SCENERY.has(p?.kind);
export const onSeat = (pose) => ['sit', 'sit-chair', 'sit-slump', 'sit-forward', 'type', 'drive', 'ride'].includes(pose);
export const onFloor = (pose) => ['sit-back', 'sit-cross', 'sit-hug-knees', 'kneel', 'lie-back', 'lie-down'].includes(pose);
// Whoever comes to watch something from the back of a truck sits on its tailgate, not on its floor.
export const onGate = (s, a, pose) => onSeat(pose) || (s.backs.has(a) && ['sit-back', 'sit-cross', 'sit-hug-knees'].includes(pose));
export const lying = (pose) => ['lie-back', 'lie-down', 'lie', 'sleep'].includes(pose);
const facts = (p) => (isThing(p) ? info(p) : {});
export const isSmall = (P) => { const { min, max } = P.size, i = facts(P.part); return !alive(P.part) && !i.seats && !i.wallSide && !i.lie && !i.big && !i.around && P.part.kind !== 'fire' && Math.max(max[0] - min[0], max[2] - min[2]) < 0.7 && max[1] - min[1] < 0.72; };
// Nobody sits on a cat, a tent or a fire.
const living = (p) => !!p.kind && !isThing(p);
const seed = (p) => [...String(p.name ?? '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 11) / 9973;

export class Scene {
  constructor(m, { inside, tent, notes = [] }) { Object.assign(this, { m, parts: m.parts, inside, tent, notes, pieces: new Map(), rels: new Map(), targets: new Map(), eyes: new Map(), body: new Map(), groups: new Map(), slots: new Map(), taken: new Map(), sits: new Map(), under: new Set(), backs: new Set(), aloft: new Set() }); this.clearFloor(); }
  clearFloor() { this.done = []; this.slots.clear(); this.taken.clear(); this.sits.clear(); this.tight = 0; this.lanes = []; this.bases = new Map(); this.by = new Map(); }
  piece(p) { let q = this.pieces.get(p); if (!q) this.pieces.set(p, (q = new Piece(p))); return q; }
  has(p) { return this.done.includes(this.piece(p)); }
  // Everything worked out here is noted, so it can be taken back and done again.
  set(p, key, value) { const was = (p.was ??= {}); if (!(key in was)) was[key] = p[key] ?? null; if (value === undefined) delete p[key]; else p[key] = value; this.pieces.get(p)?.changed(); }
  setOn(o, key, value) { const was = (o.was ??= {}); if (!(key in was)) was[key] = o[key] ?? null; if (value === undefined) delete o[key]; else o[key] = value; } // the same for light, camera and weather
  put(p, [x, y, z], yaw) {
    this.set(p, 'at', [x, y, z].map((v) => +v.toFixed(3)));
    this.set(p, 'turn', [p.was?.turn?.[0] ?? 0, +between(yaw - frontOf(p), 0).toFixed(1), p.was?.turn?.[2] ?? 0]);
    if (!this.has(p)) this.done.push(this.piece(p));
    return true;
  }
  add(part) { part.added = true; let name = part.name, n = 2; while (this.parts.some((p) => p.name === name)) name = `${part.name} ${n++}`; part.name = name; this.parts.push(part); return part; }
  get people() { return this.parts.filter((p) => p.kind === 'person'); }

  // ---------- the room ----------
  get size() { const r = this.room; return r ? { w: r.wide, d: r.deep, h: r.high } : null; }
  wall(side) { const { w, d } = this.size; return { back: { yaw: -90, across: w, spot: (t) => [t, -d / 2] }, front: { yaw: 90, across: w, spot: (t) => [t, d / 2] }, left: { yaw: 0, across: d, spot: (t) => [-w / 2, t] }, right: { yaw: 180, across: d, spot: (t) => [w / 2, t] } }[side]; }
  // How far something on the floor would stick out of the room or the tent.
  out(r) {
    const rx = r.hx * Math.abs(r.c) + r.hz * Math.abs(r.s), rz = r.hx * Math.abs(r.s) + r.hz * Math.abs(r.c);
    if (this.room) { const { w, d } = this.size; return Math.max(0, Math.abs(r.x) + rx - w / 2 + 0.01) + Math.max(0, Math.abs(r.z) + rz - d / 2 + 0.01); }
    if (this.tent) { const { half = 1.95, high = 2.4, deep = 3.9 } = this.tent, side = half * (1 - Math.min(r.high * 0.75, high * 0.8) / high); return Math.max(0, Math.abs(r.x) + rx - side) + Math.max(0, 0.15 - (r.z - rz)) + Math.max(0, r.z + rz - deep + 0.1); }
    return 0;
  }
  clash(r, skip, near) {
    let sum = 0;
    for (const o of this.done) {
      if (skip?.has(o.part) || facts(o.part).flat || isScenery(o.part)) continue;
      const b = o.rect(), room = near?.has(o.part) ? 0 : this.legroom(o.part); // someone may stand right in front of the stove they use
      if (b.low > r.high - 0.03 || b.high < r.low + 0.03) continue;
      if (room) { b.hx += room / 2; b.x += (b.c * room) / 2; b.z -= (b.s * room) / 2; }
      sum += overlap(r, b);
    }
    for (const b of this.lanes) if (!skip?.has(b.of) && r.high > b.low && r.low < b.high) sum += overlap(r, b) * 0.4;
    return sum;
  }
  legroom(p) { return ['sofa', 'armchair', 'beanbag', 'double seat', 'bench'].includes(p.kind) ? 0.3 : ['door', 'wardrobe', 'fridge', 'stove', 'bookcase'].includes(p.kind) ? 0.45 : 0; }

  // ---------- where the words point ----------
  // Where its own point has to be for its middle to be at (x, z).
  from(P, x, z, yaw) { const r = P.rect(0, [0, 0, 0], yaw); return [x - r.x, z - r.z]; }
  reach(P, yaw, ux, uz) { const r = P.rect(0, [0, 0, 0], yaw); return r.hx * Math.abs(ux * r.c - uz * r.s) + r.hz * Math.abs(ux * r.s + uz * r.c); }
  // Which way it should face at a spot, if the words say so.
  aim(p, x, z, otherwise) {
    const t = this.targets.get(p)?.[0];
    if (!t || t === 'camera') return otherwise;
    const at = this.pointOf(t);
    if (!at || Math.hypot(at[0] - x, at[2] - z) < 0.15) return otherwise;
    const yaw = toward(at[0] - x, at[2] - z) + (this.backs.has(p) ? 180 : 0), square = Math.round(yaw / 90) * 90;
    return !alive(p) && Math.abs(between(yaw, square)) < 22 ? square : yaw; // furniture stands straight
  }
  // Someone busy at a stove or a piano turns to it, even while they look at a friend.
  stance(p, r, x, z, otherwise) {
    const want = this.aim(p, x, z, otherwise);
    if (!alive(p) || !r.A || alive(r.A) || this.body.get(p)?.length) return want;
    const a = this.piece(r.A).rect(), to = toward(a.x - x, a.z - z), busy = ['reach', 'type', 'lean'].includes(p.pose);
    return busy || (r.was === 'at' && (facts(r.A).wallSide || r.A.kind === 'gravestone')) ? to + clamp(between(want, to), busy ? -14 : -40, busy ? 14 : 40) : want;
  }
  pointOf(t) {
    if (point(t)) return t;
    if (!t || t === 'camera') return null;
    if (isScenery(t)) return this.far?.(t) ?? [0, 2, -60];
    const P = this.piece(t);
    if (!this.has(t) && !point(t.at)) return null;
    if (alive(t)) return faceOf(t, [0, 0]).at.toArray();
    const s = facts(t).screen;
    return s ? P.spot(...s.at) : P.middle;
  }
  gap(p, a, how) {
    const A = facts(a);
    if (p.kind === 'tent' || facts(p).big) return alive(a) ? 0.9 : 0.6;
    if (how === 'front') {
      if ((A.screen && A.big) || this.under.has(a)) return alive(p) ? 1.7 : facts(p).seats ? 1.85 : 0.5; // far enough to watch it, with a table in between
      if (a.kind === 'fire') return 0.62;
      if (['coffee table', 'stool', 'table'].includes(p.kind) && A.seats) return p.kind === 'table' ? 0.12 : 0.4;
      if (alive(p) && alive(a)) return 0.32;
      if (alive(p)) return A.wallSide || A.around ? 0.06 : A.seats ? 0.12 : 0.3;
      return facts(p).seats ? 0.8 : 0.3;
    }
    if (how === 'beside') return alive(p) && alive(a) ? (p.kind === 'person' && a.kind === 'person' ? 0.08 : 0.04) : alive(p) ? 0.14 : 0.07;
    return alive(p) ? 0.16 : 0.12;
  }
  // The spots that fit one piece of the words, each with how far it is from ideal.
  offers(p, r) {
    const P = this.piece(p), out = [], add = (cx, cz, yaw, cost = 0) => { const y = yaw ?? this.usualYaw(p, cx, cz), [x, z] = this.from(P, cx, cz, y); out.push({ x, z, yaw: y, cost }); };
    const A = r.A && this.piece(r.A), a = A?.rect(), f = a && [a.c, -a.s], q = a && [a.s, a.c], free = alive(p) || !facts(p).wallSide;
    const beyond = (way, side, how, yawOf) => { // from the middle of the other thing, out over one of its sides
      const [ux, uz] = way, [vx, vz] = side, edge = a.hx * Math.abs(ux * a.c - uz * a.s) + a.hz * Math.abs(ux * a.s + uz * a.c);
      for (const g of [0, 0.12, 0.25, 0.4, 0.6, 0.8, 1.1]) for (const s of range(-1.05, 1.05, 0.15)) {
        const near = edge + this.gap(p, r.A, how) + g, cx = a.x + ux * near + vx * s, cz = a.z + uz * near + vz * s, yaw = yawOf(cx, cz), k = this.reach(P, yaw, ux, uz);
        add(cx + ux * k, cz + uz * k, yaw, Math.abs(s) * 0.5 + g * 0.8);
      }
    };
    if (r.how === 'spot') { for (const s of range(-1.8, 1.8, 0.15)) for (const t of range(-1.8, 1.8, 0.15)) add(r.at[0] + s, r.at[1] + t, r.yaw ?? this.aim(p, r.at[0] + s, r.at[1] + t, -90), Math.hypot(s, t) * (r.firm ?? 0.8)); } else if (r.how === 'wall' && this.room) {
      for (const [i, side] of ['back', 'left', 'right', 'front'].entries()) {
        if (['back', 'left', 'right', 'front'].includes(r.wall) && r.wall !== side) continue;
        const w = this.wall(side), n = P.size, k = (n.max[2] - n.min[2]) / 2, mid = (n.max[2] + n.min[2]) / 2, [dx, dz] = ahead(w.yaw), back = facts(p).seats && !facts(p).wallSide ? 0.08 : 0.02;
        for (const t of range(-(w.across / 2 - k), w.across / 2 - k, 0.12)) {
          const [x, z] = w.spot(t), s = [Math.sin(rad(w.yaw)), Math.cos(rad(w.yaw))];
          out.push({ x: x + dx * (back - n.min[0]) - s[0] * mid, z: z + dz * (back - n.min[0]) - s[1] * mid, yaw: w.yaw, cost: Math.abs(t) * 0.1 + (r.wall === 'any' || !r.wall ? [0, 0.25, 0.3, 0.55][i] : 0) });
        }
      }
    } else if (r.how === 'corner' && this.room) {
      const { w, d } = this.size, k = [this.reach(P, 0, 1, 0), this.reach(P, 0, 0, 1)], want = r.to ?? '';
      if (facts(p).wallSide || facts(p).lie) for (const o of this.offers(p, { how: 'wall', wall: 'any' })) { const x = Math.abs(o.x) - (w / 2 - 0.5), z = Math.abs(o.z) - (d / 2 - 0.5); out.push({ ...o, cost: Math.hypot(Math.min(x, 0), Math.min(z, 0)) * 0.6 }); }
      else for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const s of [0, 0.15, 0.3, 0.5]) for (const t of [0, 0.15, 0.3, 0.5]) {
        const no = (/left/.test(want) && sx > 0) || (/right/.test(want) && sx < 0) || (/back/.test(want) && sz > 0) || (/front/.test(want) && sz < 0);
        add(sx * (w / 2 - k[0] - 0.08 - s), sz * (d / 2 - k[1] - 0.08 - t), undefined, (s + t) * 0.5 + (no ? 1.5 : 0) + (sz > 0 ? 0.12 : 0) + (sx > 0 ? 0.05 : 0));
      }
    } else if (r.how === 'side') {
      const { w, d } = this.size ?? { w: 4.4, d: 4.4 }, to = { left: [-w / 3.4, 0], right: [w / 3.4, 0], back: [0, -d / 3.2], front: [0, d / 3.2] }[r.side] ?? [0, 0];
      for (const s of range(-0.9, 0.9, 0.15)) for (const t of range(-0.9, 0.9, 0.15)) add(to[0] + s, to[1] + t, undefined, Math.hypot(s, t) * 0.6);
    } else if (r.how === 'between' && r.A && r.B) {
      const b = this.piece(r.B).rect(), turned = Math.abs((b.x - a.x) * f[0] + (b.z - a.z) * f[1]) > Math.abs((b.x - a.x) * q[0] + (b.z - a.z) * q[1]);
      for (const k of range(0.2, 0.8, 0.06)) for (const s of [0, -0.2, 0.2]) add(a.x + (b.x - a.x) * k + (b.z - a.z) * s * 0.4, a.z + (b.z - a.z) * k - (b.x - a.x) * s * 0.4, free && turned ? this.aim(p, a.x, a.z, this.piece(r.A).yaw) : undefined, Math.abs(k - 0.5) * 1.4 + Math.abs(s));
    } else if (a && r.how === 'front') {
      const seat = facts(r.A).seats && !facts(r.A).wallSide, same = seat && (alive(p) || !facts(p).seats) && !facts(r.A).big;
      beyond(f, q, 'front', (x, z) => this.stance(p, r, x, z, same && !alive(r.A) ? A.yaw : facts(p).around ? A.yaw : toward(a.x - x, a.z - z)));
    } else if (a && r.how === 'across') beyond(f, q, 'front', (x, z) => this.aim(p, x, z, toward(a.x - x, a.z - z)));
    else if (a && r.how === 'behind') beyond([-f[0], -f[1]], q, 'behind', (x, z) => this.aim(p, x, z, A.yaw));
    else if (a && ['beside', 'left', 'right'].includes(r.how)) {
      // Left and right are a person's own, and for a thing, as seen by whoever looks at it.
      const own = alive(r.A) || facts(r.A).seats, sides = r.how === 'beside' ? [1, -1] : [(r.how === 'right') === !!own ? 1 : -1];
      for (const s of sides) for (const g of [0, 0.12, 0.25, 0.45, 0.7]) for (const t of [0, ...range(-0.4, 1.1, 0.15)]) {
        const yaw = this.aim(p, a.x + q[0] * s, a.z + q[1] * s, facts(p).wallSide || !alive(p) || p.kind === 'person' || r.A.kind === 'person' ? A.yaw : A.yaw), k = this.reach(P, yaw, ...q), kf = this.reach(P, yaw, ...f);
        const back = facts(p).wallSide && !facts(r.A).around ? kf - a.hx : 0, off = a.hz + this.gap(p, r.A, 'beside') + g + k; // backs in line, against the same wall
        add(a.x + q[0] * s * off + f[0] * (back + t), a.z + q[1] * s * off + f[1] * (back + t), yaw, g * 0.8 + Math.abs(t) * 0.55 + (s < 0 ? 0.03 : 0));
      }
    } else if (a && r.how === 'around') {
      const all = this.parts.filter((x) => (this.rels.get(x) ?? []).some((y) => y.how === 'around' && y.A === r.A) && alive(x) === alive(p)), i = Math.max(0, all.indexOf(p)), n = all.length || 1, step = Math.min(74, 250 / n), best = 90 + (i - (n - 1) / 2) * step;
      for (const deg of range(-90, 270, 6)) for (const g of [0, 0.15, 0.3, 0.5]) {
        const [ux, uz] = ahead(deg), edge = Math.min(a.hx / Math.max(1e-3, Math.abs(ux * a.c - uz * a.s)), a.hz / Math.max(1e-3, Math.abs(ux * a.s + uz * a.c))), off = edge + this.gap(p, r.A, 'front') + g, x = a.x + ux * off, z = a.z + uz * off, yaw = toward(a.x - x, a.z - z), k = this.reach(P, yaw, ux, uz);
        add(x + ux * k, z + uz * k, yaw, Math.abs(between(deg, best)) * 0.012 + g * 0.7);
      }
    } else if (r.how === 'far' || r.how === 'outside' || r.how === 'near') {
      const out = r.how === 'near' ? 2.4 : r.how === 'far' ? 11 : 7, { d } = this.size ?? { d: 0 };
      for (const s of range(-6, 6, 0.5)) for (const g of [0, 1, 2]) { const x = s, z = (r.how === 'near' ? 1 : -1) * (d / 2 + out + g); add(x, z, this.aim(p, x, z, toward(-x, -z)), Math.abs(s) * 0.12 + g * 0.2); }
    } else {
      // In the middle of the room or of what was named, or simply where there is space.
      const c = a ? [a.x, a.z] : r.how === 'middle' ? this.centre : this.heart, step = r.how === 'middle' ? 0.6 : 0.35, wide = this.size ? Math.max(this.size.w, this.size.d) / 2 : 3;
      for (const x of range(-wide, wide, 0.2)) for (const z of range(-wide, wide, 0.2)) add(c[0] + x, c[1] + z, undefined, Math.hypot(x, z) * step);
    }
    return out;
  }
  get centre() { return this.tent ? [0, (this.tent.deep ?? 3.9) * 0.36] : [0, 0]; }
  // The middle of what is already there.
  get heart() { const l = this.done.filter((o) => !isScenery(o.part) && facts(o.part).wall === undefined && !facts(o.part).far); return l.length ? [0, 2].map((k) => l.reduce((n, o) => n + o.rect()[k ? 'z' : 'x'], 0) / l.length) : this.centre; }
  usualYaw(p, x, z) {
    if (this.base) return this.aim(p, x, z, this.piece(this.base).yaw); // on a stage, everyone faces the front
    const f = this.focus, at = f && f !== p && this.has(f) && this.pointOf(f), h = this.heart;
    // With nothing to look at, people outside face the usual camera side.
    return this.aim(p, x, z, at ? toward(at[0] - x, at[2] - z) : alive(p) ? (this.tent ? 90 : -90) : facts(p).seats || facts(p).screen ? (Math.hypot(h[0] - x, h[1] - z) > 0.5 ? toward(h[0] - x, h[1] - z) : -90) : -90);
  }
  // The best spot on the floor for something, going by all the words about it.
  fit(p, rels, { skip = new Set(), gap = 0.02, y = 0, on } = {}) {
    this.base = on; if (on) this.bases.set(p, on);
    const near = alive(p) ? new Set(rels.map((r) => r.A).filter((a) => a && !facts(a).seats)) : null, top = on && this.topOf(on), O = top && this.piece(on), base = O?.rect();
    if (top) y = O.at[1] + top.y;
    // On a stage or a dock, nothing may hang over the edge.
    const over = (r) => { const x = (r.x - base.x) * base.c - (r.z - base.z) * base.s, z = (r.x - base.x) * base.s + (r.z - base.z) * base.c, c = Math.abs(r.c * base.c + r.s * base.s), t = Math.abs(r.s * base.c - r.c * base.s), rx = r.hx * c + r.hz * t, rz = r.hx * t + r.hz * c; return Math.max(0, Math.abs(x) + rx - base.hx + 0.04) + Math.max(0, Math.abs(z) + rz - base.hz + 0.04); };
    const P = this.piece(p), sets = rels.map((r) => this.offers(p, r)).filter((l) => l.length);
    if (!sets.length) sets.push(this.offers(p, { how: 'floor' }));
    let best;
    sets.forEach((list, i) => {
      for (const c of list) {
        let bad = c.cost + i * 0.15;
        if (best && bad > best.bad) continue;
        const r = P.rect(gap, [c.x, y, c.z], c.yaw), hit = this.clash(r, skip, near), out = this.out(r) + (top ? over(r) : 0);
        bad += offScreen(this, p, c.x, c.z);
        bad += (hit > 0.004 ? 0.25 + hit * 9 : 0) + (out > 0.004 ? 0.4 + out * 9 : 0);
        for (const [k, other] of sets.entries()) if (k !== i && (!best || bad < best.bad)) { let near = Infinity; for (const o of other) near = Math.min(near, Math.hypot(o.x - c.x, o.z - c.z) + o.cost); bad += near; }
        if (!best || bad < best.bad) best = { ...c, bad, hit, out };
      }
    });
    if (best.hit > 0.05 || best.out > 0.05) this.tight += best.hit + best.out;
    this.by.set(p, rels[0]); this.base = null;
    return this.put(p, [best.x, y, best.z], best.yaw);
  }

  // ---------- seats ----------
  // Every place someone could sit or lie on something, in the world.
  slotsOf(a) {
    if (this.slots.has(a)) return this.slots.get(a);
    const A = this.piece(a), i = facts(a), s = a.scale ?? 1, out = [], add = (x, y, z, face, more) => { const w = A.spot(x, 0, z); out.push({ x: w[0], y: A.at[1] + y * s, z: w[2], yaw: A.yaw + face, lx: x, lz: z, ...more }); };
    if (i.around || (!i.seats && !i.lie && !i.sitAt && this.topOf(a) && !isSmall(A) && !living(a) && !isScenery(a) && !i.wallSide && !i.flat && !i.platform)) {
      const { min, max } = A.size, top = this.topOf(a).y, low = top < 0.56, off = low ? 0.3 : 0.27, round = a.round || (i.around === undefined && Math.abs(max[0] - min[0] - max[2] + min[2]) < 0.05);
      const more = (end) => ({ table: true, low, end, y: undefined });
      if (round) { const R = max[0] + off, n = Math.max(3, Math.floor((2 * Math.PI * R) / 0.72)); for (let k = 0; k < n; k++) { const t = (k / n) * 360, [x, z] = ahead(t); add(x * R, 0, z * R, t + 180, more(false)); } } else {
        const n = Math.max(1, Math.floor((max[2] - min[2] - 0.05) / 0.62)), gap = Math.min(0.72, (max[2] - min[2]) / n);
        for (const side of [1, -1]) for (let k = 0; k < n; k++) add(side > 0 ? max[0] + off : min[0] - off, 0, (k - (n - 1) / 2) * gap, side > 0 ? 180 : 0, more(false));
        for (const side of [1, -1]) add(0, 0, side > 0 ? max[2] + off : min[2] - off, side > 0 ? 90 : -90, more(true));
      }
      for (const o of out) o.y = A.at[1];
    } else if (i.sitAt) { add(i.sitAt[0], 0, i.sitAt[2], 180, { table: true, pose: 'type' }); out[0].y = A.at[1]; } else for (const t of i.seats ?? this.softSpots(a)) add(...t.at, t.face, { pose: t.pose, edge: t.edge, open: t.open, floor: t.floor });
    for (const t of i.lie ?? []) add(...t.at, t.face, { lie: true });
    this.slots.set(a, out);
    return out;
  }
  // Seats on something the AI built itself: a flat area at sitting height, facing
  // away from its back.
  softSpots(a) {
    const A = this.piece(a), { min, max } = A.size, list = [], flat = { ...a, at: [0, 0, 0], turn: undefined, was: undefined }, B = new Piece(flat);
    if (living(a) || facts(a).wallSide || max[0] - min[0] > 6) return [];
    for (const x of range(min[0] + 0.12, max[0] - 0.12, 0.08)) for (const z of range(min[2] + 0.12, max[2] - 0.12, 0.08)) list.push([x, under(x, z, max[1] + 0.1, [B]).y, z]);
    const seat = list.filter(([, y]) => y > 0.2 && y < 0.66), back = list.filter(([, y]) => y > 0.66);
    if (seat.length < 6) return [];
    const mean = (l, k) => l.reduce((n, v) => n + v[k], 0) / l.length, y = [...seat].sort((p, q) => p[1] - q[1])[Math.floor(seat.length / 2)][1], c = [mean(seat, 0), mean(seat, 2)], wide = (k) => Math.max(...seat.map((v) => v[k])) - Math.min(...seat.map((v) => v[k])) + 0.2;
    // Without a back, people face across its short side.
    const way = back.length > 3 ? [c[0] - mean(back, 0), c[1] - mean(back, 2)] : wide(0) > wide(2) ? [0, 1] : [1, 0], face = Math.round(toward(...way) / 90) * 90, across = Math.abs(ahead(face)[0]) > 0.5 ? 2 : 0, n = clamp(Math.floor(wide(across) / 0.56), 1, 5);
    return Array.from({ length: n }, (_, i) => { const o = (i - (n - 1) / 2) * Math.min(0.62, wide(across) / n); return { at: across === 2 ? [c[0], y, c[1] + o] : [c[0] + o, y, c[1]], face }; });
  }
  // The flat area on something that other things can stand on.
  topOf(a) {
    const A = this.piece(a), s = a.scale ?? 1, i = facts(a);
    if (i.top) return { y: i.top.y * s, x: i.top.x, z: i.top.z };
    if (A.top !== undefined) return A.top;
    const { min, max } = A.size, high = max[1] - min[1];
    if (living(a) || isScenery(a) || high > 2.2 || isThing(a) && (i.seats || i.wall !== undefined || i.hang)) return (A.top = null);
    const B = new Piece({ ...a, at: [0, 0, 0], turn: undefined }), list = [];
    for (const x of range(min[0] + 0.03, max[0] - 0.03, Math.max(0.05, (max[0] - min[0]) / 9))) for (const z of range(min[2] + 0.03, max[2] - 0.03, Math.max(0.05, (max[2] - min[2]) / 9))) { const h = under(x, z, max[1] + 0.1, [B], undefined, min[1]); if (h.piece) list.push([x, h.y, z]); }
    if (!list.length) return (A.top = null);
    const level = list.map((v) => list.filter((w) => Math.abs(w[1] - v[1]) < 0.02).length + v[1] * 0.5), y = list[level.indexOf(Math.max(...level))][1], on = list.filter((v) => Math.abs(v[1] - y) < 0.02), box = (k) => [Math.min(...on.map((v) => v[k])), Math.max(...on.map((v) => v[k]))];
    return (A.top = { y, x: box(0), z: box(2) });
  }
  free(a) { const t = this.taken.get(a) ?? new Map(); return this.slotsOf(a).filter((s) => !t.has(s)); }
  take(a, slot, p) { if (!this.taken.has(a)) this.taken.set(a, new Map()); this.taken.get(a).set(slot, p); p && this.sits?.set(p, { a, slot }); }
  // Someone sits, lies or stands at something. False when there is no room for them.
  seat(p, r, rels) {
    const a = r.A, h = p.height ?? 1, pose = p.was?.pose ?? p.pose, lie = lying(pose), slots = this.free(a).filter((s) => (lie && this.slotsOf(a).some((t) => t.lie) ? s.lie : !s.lie || !this.slotsOf(a).some((t) => !t.lie)));
    if (!slots.length) return false;
    const near = rels.filter((x) => x !== r && x.A && ['beside', 'left', 'right', 'across', 'front'].includes(x.how) && this.sits.get(x.A)?.a === a), side = r.side ?? rels.find((x) => x.how === 'side')?.side, own = facts(a).seats, k = own ? 1 : -1;
    // In the cab of a truck, or in its open back: there, sitters get the tailgate and everyone else the floor.
    const deck = facts(a).deck, back = deck && (side === 'back' || (side !== 'front' && (near.length ? !!this.sits.get(near[0].A).slot.open : r.how === 'on')));
    const cost = (s) => {
      let c = this.slotsOf(a).indexOf(s) * 0.01;
      const t = !near.length && s.table && this.targets.get(p)?.find((v) => !alive(v) || !this.sits.has(v)), at = t && this.pointOf(t);
      const front = s.table && this.targets.get(a)?.[0], to = front && this.pointOf(front); // a desk that faces the board has its chair behind it
      if (to) c += Math.abs(between(s.yaw, toward(to[0] - s.x, to[2] - s.z))) * 0.04;
      else if (at) c += Math.abs(between(s.yaw, toward(at[0] - s.x, at[2] - s.z))) * 0.012;
      if (s.table) c += s.end ? 0.35 : !at && s.z > this.piece(a).middle[2] + 0.1 ? 0.8 : 0; // leave the camera's side of a table free
      for (const n of near) { const t = this.sits.get(n.A).slot, d = Math.hypot(s.x - t.x, s.z - t.z); c += n.how === 'across' || n.how === 'front' ? Math.abs(between(s.yaw, t.yaw + 180)) * 0.02 + Math.abs(d - 1.4) * 0.2 : Math.abs(d - 0.62) * 3; if (n.how === 'left' || n.how === 'right') c += (s.lz - t.lz) * (n.how === 'right' ? -1 : 1) > 0 ? 2 : 0; }
      if (side === 'left' || side === 'right') c -= s.lz * (side === 'right' ? 1 : -1) * k * 2; else if (/mid|cent/.test(side ?? '')) c += Math.abs(s.lz) * 2; else if (!deck && (side === 'front' || side === 'back')) c -= s.lx * (side === 'front' ? 1 : -1); else if (/head|end|foot/.test(side ?? '')) c += s.end || s.edge ? -1 : 0;
      if (s.pose === 'drive' && pose !== 'drive' && this.people.some((x) => x !== p && x.pose === 'drive')) c += 3;
      if (pose === 'drive' && s.pose !== 'drive') c += 3;
      if (s.edge && !(deck ? onGate(this, a, pose) : onSeat(pose))) c += 5;
      if (deck) c += (!!s.open === !!back ? 0 : 6) + (s.floor && onGate(this, a, pose) ? 2 : 0);
      return c;
    };
    const slot = slots.reduce((x, y) => (cost(y) < cost(x) ? y : x));
    let use = pose, y = slot.y, x = slot.x, z = slot.z;
    if (slot.table) {
      if (slot.low) use = onFloor(pose) ? pose : 'sit-cross';
      else if (!onSeat(pose) && !onFloor(pose) && (pose !== 'stand' || p.stands)) { this.take(a, slot, p); const [ux, uz] = ahead(slot.yaw); return this.put(p, [x + ux * 0.02, y, z + uz * 0.02], slot.yaw); } // they stand at it
      else {
        // A chair of its own, unless one is already there.
        const chairs = this.parts.filter((c) => ['chair', 'stool', 'gaming chair', 'armchair', 'wheelchair'].includes(c.kind) && !this.has(c) && !(this.rels.get(c) ?? []).some((q) => q.A && q.A !== a) && !(this.taken.get(c)?.size)), chair = chairs[0] ?? this.add({ name: 'chair', kind: slot.pose === 'type' && !this.parts.some((c) => ['blackboard', 'table'].includes(c.kind)) ? 'gaming chair' : 'chair' });
        this.put(chair, [x, y, z], slot.yaw);
        const own = this.slotsOf(chair)[0]; this.take(chair, own, p);
        y = own.y; x = own.x; z = own.z; use = onSeat(pose) && pose !== 'sit' ? pose : p.holds && /control|gamepad/i.test(JSON.stringify(p.holds)) ? 'sit-forward' : slot.pose && !p.holds ? slot.pose : 'sit-chair';
      }
    } else if (slot.lie) {
      if (!lie) { use = 'sit-back'; const [ux, uz] = ahead(slot.yaw); x -= ux * 0.42; z -= uz * 0.42; } else if (use === 'lie') use = 'lie-down';
    } else if (slot.floor) {
      use = onSeat(pose) ? 'sit-cross' : pose;
      if (lie) { const [ux, uz] = ahead(slot.yaw); x += ux * 0.52; z += uz * 0.52; } // with their head behind the cab
    } else if (slot.pose) use = slot.pose; else use = onSeat(pose) && pose !== 'sit' && !(['drive', 'ride'].includes(pose)) ? pose : /control|gamepad/i.test(JSON.stringify(p.holds ?? '')) ? 'sit-forward' : /slump|sad/.test(pose) ? 'sit-slump' : 'sit-chair';
    if (use !== p.pose) this.set(p, 'pose', use);
    this.take(a, slot, p);
    this.put(p, [x, onSeat(use) ? y - 0.44 * h : y, z], slot.yaw);
    return true;
  }
  // Feet rest on whatever is under them, on a low seat or in a car too.
  plant(p) {
    if (p.kind !== 'person' || !onSeat(p.pose) || p.was?.adjust) return;
    const P = this.piece(p), h = p.height ?? 1, all = this.done.filter((o) => o !== P && !alive(o.part)), base = POSES[p.pose], feet = {}, floor = this.floorAt(p.at[0], p.at[2]);
    for (const k of ['footR', 'footL']) {
      const [x, , z] = P.spot(...base[k]), hips = P.at[1] + base.hips[1] * h, low = P.at[1] + base[k][1] * h - 0.05 * h, s = under(x, z, hips - 0.12, all, undefined, floor);
      if (low < s.y - 0.015) { const up = (s.y - P.at[1]) / h + 0.05; feet[k] = [+(base[k][0] + clamp(up - base[k][1], 0, 0.3) * 0.7).toFixed(3), +up.toFixed(3), base[k][2]]; }
    }
    if (Object.keys(feet).length) this.set(p, 'adjust', { ...p.adjust, ...feet });
  }
  floorAt(x, z) { const s = this.platform && this.piece(this.platform), t = s && this.topOf(this.platform); if (!t) return 0; const r = s.rect(); return Math.abs((x - r.x) * r.c - (z - r.z) * r.s) < r.hx + 0.05 && Math.abs((x - r.x) * r.s + (z - r.z) * r.c) < r.hz + 0.05 ? s.at[1] + t.y : this.low ?? 0; }

  // ---------- small things ----------
  // Rests something on a table, a shelf, a seat or a rug.
  rest(p, r, rels) {
    const a = r.A, A = this.piece(a), P = this.piece(p), s = a.scale ?? 1, top = this.topOf(a);
    if (!top) {
      const spot = this.free(a).filter((t) => !t.table).sort((x, y) => Math.abs(y.lz) - Math.abs(x.lz))[0];
      if (!spot) return false;
      this.take(a, spot, p);
      return this.put(p, [spot.x, spot.y, spot.z], spot.yaw + (seed(p) - 0.5) * 40);
    }
    const near = rels.filter((x) => x !== r && x.A && this.has(x.A)).map((x) => [x.how, x.A]), y = A.at[1] + top.y * s, mine = this.people.filter((q) => this.has(q)), flat = facts(p).faces, big = Math.max(P.size.max[0] - P.size.min[0], P.size.max[2] - P.size.min[2]);
    const deck = facts(a).deck, others = this.done.filter((o) => o !== A && o !== P && (!alive(o.part) || (deck && this.taken.get(a) && [...this.taken.get(a)].some(([t, q]) => q === o.part && t.floor))) && Math.abs(o.world.min[1] - y) < 0.12 && !facts(o.part).flat), side = deck ? undefined : r.side;
    if (deck) this.bases.set(p, a);
    // One of several plates or glasses goes in front of one of the people sitting there.
    const g = this.groups.get(p), at = [...this.sits].filter(([, v]) => v.a === a && v.slot.table && !v.slot.pose).map(([, v]) => v.slot), mineAt = g && !near.length && /plate|bowl|glass|cup|mug|chopsticks/.test(p.kind) && at.length > 1 && g.i < at.length ? at[g.i] : null, tall = /glass|cup|mug/.test(p.kind);
    const own = mineAt && (([fx, fz], k) => [mineAt.x + fx * k + (tall ? -fz * 0.2 : 0), mineAt.z + fz * k + (tall ? fx * 0.2 : 0)])(ahead(mineAt.yaw), tall ? 0.56 : 0.47);
    let best;
    const hx = Math.min((P.size.max[0] - P.size.min[0]) / 2, 0.3), slim = (l) => { const k = deck ? Math.min(big / 2, (l[1] - l[0]) / 2) : 0; return range((l[0] + k) * s, (l[1] - k) * s, 0.055); }, steps = [slim(top.x), slim(top.z)];
    for (const lx of steps[0]) for (const lz of steps[1]) {
      const [x, , z] = A.spot(lx / s, 0, lz / s), who = mine.reduce((b, q) => { const d = Math.hypot(q.at[0] - x, q.at[2] - z); return !b || d < b.d ? { q, d } : b; }, null);
      const yaw = p.kind === 'pizza' ? A.yaw + (lz < 0 ? 90 : -90) : flat && who ? toward(who.q.at[0] - x, who.q.at[2] - z) : this.aim(p, x, z, A.yaw + (['chess', 'board game', 'pizza', 'computer', 'tv', 'laptop'].includes(p.kind) ? 0 : (seed(p) - 0.5) * 50)), [ox, oz] = this.from(P, x, z, yaw), q = P.rect(0.012, [ox, y, oz], yaw);
      let bad = Math.hypot(lx - (top.x[0] + top.x[1]) * s * 0.5, lz - (top.z[0] + top.z[1]) * s * 0.5) * (big > 0.24 ? 0.5 : 0.12) + seed({ name: `${p.name}${lx.toFixed(2)}${lz.toFixed(2)}` }) * 0.03;
      if (own) bad += Math.hypot(own[0] - x, own[1] - z) * 4;
      for (const o of others) { const hit = overlap(q, o.rect()); if (hit) bad += 0.5 + hit * 6; }
      for (const [how, n] of near) { const c = this.piece(n), [fx, fz] = ahead(c.yaw), k = how === 'behind' ? -0.5 : 0.52, t = alive(n) ? [c.at[0] + fx * k, c.at[2] + fz * k] : [c.middle[0], c.middle[2]]; bad += Math.abs(Math.hypot(t[0] - x, t[1] - z) - (alive(n) || how === 'above' ? 0 : 0.2)) * 1.4; }
      if (side === 'left' || side === 'right') bad += lz * (side === 'right' ? 1 : -1) * (facts(a).seats ? -1 : 1) * 0.8; else if (side === 'front') bad -= lx; else if (side === 'back') bad += lx; else if (/edge|end/.test(side ?? '')) bad -= Math.abs(lz) * 0.8;
      // Tall things stay out of the middle, where they'd hide faces.
      if (P.size.max[1] > 0.3 && !side && !/cake|computer|tv/.test(p.kind)) bad -= Math.abs(lz) * 0.5 + (facts(a).wallSide ? -lx * 0.6 : 0);
      if (deck && P.size.max[1] > 0.3) bad = bad * 0.4 - lx * 1.4; // in a truck, right behind the cab
      if (p.kind === 'computer' || p.kind === 'tv') bad += Math.abs(lx + hx * 0.2) * 2;
      if (!best || bad < best.bad) best = { bad, at: [ox, y, oz], yaw };
    }
    return this.put(p, best.at, best.yaw);
  }

  // ---------- walls, windows and the ceiling ----------
  // What is already on a wall or stands high in front of it: [from, to, low, high].
  onWall(side, skip) {
    const w = this.wall(side), out = [], s = [Math.sin(rad(w.yaw)), Math.cos(rad(w.yaw))], [ox, oz] = w.spot(0), [fx, fz] = ahead(w.yaw);
    for (const win of Array.isArray(this.room.windows) ? this.room.windows : []) if (win.wall === side && win.at) { const t = this.along(side, win.at[0]); out.push([t - win.wide / 2 - (win.curtains ? 0.42 : 0.08), t + win.wide / 2 + (win.curtains ? 0.42 : 0.08), win.at[1] - win.high / 2 - (win.curtains ? 0.3 : 0.08), win.at[1] + win.high / 2 + 0.15]); }
    for (const o of this.done) {
      if (o === skip || isScenery(o.part)) continue;
      const { min, max } = o.world, c = o.rect(), k = this.reach(o, o.yaw, ...s), off = (c.x - ox) * fx + (c.z - oz) * fz - this.reach(o, o.yaw, fx, fz), t = (c.x - ox) * s[0] + (c.z - oz) * s[1];
      if (off < 0.55) out.push([t - k, t + k, min[1], max[1]]);
    }
    return out;
  }
  // A window's place counts from the left as seen from inside; ours counts along the wall.
  along(side, x) { return { back: x, left: -x, front: -x, right: x }[side] ?? x; }
  // Where people's faces will be seen against: the walls behind them come first.
  behindPeople(side) { const [fx, fz] = ahead(this.wall(side).yaw), l = this.people.filter((p) => this.has(p)); return l.length ? l.reduce((n, p) => { const [x, z] = ahead(this.piece(p).yaw); return n + x * fx + z * fz; }, 0) / l.length : side === 'back' ? 1 : 0; }
  pin(p, rels) {
    const P = this.piece(p), i = facts(p), { min, max } = P.size, k = (max[2] - min[2]) / 2, r = rels.find((x) => x.how === 'wall'), over = rels.find((x) => x.A && x.A !== p && x.A.kind !== 'room' && this.has(x.A)), h = this.size.h;
    let best;
    for (const side of ['back', 'left', 'right', 'front']) {
      const w = this.wall(side), used = this.onWall(side, P), s = [Math.sin(rad(w.yaw)), Math.cos(rad(w.yaw))], [ox, oz] = w.spot(0), [fx, fz] = ahead(w.yaw);
      for (const t of range(-(w.across / 2 - k - 0.1), w.across / 2 - k - 0.1, 0.1)) for (const y of i.wall ? [i.wall, i.wall + 0.25, i.wall - 0.2, i.wall + 0.45] : [0]) {
        if (y + max[1] > h - 0.04) continue;
        let bad = Math.abs(y - i.wall) * 0.4 + (r?.wall && r.wall !== 'any' ? (r.wall === side ? 0 : 2) : 0.5 - this.behindPeople(side) * 0.4) + Math.abs(t) * 0.05;
        if (over) { const c = this.piece(over.A).rect(), u = (c.x - ox) * s[0] + (c.z - oz) * s[1], off = (c.x - ox) * fx + (c.z - oz) * fz; bad += Math.abs(u - t) * 0.6 + Math.max(0, off - 0.4) * 0.6; }
        for (const [a, b, low, high] of used) { const x = Math.min(b, t + k + 0.05) - Math.max(a, t - k - 0.05), v = Math.min(high, y + max[1] + 0.04) - Math.max(low, y + min[1] - 0.04); if (x > 0 && v > 0) bad += 0.6 + Math.min(x, v) * 5; }
        if (!best || bad < best.bad) best = { bad, side, t, y, yaw: w.yaw, at: [ox + s[0] * t + fx * 0.004, y, oz + s[1] * t + fz * 0.004] };
      }
    }
    return this.put(p, best.at, best.yaw);
  }
  // Windows go where nothing tall stands in front of them.
  windows(list) {
    const out = [];
    this.set(this.room, 'window', undefined);
    this.set(this.room, 'windows', out);
    for (const want of list) {
      let best;
      const h = this.size.h, wide = num(want.wide) ? clamp(want.wide, 0.6, 3.4) : 1.5, high = num(want.high) ? clamp(want.high, 0.5, h - 0.5) : 1.2, y = num(want.at?.[1]) ? clamp(want.at[1], high / 2 + 0.15, h - high / 2 - 0.15) : clamp(1.5, high / 2 + 0.2, h - high / 2 - 0.2), near = want.near && this.has(want.near) && this.piece(want.near);
      for (const side of ['back', 'left', 'right', 'front']) {
        if (want.wall && want.wall !== side) continue;
        const w = this.wall(side), used = this.onWall(side), s = [Math.sin(rad(w.yaw)), Math.cos(rad(w.yaw))], [ox, oz] = w.spot(0), k = Math.min(wide, w.across - 0.5) / 2, edge = want.curtains ? 0.42 : 0.1;
        for (const t of range(-(w.across / 2 - k - edge), w.across / 2 - k - edge, 0.1)) {
          let bad = Math.abs(t) * 0.12 + (want.wall ? 0 : 0.5 - this.behindPeople(side) * 0.45);
          if (near) { const [x, , z] = near.middle; bad += Math.hypot(ox + s[0] * t - x, oz + s[1] * t - z) * 0.5; }
          for (const [a, b, low, top] of used) { const x = Math.min(b, t + k + 0.05) - Math.max(a, t - k - 0.05), v = Math.min(top, y + high / 2) - Math.max(low, y - high / 2); if (x > 0 && v > 0.1) bad += 0.4 + x * v * 2; }
          if (!best || bad < best.bad) best = { bad, wall: side, at: [+this.along(side, t).toFixed(2), +y.toFixed(2)], wide: +(k * 2).toFixed(2), high };
        }
      }
      if (best) { delete best.bad; out.push({ ...best, ...(want.curtains && { curtains: want.curtains }) }); }
    }
  }
  hang(p, rels) {
    const over = rels.find((r) => r.A && this.has(r.A)), c = over ? this.piece(over.A).middle : [this.heart[0], 0, this.heart[1]];
    return this.put(p, [c[0], this.room ? this.size.h : (over ? this.piece(over.A).world.max[1] : 1.8) + 1.1, c[2]], 0);
  }
}
export { find, known, extras, seed, facts };
