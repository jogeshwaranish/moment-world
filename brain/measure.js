// Measures a world without drawing it: where every shape is, what a straight line
// hits first, and what something would rest on. Each shape counts as a box or a
// ball, turned the way it really is. Metres, y is up, and turns are in degrees.
import * as THREE from 'three';
import { info, isThing, forget } from '../src/things.js';
import { grips } from '../src/hands.js';
import { POSES, reach } from '../src/person.js';
import { spread, blocks } from '../src/landscape.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), STILL = new THREE.Quaternion(), rad = THREE.MathUtils.degToRad;
export const clamp = THREE.MathUtils.clamp, deg = THREE.MathUtils.radToDeg;
export const num = (v) => typeof v === 'number' && Number.isFinite(v), point = (v) => Array.isArray(v) && v.length === 3 && v.every(num);
// Which way something turned by `a` faces, as [x, z], and the turn that faces a way.
export const ahead = (a) => [Math.cos(rad(a)), -Math.sin(rad(a))];
export const toward = (dx, dz) => deg(Math.atan2(-dz, dx));
export const between = (a, b) => ((((a - b) % 360) + 540) % 360) - 180; // the shortest way round, -180 to 180

export function frame(part, parent) {
  const s = part.scale ?? (part.kind === 'person' ? part.height ?? 1 : 1);
  const m = new THREE.Matrix4().compose(V(...(point(part.at) ? part.at : [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(point(part.turn) ? part.turn : [0, 0, 0]).map(rad))), V(s, s, s));
  return parent ? parent.clone().multiply(m) : m;
}
// One box or ball: `m` turns a shape one metre wide into it.
function solid(m, ball, clear) {
  const e = m.elements, c = [e[12], e[13], e[14]], h = [0, 1, 2].map((i) => (ball ? Math.hypot(e[i], e[i + 4], e[i + 8]) : Math.abs(e[i]) + Math.abs(e[i + 4]) + Math.abs(e[i + 8])) / 2);
  return { m, ball, clear, min: c.map((v, i) => v - h[i]), max: c.map((v, i) => v + h[i]) };
}
const along = (a, b, wide, thick = wide) => { const d = b.clone().sub(a); return [a.clone().addScaledVector(d, 0.5), [wide, d.length() + Math.min(wide, thick), thick], d.lengthSq() > 1e-9 ? new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()) : STILL]; };

// ---------- bodies ----------
// Where the joints of someone really are, in their own space.
export function joints(part) {
  const P = { ...(POSES[part.pose] ?? POSES.stand), ...part.adjust }, v = (k) => V(...P[k]);
  const hips = v('hips'), chest = v('chest'), head = v('head'), up = chest.clone().sub(hips).normalize(), hold = {};
  for (const g of grips(part.holds)) for (const s of ['R', 'L']) if (g[s] && !part.adjust?.['hand' + s]) hold[s] = P.lying ? V(chest.x - g[s][1], chest.y + g[s][0], chest.z + g[s][2]) : chest.clone().add(V(...g[s]));
  const out = { hips, chest, head, neck: hips.clone().addScaledVector(up, 0.51), lying: !!P.lying };
  for (const [s, z] of [['R', 1], ['L', -1]]) {
    out['shoulder' + s] = hips.clone().addScaledVector(up, 0.415).add(V(0, 0, 0.152 * z));
    [out['elbow' + s], out['hand' + s]] = reach(out['shoulder' + s], hold[s] ?? v('hand' + s), [0.29, 0.28], v('elbow' + s));
    out['hip' + s] = hips.clone().add(V(0.005, -0.02, 0.078 * z));
    [out['knee' + s], out['foot' + s]] = reach(out['hip' + s], v('foot' + s), [0.41, 0.41], v('knee' + s));
  }
  return out;
}
const DOGS = { lie: [[-0.5, 0, 0.42, 0.4], [0.45, 0.57]], sleep: [[-0.5, 0, 0.42, 0.34], [0.52, 0.15]], sit: [[-0.32, 0, 0.2, 0.74], [0.23, 0.84]], stand: [[-0.48, 0, 0.36, 0.72], [0.47, 0.88]], walk: [[-0.48, 0, 0.36, 0.72], [0.47, 0.88]] };
const CATS = { lie: [[-0.27, 0, 0.25, 0.22], [0.2, 0.25]], sleep: [[-0.27, 0, 0.25, 0.22], [0.24, 0.1]], sit: [[-0.2, 0, 0.12, 0.4], [0.08, 0.45]], stand: [[-0.27, 0, 0.22, 0.38], [0.26, 0.41]], walk: [[-0.27, 0, 0.22, 0.38], [0.26, 0.41]] };
export const isPet = (part) => ['dog', 'cat'].includes(part?.kind), alive = (part) => part?.kind === 'person' || isPet(part);
const petOf = (part) => { const l = part.kind === 'cat' ? CATS : DOGS; return l[part.pose] ?? l.lie; };
// The head, and the way the face points, in the world. For anyone with a face.
export function faceOf(part, look = part.look?.first ?? [0, 0]) {
  const m = frame(part), [turn, tilt] = look.map(rad), way = V(Math.cos(turn) * Math.cos(tilt), Math.sin(tilt), -Math.sin(turn) * Math.cos(tilt));
  let head;
  if (isPet(part)) head = V(...petOf(part)[1], 0); else { const j = joints(part); head = j.head; if (j.lying) way.set(-way.y, way.x, way.z); }
  return { at: head.applyMatrix4(m), way: way.transformDirection(m), size: (part.kind === 'cat' ? 0.2 : 0.3) * (part.scale ?? part.height ?? 1) };
}
export const jointsAt = (part) => { const m = frame(part); return Object.fromEntries(Object.entries(joints(part)).map(([k, v]) => [k, v.isVector3 ? v.applyMatrix4(m) : v])); };

