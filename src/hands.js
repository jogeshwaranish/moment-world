// Hands: how they look, and how they hold things.
// A hand points along +x with its back up. Everything is written for the right
// hand, whose thumb is on the -z side; the left one is its mirror image.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rad } from './shapes.js';
import { info, known, extras } from './things.js';

const V = (...a) => new THREE.Vector3(...a), { clamp } = THREE.MathUtils;
const FINGER = 0.0118, THIN = 0.016; // how thick a finger is, and the smallest ring that fingers make
export const PALM = 0.038; // from the wrist to the middle of the palm
const TOUCH = [0.027, -0.016]; // what is held touches the hand here, where the fingers begin

// ---------- how a hand looks ----------
const bone = (a, b, thick) => {
  const d = b.clone().sub(a), long = d.length();
  return new THREE.CapsuleGeometry(thick, long, 5, 12).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate(...a.clone().add(b).multiplyScalar(0.5));
};
// Joint by joint around something, `far` from its middle: over the front (1) or behind it (-1).
const around = ([x, y], lengths, [mx, my], far, way) => lengths.map((l) => {
  const dx = mx - x, dy = my - y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx) + way * Math.acos(clamp((d * d + l * l - far * far) / (2 * d * l), -1, 1));
  return [(x += l * Math.cos(a)), (y += l * Math.sin(a))];
});
// Flat and loose, or closed around something that is `round` there. `thumb` and
// `index` are the joints of a finger that has something of its own to do.
export function hand(side, skin, { round, thumb, index } = {}) {
  const shapes = [new THREE.SphereGeometry(0.5, 24, 18).scale(0.082, 0.05, 0.078)], r = Math.max(round ?? 0, THIN), middle = [TOUCH[0], TOUCH[1] - r];
  const finger = (joints, thick) => joints.slice(1).forEach((to, i) => shapes.push(bone(V(joints[i][0], joints[i][1], joints[i][2] * side), V(to[0], to[1], to[2] * side), thick)));
  [[-0.027, 0.052], [-0.009, 0.06], [0.009, 0.058], [0.027, 0.048]].forEach(([z, long], i) => {
    if (!round) finger([[0.022, 0, z], [0.022 + long, -0.01, z * 1.12]], FINGER);
    else finger([[0.022, -0.003, z], ...(!i && index ? index : around([0.022, -0.003], [0.43, 0.33, 0.26].map((k) => k * (long + 0.01)), middle, r + FINGER, 1).map((p) => [...p, z]))], FINGER);
  });
  if (!round) finger([[-0.01, 0, -0.034], [0.03, -0.012, -0.056]], 0.013);
  else finger([[-0.012, -0.002, -0.026], ...(thumb ?? (r < 0.047 ? around([-0.012, -0.004], [0.034, 0.028], middle, r + 0.013, -1).map((p, i) => [...p, -0.037 - i * 0.004]) : [[0.008, -0.008, -0.05], [0.034, -0.012, -0.06]]))], 0.0132);
  return new THREE.Mesh(mergeGeometries(shapes), skin);
}

// ---------- how things are held ----------
// Where a hand touches the thing (`spot`), where its fingers point (`way`) and where
// its back faces, as the person holding it sees it: x ahead, y up, z to the right.
// Around something round or thin, `high` up it. `under` turns the palm up.
const clasp = (high, round, { inward = 30, under = 0, out = 0, x = 0 } = {}) => {
  const a = rad(inward), b = rad(under), back = [Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b)], r = Math.max(round, THIN);
  return { spot: [x + back[0] * r, high + back[1] * r, out + back[2] * r], way: [Math.cos(a), 0, -Math.sin(a)], back, round };
};
// The palm against a flat side, `wide` from the middle.
const beside = (high, wide) => ({ spot: [0, high, wide], way: [1, 0, -0.12], back: [0.12, 0, 1], round: 1 });
// From below, with the thumb over an edge that is `wide` from the middle and `top` high.
const below = (wide, top) => ({ spot: [-0.01, 0.001, wide - 0.036], way: [0.6, 0, -0.8], back: [0, -1, 0], round: 1, thumb: [[0.012, top + 0.004, wide + 0.012], [0.022, top + 0.012, wide - 0.018]] });
// By a handle, with the arm hanging down.
const carried = (high, round, z = 0) => ({ spot: [0, high, z + Math.max(round, THIN)], way: [0, -1, 0], back: [0, 0, 1], round });
// By the side of something thin and flat: the fingers behind it, the thumb in front.
const sheet = (high, wide, back = 0.007, front = -back) => ({ spot: [back, high, wide - 0.012], way: [0, 0.5, -0.87], back: [1, 0, 0], round: 1, thumb: [[(back + front) / 2, high + 0.034, wide + 0.012], [front - 0.012, high + 0.056, wide - 0.016]] });