// ---------- every shape of a part ----------
const near = (x, z) => Math.hypot(x, z) < 30;
const KIND = {
  person(p, put) {
    const j = joints(p), limb = (a, b, w, t) => put(...along(j[a], j[b], w, t));
    limb('hips', 'neck', 0.25, 0.33); put(j.head, [0.3, 0.32, 0.3], STILL, true);
    for (const s of ['R', 'L']) { limb('shoulder' + s, 'elbow' + s, 0.1); limb('elbow' + s, 'hand' + s, 0.09); limb('hip' + s, 'knee' + s, 0.15); limb('knee' + s, 'foot' + s, 0.12); put(j['foot' + s].clone().add(V(0.05, 0, 0)), [0.2, 0.09, 0.09]); }
  },
  dog(p, put) { const [[x0, y0, x1, y1], head] = petOf(p); put(V((x0 + x1) / 2, (y0 + y1) / 2, 0), [x1 - x0, y1 - y0, 0.32]); put(V(...head, 0), [0.3, 0.26, 0.24], STILL, true); },
  cat(p, put) { const [[x0, y0, x1, y1], head] = petOf(p); put(V((x0 + x1) / 2, (y0 + y1) / 2, 0), [x1 - x0, y1 - y0, 0.24]); put(V(...head, 0), [0.17, 0.17, 0.18], STILL, true); },
  furry(p, put) { for (const b of p.balls ?? []) put(V(b[0], b[1], b[2]), [b[3] * 2, (b[4] ?? b[3]) * 2, (b[5] ?? b[3]) * 2], STILL, true); },
  fire(p, put) { const s = num(p.size) ? p.size : 1; put(V(0, 0.28 * s, 0), [0.75 * s, 0.56 * s, 0.75 * s]); },
  trees(p, put) { for (const [x, y, z, h] of spread(p, {}, [2, 4]).filter(([a, , b]) => near(a, b))) { put(V(x, y + 0.2 * h, z), [0.08 * h, 0.45 * h, 0.08 * h]); put(V(x, y + 0.64 * h, z), [0.5 * h, 0.7 * h, 0.5 * h], STILL, true); } },
  hills(p, put) { for (const h of p.list ?? []) if (point(h.at)) put(V(...h.at), [h.wide, h.high * 2, h.deep ?? h.wide * 0.7], STILL, true); },
  city(p, put) { for (const b of blocks(p).list) put(V(b.x, b.y + b.h / 2, b.z), [b.w, b.h, b.w]); },
  tent(p, put) {
    const { half = 1.95, high = 2.4, deep = 3.9 } = p, slope = Math.hypot(half, high);
    for (const s of [-1, 1]) put(V((s * half) / 2, high / 2, deep / 2), [0.05, slope, deep], new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), s * Math.atan2(half, high)));
    for (let i = 0; i < 4; i++) put(V(0, (high * (i + 0.5)) / 4, deep), [half * 2 * (1 - (i + 0.5) / 4), high / 4, 0.05]);
  },
};
export function solids(part, parent, out = [], clear = false) {
  if (!part || typeof part !== 'object') return out;
  const m = frame(part, parent), see = clear || part.finish === 'glass' || part.finish === 'pane';
  const put = (at, size, turn = STILL, ball = false) => out.push(solid(m.clone().multiply(new THREE.Matrix4().compose(at, turn, V(...size.map((v) => Math.max(Math.abs(v), 0.001))))), ball, see));
  if (part.kind) { if (isThing(part)) for (const p of info(part).parts) solids(p, m, out, see); else KIND[part.kind]?.(part, put); } else if (part.shape === 'limb') {
    if (point(part.from) && point(part.to)) put(...along(V(...part.from), V(...part.to), 2 * Math.max(...[part.thick].flat().filter(num), 0.002)));
  } else if (part.shape) {
    const s = point(part.size) ? part.size : num(part.size) ? [part.size, part.size, part.size] : [1, 1, 1];
    if (part.shape === 'half') put(V(0, s[1] * 0.23, 0), [s[0] * 0.86, s[1] * 0.46, s[2] * 0.86]);
    else if (part.shape === 'cone' || part.shape === 'pyramid') { put(V(0, -s[1] * 0.25, 0), [s[0] * 0.75, s[1] * 0.5, s[2] * 0.75]); put(V(0, s[1] * 0.25, 0), [s[0] * 0.3, s[1] * 0.5, s[2] * 0.3]); } else if (part.shape === 'ring') for (const k of [-0.5, 0.5]) { put(V(k * s[0], 0, 0), [s[0] * 0.12, s[1] * 0.7, s[2] * 0.12]); put(V(0, k * s[1], 0), [s[0] * 0.7, s[1] * 0.12, s[2] * 0.12]); } else put(V(0, 0, 0), s, STILL, part.shape === 'sphere' || part.shape === 'rock');
  }
  for (const c of Array.isArray(part.parts) ? part.parts : []) solids(c, m, out, see);
  return out;
}
export function bounds(list) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const s of list) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], s.min[i]); max[i] = Math.max(max[i], s.max[i]); }
  return list.length ? { min, max } : { min: [0, 0, 0], max: [0, 0, 0] };
}

// ---------- one part of the world ----------
// Everything faces +x when it isn't turned, except a tent, whose doorway faces −z.
export const frontOf = (part) => (part?.kind === 'tent' ? 90 : 0);
export class Piece {
  constructor(part) { this.part = part; }
  // Its shapes as if it stood in the middle, facing +x. Kept until `changed`.
  get own() { if (this.shapes) return this.shapes; try { return (this.shapes = this.build()); } catch { return (this.shapes = []); } } // something half described takes up no room
  build() { return (solids({ ...this.part, at: undefined, turn: point(this.part.turn) && (this.part.turn[0] || this.part.turn[2]) ? [this.part.turn[0], 0, this.part.turn[2]] : [0, -frontOf(this.part), 0] })); }
  get size() { return (this.box ??= bounds(this.own)); }
  changed() { forget(this.part); this.shapes = this.box = this.stands = undefined; return this; }
  get at() { return point(this.part.at) ? this.part.at : [0, 0, 0]; }
  get yaw() { return (this.part.turn?.[1] ?? 0) + frontOf(this.part); }
  // The same shapes where they really are.
  get world() {
    const key = `${this.at}|${this.part.turn}`;
    if (this.stands?.key !== key) { let list = []; try { list = solids(this.part); } catch { /* the same */ } const b = bounds(list); this.stands = { key, list, ...b }; }
    return this.stands;
  }
  // A place in its own space, in the world.
  spot(x, y, z) { return V(x, y, z).applyMatrix4(frame(this.part)).toArray(); }
  get middle() { const { min, max } = this.world; return min.map((v, i) => (v + max[i]) / 2); }
  // The floor it takes up: a rectangle turned the way it is.
  rect(gap = 0, at = this.at, yaw = this.yaw) {
    const { min, max } = this.size, c = Math.cos(rad(yaw)), s = Math.sin(rad(yaw)), x = (min[0] + max[0]) / 2, z = (min[2] + max[2]) / 2;
    return { x: at[0] + x * c + z * s, z: at[2] - x * s + z * c, c, s, hx: (max[0] - min[0]) / 2 + gap, hz: (max[2] - min[2]) / 2 + gap, low: at[1] + min[1], high: at[1] + max[1] };
  }
}
// How far two rectangles on the floor are pushed into each other. 0 when they aren't.
export function overlap(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  let least = Infinity;
  for (const [ux, uz] of [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]]) {
    const reachOf = (r) => r.hx * Math.abs(ux * r.c - uz * r.s) + r.hz * Math.abs(ux * r.s + uz * r.c), gap = reachOf(a) + reachOf(b) - Math.abs(dx * ux + dz * uz);
    if (gap <= 0) return 0;
    least = Math.min(least, gap);
  }
  return least;
}