// Where the thing is, from the middle of the chest, how it is turned, and what the
// right hand does; `both` hands do the same unless the left one has its own.
const one = (from, turn, R, more) => ({ from, turn, R, ...more }), both = (from, turn, R, more) => ({ from, turn, R, L: R, ...more });
const wide = (thing) => info(thing).parts[0].size[0]; // the first shape of these is as wide as the whole
const GRIPS = {
  controller: both([0.35, -0.215, 0], [0, 0, 24], { spot: [-0.0015, 0.017, 0.083], way: [0.914, 0, -0.407], back: [0.387, -0.309, 0.869], round: 0.02, thumb: [[-0.022, 0.076, 0.09], [-0.011, 0.084, 0.05]], index: [[0.055, 0.043, 0.09], [0.061, 0.043, 0.062]] }),
  phone: one([0.35, -0.08, 0.05], [0, 180, 18], sheet(0.05, 0.041), { lean: 18 }), tablet: both([0.37, -0.18, 0], [0, 180, 12], sheet(0.07, 0.165), { lean: 28 }), photo: both([0.35, -0.14, 0], [0, 180, 0], sheet(0.05, 0.08), { lean: 14 }),
  letter: both([0.35, -0.07, 0], [0, 180, -48], sheet(-0.04, 0.075, 0.002), { lean: 42 }), book: both([0.35, -0.1, 0], [0, 180, -38], sheet(-0.05, 0.14, -0.022, -0.045), { lean: 52 }), camera: both([0.33, 0.08, 0], [0, 0, 0], clasp(0.04, 0.028, { out: 0.037 })),
  cup: one([0.32, -0.11, 0.09], [0, 180, 0], clasp(0.045, 0.0425), { left: [0, 0, 0] }), glass: one([0.32, -0.13, 0.09], [0, 0, 0], clasp(0.06, 0.035)), can: one([0.32, -0.12, 0.09], [0, 0, 0], clasp(0.055, 0.033)), bottle: one([0.32, -0.16, 0.1], [0, 0, 0], clasp(0.08, 0.036)),
  candle: one([0.32, -0.12, 0.06], [0, 0, 0], clasp(0.045, 0.0275)), 'ice cream': one([0.3, 0, 0.06], [0, 0, 0], clasp(0.065, 0.017)), bouquet: one([0.32, -0.16, 0.07], [0, 0, -14], clasp(0.07, 0.024)), sparkler: one([0.36, 0.12, 0.16], [0, 0, -30], clasp(0.035, 0.003)), microphone: one([0.34, 0.09, 0.01], [0, 0, 28], clasp(0.06, 0.015)),
  umbrella: one([0.22, -0.12, 0.15], [0, 0, 0], clasp(0.09, 0.01)), balloons: one([0.22, -0.12, 0.2], [0, 0, 0], clasp(0.12, 0.004)),
  bowl: both([0.35, -0.21, 0], [0, 0, 0], clasp(0.1, 0.112, { under: 38 })), popcorn: both([0.33, -0.24, 0], [0, 0, 0], clasp(0.08, 0.085)), 'teddy bear': both([0.3, -0.24, 0], [0, 0, 0], clasp(0.08, 0.09)), trophy: both([0.33, -0.08, 0], [0, 0, 0], clasp(0.22, 0.008, { out: 0.15 })),
  plate: both([0.37, -0.14, 0], [0, 0, 0], below(0.125, 0.016)), cake: both([0.42, -0.14, 0], [0, 0, 0], below(0.18, 0.012)), burger: both([0.34, -0.04, 0], [0, 0, 0], below(0.1, 0.011)), pizza: both([0.46, -0.16, 0], [0, 0, 0], below(0.21, 0.025)),
  gift: (o) => both([0.18 + wide(o) / 2, -0.25, 0], [0, 0, 0], beside(0.1, wide(o) / 2)), 'cardboard box': (o) => both([0.18 + wide(o) / 2, -0.27, 0], [0, 0, 0], beside(0.12, wide(o) / 2)),
  ball: (o) => { const r = wide(o) / 2; return r < 0.05 ? one([0.32, -0.12, 0.08], [0, 0, 0], clasp(r, r)) : both([0.19 + r, -0.12 - r, 0], [0, 0, 0], clasp(r, r, { under: 20 })); },
  lantern: one([0.06, -0.8, 0.3], [0, 0, 0], carried(0.39, 0.007)), suitcase: one([0.05, -1.165, 0.3], [0, -90, 0], carried(0.66, 0.013)), backpack: one([0.05, -0.92, 0.3], [0, -90, 0], carried(0.49, 0.005, -0.02)), lunchbox: one([0.05, -0.56, 0.28], [0, -90, 0], carried(0.1, 0.01)),
  skateboard: one([0.05, -0.32, 0.3], [-90, 0, 0], carried(-0.088, 0.012, -0.1), { lean: 0 }), // under the arm, the fingers around its lower edge
  'fishing rod': both([0.24, -0.34, 0], [0, 0, -48], clasp(0.05, 0.016), { L: clasp(0.15, 0.016) }), bat: both([0.26, -0.24, 0.12], [20, 0, 24], clasp(0.17, 0.017), { L: clasp(0.08, 0.017) }),
  laptop: both([0.41, -0.23, 0], [0, 180, 0], { spot: [-0.035, 0.034, 0.1], way: [0.87, 0, -0.5], back: [0, 1, 0], round: 0.2 }),
  // Strumming takes a loose hand, and the guitar stays where the body is.
  guitar: both([0.19, -0.3, 0.2], [-72, 0, 0], { wrist: [0.2, -0.24, 0.14] }, { L: clasp(0.72, 0.026, { inward: 0, x: 0.045 }), chest: true, size: 0.92 }),
  // The open palm, for anything else.
  other: one([0.34, -0.1, 0.1], [0, 0, 0], { spot: [0, 0, 0], way: [0.95, 0, -0.3], back: [0, -1, 0], round: 0.09 }),
};
const turned = ([a, b, c]) => new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(a), rad(b), rad(c)));
// Puts a hand on a thing: how it is turned, and where its palm and wrist are from the chest.
function put({ wrist, spot, way, back, round, thumb, index }, side, from, lean, k) {
  if (wrist) return { wrist: [wrist[0], wrist[1], wrist[2] * side] };
  const seen = (p) => V(p[0], p[1], p[2] * side), x = seen(way).normalize(), z = x.clone().cross(seen(back)).normalize();
  const turn = lean.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z))), undo = turn.clone().invert();
  const at = (p) => seen(p).multiplyScalar(k).applyQuaternion(lean).add(from), palm = at(spot).sub(V(...TOUCH, 0).applyQuaternion(turn));
  const own = (joints) => joints?.map((p) => { const q = at(p).sub(palm).applyQuaternion(undo); return [q.x, q.y, q.z * side]; });
  return { turn, palm, wrist: palm.clone().sub(V(PALM, 0, 0).applyQuaternion(turn)).toArray(), round: round * k, thumb: own(thumb), index: own(index) };
}
// Both hands, or only one: where the wrists are, and the thing as seen from the palms.
function hold(g, side, k) {
  const flip = side === 'L' && !g.L, from = V(g.from[0], g.from[1], flip ? -g.from[2] : g.from[2]), turn = flip ? g.left ?? [-g.turn[0], -g.turn[1], g.turn[2]] : g.turn;
  const lean = g.lean === undefined ? turned(turn).multiply(turned([0, turn[1], 0]).invert()) : turned([0, 0, -g.lean]);
  const hands = { R: flip ? null : put(g.R, 1, from, lean, k), L: g.L || flip ? put(g.L ?? g.R, -1, from, lean, k) : null }, palms = [hands.R, hands.L].flatMap((h) => h?.palm ?? []);
  const at = g.chest ? from : palms.reduce((sum, p) => sum.addScaledVector(p, -1 / palms.length), from.clone());
  return { hands, R: hands.R?.wrist ?? null, L: hands.L?.wrist ?? null, at: at.toArray(), turn, scale: k, side: g.chest ? 'chest' : g.L ? 'both' : side };
}
// Something made of its own shapes, by the box around it: a hand closes around it if it
// is slim, and takes it by the side if it is flat. null: neither.
export function fit({ min, max }, side) {
  const x = max.x - min.x, y = max.y - min.y, z = max.z - min.z, half = Math.max(x, z) / 2;
  if (!(y > 0.06 && y < 0.3 && half < 0.06)) return null;
  return put(x < 0.03 && z > 0.05 ? sheet(y * 0.35, half, x / 2) : clasp(y / 2, half), side === 'R' ? 1 : -1, V((min.x + max.x) / 2, min.y, (min.z + max.z) / 2), new THREE.Quaternion(), 1);
}
// "controller", {"kind": "cup"}, {"right": "cup", "left": "phone"} or a list of two.
export function grips(holds) {
  if (!holds) return [];
  const all = Array.isArray(holds) ? holds.slice(0, 2).map((h, i) => [h, i ? 'L' : 'R']) : typeof holds === 'object' && !holds.kind && !holds.shape && !holds.parts ? [[holds.right, 'R'], [holds.left, 'L'], [holds.both, 'R']] : [[holds, 'R']];
  const each = all.filter(([h]) => h).map(([h, side]) => [typeof h === 'string' ? { kind: known(h), ...extras(h) } : h.kind ? { ...h, kind: known(h.kind) } : h, side]).filter(([thing]) => thing.kind !== null);
  return each.map(([thing, side]) => {
    if (thing.kind === 'book') thing.open = true;
    const own = GRIPS[thing.kind] ?? GRIPS.other, g = typeof own === 'function' ? own(thing) : own;
    // With two things, there is one hand for each.
    return { thing, ...hold(each.length > 1 ? { ...g, L: undefined } : g, side, thing.scale > 0 ? clamp(thing.scale, 0.2, 4) : g.size ?? 1) };
  });
}