// ---------- straight lines ----------
function slab(o, d, min, max, far) {
  let a = 0, b = far;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < min[i] || o[i] > max[i]) return -1; continue; }
    let p = (min[i] - o[i]) / d[i], q = (max[i] - o[i]) / d[i];
    if (p > q) [p, q] = [q, p];
    a = Math.max(a, p); b = Math.min(b, q);
    if (a > b) return -1;
  }
  return a;
}
const HALF = [0.5, 0.5, 0.5], LOW = [-0.5, -0.5, -0.5];
function meets(s, o, d, far) {
  if (slab(o, d, s.min, s.max, far) < 0) return -1;
  const e = (s.inv ??= s.m.clone().invert().elements);
  const p = [0, 1, 2].map((i) => e[i] * o[0] + e[i + 4] * o[1] + e[i + 8] * o[2] + e[i + 12]), v = [0, 1, 2].map((i) => e[i] * d[0] + e[i + 4] * d[1] + e[i + 8] * d[2]);
  if (!s.ball) return slab(p, v, LOW, HALF, far);
  const a = v[0] ** 2 + v[1] ** 2 + v[2] ** 2, b = p[0] * v[0] + p[1] * v[1] + p[2] * v[2], c = p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - 0.25, k = b * b - a * c;
  if (c <= 0) return 0;
  if (k < 0) return -1;
  const t = (-b - Math.sqrt(k)) / a;
  return t >= 0 && t <= far ? t : -1;
}
// The first thing on the way from one place to another: { piece, k }, with k from 0
// to 1, or null. Glass doesn't count when looking.
export function first(from, to, pieces, skip = () => false, looking = true) {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  let best = null;
  for (const piece of pieces) {
    if (skip(piece)) continue;
    const w = piece.world, far = best?.k ?? 1;
    if (!w.list.length || slab(from, d, w.min, w.max, far) < 0) continue;
    for (const s of w.list) { if (looking && s.clear) continue; const k = meets(s, from, d, best?.k ?? 1); if (k >= 0 && (!best || k < best.k)) best = { piece, k }; }
  }
  return best;
}
// The height of whatever is right under a place, and what that is. The floor is 0.
export function under(x, z, from, pieces, skip, floor = 0) {
  const hit = first([x, from, z], [x, floor - 0.001, z], pieces, skip, false);
  return hit ? { y: from + (floor - 0.001 - from) * hit.k, piece: hit.piece } : { y: floor, piece: null };
}
// Whether a place is inside something, or closer to it than `gap`.
export function inside(at, pieces, gap = 0, skip = () => false) {
  for (const piece of pieces) {
    if (skip(piece)) continue;
    const { min, max, list } = piece.world;
    if (at.some((v, i) => v < min[i] - gap || v > max[i] + gap)) continue;
    for (const s of list) if (!s.clear && at.every((v, i) => v >= s.min[i] - gap && v <= s.max[i] + gap)) {
      // Close to its outline: check against the shape itself, turned as it is.
      const e = (s.inv ??= s.m.clone().invert().elements), p = [0, 1, 2].map((i) => e[i] * at[0] + e[i + 4] * at[1] + e[i + 8] * at[2] + e[i + 12]), wide = [0, 1, 2].map((i) => 1 / Math.hypot(e[i], e[i + 4], e[i + 8]));
      if (s.ball ? Math.hypot(...p.map((v, i) => v / (0.5 + gap / wide[i]))) < 1 : p.every((v, i) => Math.abs(v) < 0.5 + gap / wide[i])) return piece;
    }
  }
  return null;
}
