// A jointed figure built from basic shapes. A pose says where the hips, chest,
// head, hands and feet go; elbows and knees are worked out so limbs never
// stretch or snap. The figure faces +x and its right side is +z.
import * as THREE from 'three';
import { Limb, Puffs, material, ball, coat, glance, pulse, rad, lerp, GEO } from './shapes.js';
import { hand, grips, fit, PALM } from './hands.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

const stand = {
  hips: [0, 0.85, 0], chest: [0, 1.2, 0], head: [0.03, 1.57, 0],
  footR: [0.02, 0.05, 0.1], footL: [0.02, 0.05, -0.1], handR: [0.06, 0.8, 0.27], handL: [0.06, 0.8, -0.27],
  kneeR: [1, 0, 0.1], kneeL: [1, 0, -0.1], elbowR: [-1, 0, 0.4], elbowL: [-1, 0, -0.4],
};
const sit = {
  hips: [0, 0.14, 0], chest: [-0.05, 0.5, 0], head: [0, 0.87, 0],
  kneeR: [0, 1, 0.05], kneeL: [0.1, 1, -0.1], elbowR: [-0.6, -0.5, 0.5], elbowL: [-0.4, -1, -0.5],
};
export const POSES = {
  'stand': stand,
  'walk': { ...stand, moving: 1 },
  'run': { ...stand, chest: [0.09, 1.19, 0], head: [0.17, 1.54, 0], moving: 2 },
  'wave': { ...stand, handR: [0.12, 1.72, 0.34], elbowR: [-0.2, -0.6, 1] },
  'arms-up': { ...stand, head: [0, 1.57, 0], handR: [0.06, 1.8, 0.36], handL: [0.06, 1.8, -0.36], elbowR: [-0.3, -0.2, 1], elbowL: [-0.3, -0.2, -1] },
  'look-up': { ...stand, chest: [-0.03, 1.2, 0], head: [-0.05, 1.56, 0] },
  'hold-hands': { ...stand, handR: [0.05, 0.84, 0.36] },
  'hug': { ...stand, chest: [0.04, 1.2, 0], head: [0.1, 1.55, 0.05], handR: [0.33, 1.2, 0.1], handL: [0.33, 1.12, -0.08], elbowR: [0, -0.6, 1], elbowL: [0, -0.6, -1] },
  'slump': { ...stand, chest: [0.07, 1.18, 0], head: [0.2, 1.47, 0], handR: [0.17, 0.77, 0.2], handL: [0.17, 0.77, -0.2] },
  'sit-back': { ...sit, chest: [-0.12, 0.5, 0], head: [-0.05, 0.87, 0], footR: [0.76, 0.05, 0.1], footL: [0.44, 0.05, -0.14], handR: [0.3, 0.4, 0.3], handL: [0.25, 0.5, -0.12] },
  'sit-cross': { ...sit, footR: [0.2, 0.06, -0.12], footL: [0.26, 0.06, 0.12], kneeR: [0.5, 0.25, 1], kneeL: [0.5, 0.25, -1], handR: [0.3, 0.26, 0.2], handL: [0.3, 0.26, -0.2] },
  'sit-hug-knees': { ...sit, chest: [0.04, 0.5, 0], head: [0.13, 0.83, 0], footR: [0.4, 0.05, 0.09], footL: [0.4, 0.05, -0.09], handR: [0.42, 0.33, 0.02], handL: [0.42, 0.29, -0.02], elbowR: [0, 0, 1], elbowL: [0, 0, -1] },
  'sit-chair': { ...sit, hips: [0, 0.52, 0], chest: [-0.03, 0.88, 0], head: [0.02, 1.25, 0], footR: [0.42, 0.05, 0.1], footL: [0.42, 0.05, -0.1], kneeR: [0.6, 1, 0], kneeL: [0.6, 1, 0], handR: [0.33, 0.63, 0.13], handL: [0.33, 0.63, -0.13] },
  'sit-slump': { ...sit, hips: [0, 0.52, 0], chest: [0.12, 0.83, 0], head: [0.29, 1.09, 0], footR: [0.42, 0.05, 0.12], footL: [0.42, 0.05, -0.12], kneeR: [0.6, 1, 0], kneeL: [0.6, 1, 0], handR: [0.42, 0.58, 0.05], handL: [0.42, 0.58, -0.05] },
  'sit-forward': { ...sit, hips: [0, 0.52, 0], chest: [0.17, 0.84, 0], head: [0.3, 1.18, 0], footR: [0.4, 0.05, 0.15], footL: [0.44, 0.05, -0.14], kneeR: [0.6, 1, 0.25], kneeL: [0.6, 1, -0.25], handR: [0.42, 0.56, 0.12], handL: [0.42, 0.56, -0.12], elbowR: [0.1, -0.6, 0.6], elbowL: [0.1, -0.6, -0.6] },
  'type': { ...sit, hips: [0, 0.52, 0], chest: [0.03, 0.88, 0], head: [0.1, 1.24, 0], footR: [0.42, 0.05, 0.1], footL: [0.42, 0.05, -0.1], kneeR: [0.6, 1, 0], kneeL: [0.6, 1, 0], handR: [0.5, 0.78, 0.14], handL: [0.5, 0.78, -0.14] },
  'drive': { ...sit, hips: [0, 0.52, 0], chest: [-0.02, 0.88, 0], head: [0.02, 1.25, 0], footR: [0.6, 0.16, 0.1], footL: [0.56, 0.12, -0.1], kneeR: [0.4, 1, 0], kneeL: [0.4, 1, 0], handR: [0.44, 0.92, 0.15], handL: [0.44, 0.92, -0.15] },
  'ride': { ...sit, hips: [0, 0.52, 0], chest: [0.15, 0.86, 0], head: [0.25, 1.21, 0], footR: [0.22, -0.02, 0.12], footL: [0.14, -0.2, -0.12], kneeR: [1, 0.4, 0.1], kneeL: [1, 0.4, -0.1], handR: [0.48, 0.6, 0.23], handL: [0.48, 0.6, -0.23] },
  'kneel': { ...sit, hips: [0, 0.44, 0], chest: [0.04, 0.8, 0], head: [0.1, 1.16, 0], footR: [-0.32, 0.06, 0.1], footL: [0.36, 0.05, -0.1], kneeR: [1, -0.6, 0], kneeL: [1, 1, 0], handR: [0.4, 0.62, 0.14], handL: [0.4, 0.55, -0.12] },
  'lie-back': { hips: [0, 0.13, 0], chest: [-0.36, 0.15, 0], head: [-0.72, 0.2, 0], footR: [0.8, 0.07, 0.1], footL: [0.62, 0.05, -0.12], kneeR: [0, 1, 0.2], kneeL: [0, 1, -0.1], handR: [-0.72, 0.1, 0.16], handL: [-0.1, 0.26, -0.05], elbowR: [-0.2, 0.2, 1], elbowL: [0, 0.3, -1], lying: true },
  'lie-down': { hips: [0, 0.12, 0], chest: [-0.36, 0.13, 0], head: [-0.72, 0.17, 0], footR: [0.8, 0.07, 0.1], footL: [0.79, 0.07, -0.1], kneeR: [0, 1, 0.2], kneeL: [0, 1, -0.2], handR: [-0.06, 0.24, 0.07], handL: [0.02, 0.1, -0.25], elbowR: [0, 0.2, 1], elbowL: [0, 0.2, -1], lying: true },
  'lean': { ...stand, chest: [0.12, 1.18, 0], head: [0.22, 1.53, 0], handR: [0.4, 1.06, 0.14], handL: [0.4, 1.06, -0.14], elbowR: [-0.6, -0.4, 0.6], elbowL: [-0.6, -0.4, -0.6] },
  'reach': { ...stand, chest: [0.05, 1.2, 0], head: [0.12, 1.55, 0], handR: [0.46, 1, 0.12], handL: [0.44, 0.98, -0.14], elbowR: [-0.6, -0.6, 0.4], elbowL: [-0.6, -0.6, -0.4] },
  'point': { ...stand, handR: [0.52, 1.36, 0.2], elbowR: [0, -1, 0.3] },
  'cheer': { ...stand, head: [0.01, 1.57, 0], handR: [0.08, 1.84, 0.3], handL: [0.08, 1.72, -0.38], elbowR: [-0.2, -0.2, 1], elbowL: [-0.2, -0.2, -1], groove: 1 },
  'dance': { ...stand, hips: [0, 0.83, 0.04], chest: [0.02, 1.18, 0], head: [0.04, 1.55, -0.02], footR: [0.16, 0.05, 0.16], footL: [-0.12, 0.05, -0.12], handR: [0.22, 1.52, 0.4], handL: [0.2, 1.02, -0.42], elbowR: [-0.2, -0.8, 0.8], elbowL: [-0.4, -0.8, -0.6], groove: 1 },
  'kick': { ...stand, chest: [-0.07, 1.19, 0], head: [-0.02, 1.56, 0], footR: [0.5, 0.26, 0.1], footL: [-0.06, 0.05, -0.08], handR: [-0.24, 1, 0.36], handL: [0.3, 1.1, -0.4] },
};
const ARM = [0.29, 0.28], LEG = [0.41, 0.41];

// Two-bone reach: returns the middle joint and the end point it can really get to.
export function reach(from, target, [a, b], pole) {
  const dir = target.clone().sub(from);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(a - b) + 0.05, a + b - 0.002);
  dir.normalize();
  const along = (a * a - b * b + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(a * a - along * along, 0));
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return [from.clone().addScaledVector(dir, along).addScaledVector(bend, out), from.clone().addScaledVector(dir, d)];
}

// Hair is overlapping spheres: [size, [x, y, z]].
const cap = [[0.285, 0.27, 0.295], [-0.032, 0.046, 0]];
const both = (d, x, y, z) => [[d, [x, y, z]], [d, [x, y, -z]]];
const HAIR = {
  bald: [],
  buzz: [[[0.283, 0.275, 0.283], [-0.018, 0.034, 0]]],
  short: [cap, [[0.2, 0.15, 0.24], [0.022, 0.108, 0]], [[0.12, 0.08, 0.16], [0.082, 0.112, 0.01]], [[0.09, 0.06, 0.1], [0.1, 0.108, -0.03]]],
  curly: [cap, ...[[0.12, [0.082, 0.112, -0.05]], [0.125, [0.09, 0.118, 0.004]], [0.12, [0.08, 0.112, 0.056]], [0.14, [0.025, 0.142, 0.045]], [0.14, [0.03, 0.146, -0.035]], [0.15, [-0.04, 0.15, 0.03]], [0.15, [-0.05, 0.145, -0.045]], ...both(0.11, 0.035, 0.092, 0.1), ...both(0.14, -0.1, 0.11, 0.05), ...both(0.13, -0.04, 0.09, 0.105), ...both(0.12, -0.12, 0.03, 0.06), [0.13, [-0.14, 0.04, 0]]]],
  wavy: [cap, [[0.22, 0.16, 0.27], [0.012, 0.11, 0]], ...both([0.13, 0.16, 0.08], 0.03, 0.05, 0.128), ...both([0.14, 0.2, 0.1], -0.05, -0.02, 0.12), [[0.14, 0.22, 0.24], [-0.125, -0.03, 0]], [[0.12, 0.08, 0.13], [0.088, 0.115, 0.035]], [[0.12, 0.08, 0.12], [0.088, 0.112, -0.045]]],
  long: [cap, [[0.21, 0.15, 0.26], [0.015, 0.108, 0]], ...both([0.12, 0.3, 0.085], -0.02, -0.06, 0.132), ...both([0.13, 0.34, 0.12], -0.09, -0.13, 0.085), [[0.13, 0.42, 0.2], [-0.135, -0.14, 0]], ...both([0.1, 0.09, 0.1], 0.078, 0.105, 0.045)],
  bun: [cap, [[0.2, 0.14, 0.24], [0.022, 0.106, 0]], [0.14, [-0.13, 0.14, 0]], [0.09, [-0.17, 0.175, 0]]],
  ponytail: [cap, [[0.2, 0.14, 0.24], [0.022, 0.106, 0]], [0.1, [-0.16, 0.09, 0]], [[0.1, 0.16, 0.1], [-0.2, 0.02, 0]], [[0.08, 0.17, 0.08], [-0.21, -0.09, 0]], [[0.05, 0.12, 0.05], [-0.2, -0.19, 0]]],
};

// For someone nobody described: one of several natural looks instead of the same
// face each time. The name decides, so a person keeps their look when the world
// changes. Most people call themselves "me", so for them the place counts too.
const ANYONE = [['#e0b08c', 'wavy', '#6b4326'], ['#c68e62', 'short', '#17110f'], ['#653a22', 'curly', '#17110f'], ['#f1d3bd', 'short', '#a4532a'], ['#b07a4e', 'wavy', '#3a2418'], ['#e8c09c', 'short', '#17110f'], ['#84502f', 'short', '#17110f'], ['#d9a583', 'curly', '#3a2418']];
function anyLook(part, ctx) {
  const words = (part.isUser ? Object.keys(ctx.named)[0] ?? '' : '') + (part.name ?? '');
  const [skin, hair, hairColor] = ANYONE[[...words].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7) % ANYONE.length];
  return { skin, hair, hairColor };
}

const WEAR = [['sweater', '#1f7f7a'], ['tee', '#b5473c'], ['hoodie', '#3f6f9c'], ['shirt', '#c9a24a'], ['sweater', '#7d5a96'], ['hoodie', '#5a7f4f'], ['tee', '#e2dccb'], ['shirt', '#5f7fa8'], ['sweater', '#c0683f']];
const anyTop = (part) => { const [style, color] = part.isUser ? WEAR[0] : WEAR[[...String(part.name ?? '')].reduce((a, c) => (a * 17 + c.charCodeAt(0)) % 9973, 3) % WEAR.length]; return { style, color, trim: '#efe2c8' }; };

export function person(part, ctx) {
  const g = new THREE.Group();
  const base = POSES[part.pose ?? 'stand'];
  if (!base) throw new Error(`Unknown pose "${part.pose}"`);
  const P = { ...base, ...part.adjust };
  // Something held decides where the hands go: both on a controller, one around a cup.
  const holding = grips(part.holds), hold = {}, grip = {};
  const from = (v) => (P.lying ? [P.chest[0] - v[1], P.chest[1] + v[0], P.chest[2] + v[2]] : P.chest.map((c, i) => c + v[i]));
  for (const h of holding) for (const s of ['R', 'L']) if (h[s]) { hold[s] = true; grip[s] = { ...h.hands[s], by: h.side }; if (!part.adjust?.['hand' + s]) P['hand' + s] = from(h[s]); }
  // Older worlds have something of their own shapes in a hand. It stays where it is, and the hand closes around it.
  const older = [['R', 'rightHolds', -0.012], ['L', 'leftHolds', 0.012]].filter(([, key]) => part[key]).map(([s, key, z]) => {
    const { at = [0, 0, 0], ...thing } = part[key], h = ctx.build(thing, ctx), off = V(...at).add(V(0.045, 0.02, z)), box = new THREE.Box3();
    h.traverse((o) => o.isMesh && !o.isInstancedMesh && box.expandByObject(o));
    const own = !P.lying && fit(box, s);
    if (!own) return [h, s, off];
    hold[s] = true; grip[s] = own;
    P['hand' + s] = off.add(V(PALM, 0, 0)).add(V(...P['hand' + s])).add(V(...own.wrist)).toArray();
    return [h, s, own.palm.clone().negate()];
  });
  const p = Object.fromEntries(Object.entries(P).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, V(...v)]));
  const me = part.isUser ? { ...ctx.me } : {};
  const w = { ...anyTop(part), ...part.top, ...(me.top && { color: me.top }) };
  const face = { ...anyLook(part, ctx), mood: 'smile', ...part.looks, ...me };
  const bottoms = { style: 'pants', color: '#37415e', ...part.bottom };
  const shoes = { style: 'shoes', color: '#5b4032', ...part.shoes };

  // Skin gives off a little of its own colour, so warm light doesn't darken the chosen tone.
  const skin = material(face.skin);
  skin.emissive.set(face.skin);
  skin.emissiveIntensity = 0.4;
  // Faces glow a little so they can be read in the dark, and hardly at all by day.
  const pale = THREE.MathUtils.clamp(1.36 - skin.color.getHSL({}).l * 1.15, 0.35, 1); // light skin needs less, or it turns white
  ctx.day?.watchers.push((u) => { skin.emissiveIntensity = u.skin.value * pale; });
  const hair = material(face.hairColor), dark = material('#1a1210', 'wet'), lips = material('#4a2019');
  const puffy = w.style === 'jacket';
  const top = material(w.color, puffy ? 'puffy' : 'soft'), seam = material(new THREE.Color(w.color).multiplyScalar(0.55)), trim = material(w.trim);
  const bottom = material(bottoms.color), shoe = material(shoes.style === 'barefoot' ? face.skin : shoes.color);
  let skirtCloth = null;
  const short = w.style === 'tee' || w.style === 'dress', seated = P.hips[1] < 0.6, gown = w.style === 'dress' && seated, open = short || w.style === 'shirt' || w.style === 'kurta';
  if (part.isUser) ctx.mine.push({ skin: (c) => { skin.color.set(c); skin.emissive.set(c); }, top: (c) => { top.color.set(c); skirtCloth?.color.set(c); seam.color.set(c).multiplyScalar(0.55); }, hairColor: (c) => hair.color.set(c) });

  // ----- body: its own frame, running from the hips (0) up to the neck -----
  const torso = new THREE.Group();
  g.add(torso);
  const L = 0.53;
  if (puffy) {
    torso.add(new Limb(0.12, 0.135, seam).span(V(0, 0.03, 0), V(0, L - 0.12, 0)));
    const rows = [[-0.005, 0.146, 0.165], [0.085, 0.153, 0.176], [0.175, 0.158, 0.186], [0.265, 0.16, 0.195], [0.355, 0.155, 0.2], [0.44, 0.13, 0.182]];
    for (const [y, x, z] of rows) torso.add(ball([x * 2, 0.172, z * 2], top, [0.004, y, 0]));
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.02, 10, 36), seam);
    hem.rotation.x = Math.PI / 2; hem.scale.set(1, 1.14, 1); hem.position.y = -0.055;
    torso.add(hem);
    // Zip, pockets and a tall collar with a fleece lining.
    const zip = material('#e6dfd0', 'metal');
    const front = rows.map(([y, x]) => V(0.004 + x - 0.002, y, 0));
    for (let i = 0; i < front.length - 1; i++) {
      torso.add(new Limb(0.013, 0.013, seam).span(front[i], front[i + 1]));
      torso.add(new Limb(0.0045, 0.0045, zip).span(front[i].clone().add(V(0.0115, 0, 0)), front[i + 1].clone().add(V(0.0115, 0, 0))));
    }
    for (const s of [-1, 1]) torso.add(new Limb(0.006, 0.006, seam).span(V(0.142, 0.03, 0.075 * s), V(0.118, 0.13, 0.115 * s)));
    for (const [y, r, t] of [[0.5, 0.088, 0.036], [0.545, 0.084, 0.032]]) {
      const c = new THREE.Mesh(new THREE.TorusGeometry(r, t, 14, 36), top);
      c.rotation.x = Math.PI / 2; c.position.y = y; torso.add(c);
    }
    const lining = new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.024, 12, 32), trim);
    lining.rotation.x = Math.PI / 2; lining.position.y = 0.562; torso.add(lining);
  } else {
    // One smooth turned shape from hem to neck, a little wider than it is deep.
    const outline = [[0.1, -0.012], [0.119, 0], [0.122, 0.03], [0.119, 0.058], [0.116, 0.066], [0.119, 0.14], [0.125, 0.24], [0.131, 0.33], [0.13, 0.385], [0.119, 0.43], [0.099, 0.468], [0.078, 0.495], [0.062, 0.515]];
    const shape = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(outline.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(40), 40), top);
    shape.scale.z = 1.24;
    torso.add(shape, ball([0.236, 0.2, 0.29], bottom, [0, -0.015, 0]));
    const c = new THREE.Mesh(new THREE.TorusGeometry(open ? 0.066 : 0.074, open ? 0.014 : 0.026, 12, 32), short ? trim : top);
    c.rotation.x = Math.PI / 2; c.position.y = L - 0.012; torso.add(c);
    if (w.style === 'shirt' || w.style === 'kurta') for (let i = 0; i < 4; i++) torso.add(ball(0.013, trim, [0.128 - i * 0.002, 0.4 - i * 0.075, 0]));
    if (w.style === 'sweater') for (const y of [0.24, 0.3]) { const b = new THREE.Mesh(new THREE.TorusGeometry(y > 0.27 ? 0.129 : 0.125, 0.006, 8, 48), trim); b.rotation.x = Math.PI / 2; b.scale.y = 1.24; b.position.y = y; torso.add(b); }
  }
  if (puffy || w.style === 'hoodie') {
    // The hood rests on the shoulders behind the neck; on a winter jacket its edge is fur.
    const hood = new THREE.Group();
    hood.position.set(-0.075, 0.5, 0);
    hood.rotation.z = rad(38);
    hood.add(ball([0.2, 0.16, 0.29], top, [-0.02, -0.03, 0]));
    const edge = Array.from({ length: 19 }, (_, i) => { const a = lerp(-2.25, 2.25, i / 18); return [-Math.cos(a) * 0.115 + 0.015, 0.045, Math.sin(a) * 0.15]; });
    if (puffy) hood.add(coat({ balls: edge.map((e) => [...e, 0.026]), color: w.trim, length: 0.05, flat: 0.35, thick: 0.3, seed: 61, lean: (q) => V(q.x, 0.05, q.z).normalize() }));
    else { const rim = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.03, 14, 36), top); rim.rotation.x = Math.PI / 2; rim.scale.set(1, 1.35, 1); rim.position.set(0.012, 0.012, 0); hood.add(rim); }
    torso.add(hood);
  }
  if ((w.style === 'dress' || w.style === 'kurta') && P.hips[1] > 0.6) {
    const long = w.style === 'dress' ? 0.48 : 0.42;
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.122, w.style === 'dress' ? 0.26 : 0.205, long, 40, 6, true), material(w.color, 'cloth'));
    // Rounded over the hips, so it hangs clear of the legs.
    const sp = skirt.geometry.attributes.position;
    for (let i = 0; i < sp.count; i++) { const down = 0.5 - sp.getY(i) / long, k = 1 + 0.3 * Math.sin(Math.min(down * 2.4, 1) * Math.PI * 0.5) * (1 - down * 0.8); sp.setX(i, sp.getX(i) * k); sp.setZ(i, sp.getZ(i) * k * 1.2); }
    skirt.geometry.computeVertexNormals(); skirtCloth = skirt.material;
    skirt.position.y = 0.05 - long / 2; torso.add(skirt);
  }

  // ----- limbs -----
  const neck = new Limb(0.045, 0.045, skin);
  const sleeve = (n, a, b, mat) => (puffy ? new Puffs(n, a, b, mat) : new Limb(a, b, mat));
  const limbs = {
    upR: puffy ? sleeve(4, 0.082, 0.074, top) : new Limb(0.056, 0.05, top), upL: puffy ? sleeve(4, 0.082, 0.074, top) : new Limb(0.056, 0.05, top),
    loR: puffy ? sleeve(4, 0.072, 0.058, top) : short ? new Limb(0.041, 0.035, skin) : new Limb(0.049, 0.04, top), loL: puffy ? sleeve(4, 0.072, 0.058, top) : short ? new Limb(0.041, 0.035, skin) : new Limb(0.049, 0.04, top),
    // A long dress falls over the legs of someone sitting down.
    ...Object.fromEntries(['R', 'L'].flatMap((s) => [
      ['th' + s, gown ? new Limb(0.108, 0.096, top) : new Limb(0.08, 0.064, seated && w.style === 'kurta' ? top : bottom)],
      ['sh' + s, gown ? new Limb(0.094, 0.082, top) : new Limb(0.061, 0.047, bottoms.style === 'shorts' || w.style === 'dress' ? skin : bottom)]])),
    ftR: new Limb(0.047, 0.041, shoe), ftL: new Limb(0.047, 0.041, shoe),
  };
  const cuffs = {};
  for (const s of ['R', 'L']) {
    if (puffy) { cuffs['in' + s] = new Limb(0.052, 0.046, seam); g.add(cuffs['in' + s]); }
    cuffs[s] = short ? new Limb(0.035, 0.034, skin) : new Limb(0.043, 0.041, puffy ? seam : w.style === 'sweater' || w.style === 'hoodie' ? trim : top);
    if (short) { const end = new Limb(0.062, 0.06, top); cuffs['sl' + s] = end; g.add(end); }
  }
  const hands = { R: hand(1, skin, grip.R), L: hand(-1, skin, grip.L) }, ahead = V(1, 0, 0);
  // Lying down, everything they hold turns with them.
  if (P.lying) for (const { turn } of Object.values(grip)) turn?.premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2));
  g.add(neck, hands.R, hands.L, cuffs.R, cuffs.L, ...Object.values(limbs));

  // ----- head -----
  const head = new THREE.Group(), turn = new THREE.Group();
  head.add(turn);
  turn.add(ball([0.275, 0.3, 0.27], skin));
  const onFace = (y, z, lift = 0) => V(0.1375 * Math.sqrt(1 - (y / 0.15) ** 2 - (z / 0.135) ** 2) + lift, y, z);
  turn.add(ball([0.046, 0.046, 0.042], skin, [0.143, -0.014, 0]));
  const blush = material(new THREE.Color(face.skin).lerp(new THREE.Color('#d2544a'), 0.38));
  blush.transparent = true; blush.opacity = 0.42;
  const white = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const eyes = [], asleep = face.mood === 'asleep';
  for (const s of [-1, 1]) {
    turn.add(ball([0.05, 0.075, 0.03], skin, [-0.005, -0.005, 0.136 * s]));
    const cheek = ball([0.012, 0.034, 0.046], blush, onFace(-0.036, 0.078 * s, -0.003).toArray());
    cheek.rotation.y = -0.62 * s; cheek.userData.shadow = false; turn.add(cheek);
    if (asleep) {
      const c = [-2, -1, 0, 1, 2].map((i) => onFace(0.01 + i * i * 0.002, 0.05 * s + i * 0.009, 0.002));
      for (let i = 0; i < 4; i++) turn.add(new Limb(0.0038, 0.0038, dark).span(c[i], c[i + 1]));
    } else {
      const eye = new THREE.Group();
      eye.position.copy(onFace(0.02, 0.05 * s, -0.003));
      eye.add(ball([0.022, 0.038, 0.031], dark), ball(0.0085, white, [0.0095, 0.009, 0.006]), ball(0.0045, white, [0.0105, -0.006, -0.005]));
      eyes.push(eye); turn.add(eye);
    }
    const sad = face.mood === 'sad' ? 0.013 : 0;
    turn.add(new Limb(0.0068, 0.0052, hair).span(onFace(0.068 + sad, 0.03 * s, 0.002), onFace(0.064 - sad * 0.5, 0.069 * s, 0.002)));
  }
  const bend = { smile: 0.0042, laugh: 0.005, sad: -0.0034, neutral: 0.0004, asleep: 0.0016 }[face.mood] ?? 0.0042;
  if (face.mood === 'laugh') {
    const open = ball([0.02, 0.044, 0.062], lips, onFace(-0.066, 0, -0.004).toArray()); turn.add(open);
    turn.add(ball([0.014, 0.012, 0.05], white, onFace(-0.052, 0, 0.0015).toArray()));
  } else {
    const c = [-2, -1, 0, 1, 2].map((i) => onFace((bend < 0 ? -0.056 : -0.07) + i * i * bend, i * 0.0155, face.beard === 'full' ? 0.017 : 0.001));
    for (let i = 0; i < 4; i++) turn.add(new Limb(0.0045, 0.0045, lips).span(c[i], c[i + 1]));
  }
  // Under a hat only the hair below its edge shows.
  const covered = face.hat && face.hat !== 'none';
  const locks = (HAIR[face.hair] ?? HAIR.short).filter(([, at]) => !covered || at[1] < 0.04);
  if (covered && face.hair !== 'bald') locks.push([[0.284, 0.25, 0.285], [-0.026, 0.03, 0]]);
  if (face.hat !== 'hijab') for (const [size, at] of locks) turn.add(ball(size, hair, at));
  if (face.beard && face.beard !== 'none') {
    const full = face.beard === 'full';
    turn.add(full ? ball([0.279, 0.2, 0.276], hair, [0.004, -0.071, 0]) : ball([0.1, 0.1, 0.12], hair, [0.077, -0.102, 0]));
    lips.color.set('#8a4038');
    for (const s of [-1, 1]) turn.add(new Limb(0.0085, 0.006, hair).span(onFace(-0.045, 0.006 * s, 0.006), onFace(-0.053, 0.04 * s, 0.006)));
  }
  if (face.glasses) {
    const wire = material('#26221f', 'metal');
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.0036, 8, 32), wire);
      r.position.copy(onFace(0.02, 0.051 * s, 0.017)); r.rotation.y = Math.PI / 2 - 0.3 * s; turn.add(r);
      turn.add(new Limb(0.003, 0.003, wire).span(V(0.118, 0.03, 0.086 * s), V(0.0, 0.03, 0.14 * s)));
    }
    turn.add(new Limb(0.0034, 0.0034, wire).span(onFace(0.024, 0.017, 0.02), onFace(0.024, -0.017, 0.02)));
  }
  const hat = material(face.hatColor ?? '#c4473a');
  if (face.hat === 'beanie') {
    const dome = new THREE.Mesh(GEO.half, hat); dome.scale.set(0.312, 0.29, 0.318); dome.position.set(-0.016, 0.07, 0); dome.rotation.z = rad(9); turn.add(dome);
    const roll = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.026, 14, 44), hat); roll.rotation.set(Math.PI / 2, rad(-9), 0); roll.position.set(-0.014, 0.084, 0); roll.scale.set(1, 1.03, 1.3); turn.add(roll);
    turn.add(coat({ balls: [[-0.04, 0.232, 0, 0.034]], color: w.trim, length: 0.034, flat: 0.1, thick: 0.3, seed: 71 }));
  } else if (face.hat === 'cap') {
    const dome = new THREE.Mesh(GEO.half, hat); dome.scale.set(0.302, 0.26, 0.304); dome.position.set(-0.014, 0.05, 0); turn.add(dome);
    const peak = new THREE.Mesh(GEO.cylinder, hat); peak.scale.set(0.2, 0.012, 0.21); peak.position.set(0.12, 0.062, 0); peak.rotation.z = rad(-8); turn.add(peak);
  } else if (face.hat === 'turban') {
    for (const [y, r, t] of [[0.07, 0.12, 0.05], [0.115, 0.105, 0.05], [0.155, 0.075, 0.048]]) { const b = new THREE.Mesh(new THREE.TorusGeometry(r, t, 14, 40), hat); b.rotation.set(Math.PI / 2, rad(-8), 0); b.position.set(-0.015, y, 0); turn.add(b); }
    turn.add(ball([0.2, 0.12, 0.2], hat, [-0.02, 0.15, 0]));
  } else if (face.hat === 'hijab') {
    turn.add(ball([0.31, 0.335, 0.312], hat, [-0.034, 0.012, 0]), ball([0.26, 0.2, 0.3], hat, [-0.02, -0.15, 0]));
  }
  g.add(head);

  // ----- things held -----
  const held = [...older];
  for (const [h] of older) g.add(h);
  for (const { thing, side, at, turn: how, scale } of holding) {
    const h = ctx.build({ ...thing, name: undefined, at: undefined, turn: how, scale }, ctx);
    if (P.lying) { const w = new THREE.Group(); w.rotation.z = Math.PI / 2; w.add(h); const g2 = new THREE.Group(); g2.add(w); g.add(g2); held.push([g2, side, V(-at[1], at[0], at[2])]); } else { g.add(h); held.push([h, side, V(...at)]); }
  }

  const gaze = { first: [0, 0], then: [0, 0], hold: [6, 5], ease: 1.6, offset: 0, ...part.look };
  const mid = P.lying ? V(0, 1, 0) : V(1, 0, 0), size = part.height ?? 1;
  g.scale.setScalar(size);
  const tmp = V(0, 0, 0), q = new THREE.Quaternion();
  const start = part.at ? V(...part.at) : V(0, 0, 0);

  ctx.moves.push((t) => {
    const breath = Math.sin((t / ctx.breath) * Math.PI * 2);
    // Walking: swing the feet and hands, and optionally travel to another spot.
    let going = P.moving ? 1 : 0;
    if (part.walkTo && going) {
      const k = THREE.MathUtils.clamp((t - (part.walkTo.wait ?? 0)) / (part.walkTo.seconds ?? 10), 0, 1);
      g.position.lerpVectors(start, V(...part.walkTo.to), k);
      going = THREE.MathUtils.smoothstep(k, 0, 0.03) * (1 - THREE.MathUtils.smoothstep(k, 0.96, 1));
    }
    const beat = t * (P.moving === 2 ? 10 : 5.6), stride = (P.moving === 2 ? 0.36 : 0.24) * going;
    const hips = p.hips.clone(), chest = p.chest.clone().add(V(0, breath * 0.004, 0)), headAt = p.head.clone().add(V(0, breath * 0.006, 0));
    const bounce = Math.abs(Math.sin(beat)) * 0.022 * going - 0.02 * going - (P.groove ? 0.03 - Math.abs(Math.sin(t * 4.4)) * 0.03 : 0);
    for (const v of [hips, chest, headAt]) v.y += bounce;

    const dir = chest.clone().sub(hips).normalize();
    torso.position.copy(hips);
    torso.quaternion.setFromUnitVectors(UP, dir);
    if (P.lying) torso.quaternion.multiply(q.setFromAxisAngle(UP, Math.PI));
    torso.scale.set(1 + breath * 0.02, 1, 1 + breath * 0.012);
    const neckAt = hips.clone().addScaledVector(dir, L - 0.02);
    neck.span(neckAt, headAt);
    head.position.copy(headAt);
    if (P.lying) head.rotation.z = Math.PI / 2;
    const k = glance(t, gaze.hold, gaze.ease, gaze.offset);
    turn.rotation.set(0, rad(lerp(gaze.first[0], gaze.then[0], k)), rad(lerp(gaze.first[1], gaze.then[1], k)), 'YZX');
    for (const e of eyes) e.scale.y = 1 - 0.92 * pulse(t, 4.7, 0.17, 1.3);

    for (const [s, sign] of [['R', 1], ['L', -1]]) {
      let target = p['hand' + s].clone();
      const swing = Math.sin(beat + (sign > 0 ? Math.PI : 0)) * stride;
      // Two hands on one thing move together. One on the neck of a guitar moves with the body.
      const closed = grip[s]?.turn, by = closed && grip[s].by;
      if (by === 'chest') target.add(chest).sub(p.chest); else if (P.groove) { target.y += Math.sin(t * 4.4 + (by === 'both' ? 0 : sign)) * 0.04; target.z += Math.sin(t * 2.2) * 0.03; }
      if (going && !hold[s]) { target.x += swing * 0.95; target.y += Math.abs(swing) * 0.3 + (P.moving === 2 ? 0.22 : 0); target.x += P.moving === 2 ? 0.12 : 0; }
      if (part.pose === 'wave' && sign > 0) target.z += Math.sin(t * 7) * 0.09;
      target.y += breath * 0.004;
      // A loose hand is on the strings, and strums.
      if (grip[s] && !closed) target.y += (0.015 + Math.sin((t / 0.6) * Math.PI * 2) * 0.03) * glance(t, [2, 9], 1.2);
      // A hand can rest on something else in the scene and stroke it.
      const on = part[sign > 0 ? 'rightHandOn' : 'leftHandOn'];
      let pat = 0;
      if (on && ctx.named[on.thing]) {
        const stroke = on.stroke ?? [0, 0, 0];
        pat = Math.sin((t / (on.every ?? 2.8)) * Math.PI * 2) * glance(t, on.rest ?? [2, 9], 1.2);
        tmp.set(on.at[0] + stroke[0] * pat, on.at[1] + stroke[1] * pat, on.at[2] + stroke[2] * pat);
        ctx.named[on.thing].updateWorldMatrix(true, false);
        g.updateWorldMatrix(true, false);
        target = g.worldToLocal(ctx.named[on.thing].localToWorld(tmp));
      }
      const shoulder = torso.localToWorldish(V(0, L - 0.115, (puffy ? 0.178 : 0.152) * sign));
      const [e, h] = reach(shoulder, target, ARM, p['elbow' + s]);
      const arm = h.clone().sub(e).normalize();
      const wrist = h.clone().addScaledVector(arm, closed ? -0.035 : -0.012);
      limbs['up' + s].span(shoulder, e);
      limbs['lo' + s].span(e, puffy ? h.clone().addScaledVector(arm, -0.03) : wrist);
      if (puffy) cuffs['in' + s].span(shoulder, e);
      cuffs[s].span(h.clone().addScaledVector(arm, closed ? -0.052 : -0.035), closed ? h.clone().addScaledVector(arm, -0.017) : h);
      if (short) cuffs['sl' + s].span(shoulder, shoulder.clone().lerp(e, 0.55));
      // A hand that holds something is turned the way the thing needs it, others follow the arm.
      const own = hands[s];
      if (closed) own.quaternion.copy(closed); else own.quaternion.setFromUnitVectors(ahead, arm);
      own.position.copy(ahead).multiplyScalar(PALM).applyQuaternion(own.quaternion).add(h);
      if (on) own.quaternion.slerp(q.setFromUnitVectors(ahead, V(arm.x, arm.y - 0.35, arm.z).normalize()), 0.8);

      const foot = p['foot' + s].clone();
      if (going) { foot.x -= swing * 1.15; foot.y += Math.max(0, Math.cos(beat + (sign > 0 ? Math.PI : 0))) * 0.09 * going; }
      const hip = hips.clone().add(V(0.005, -0.02, 0.078 * sign));
      const [knee, ankle] = reach(hip, foot, LEG, p['knee' + s]);
      limbs['th' + s].span(hip, knee);
      limbs['sh' + s].span(knee, ankle);
      const shin = ankle.clone().sub(knee).normalize();
      const toe = mid.clone().addScaledVector(shin, -mid.dot(shin)).normalize();
      if (toe.lengthSq() < 0.1) toe.set(0, 1, 0);
      limbs['ft' + s].span(ankle.clone().addScaledVector(toe, -0.012), ankle.clone().addScaledVector(toe, 0.115).add(V(0, foot.y < 0.1 && shin.y < -0.7 ? -0.004 : 0, 0)));
    }
    for (const [h, s, off] of held) (s === 'both' ? h.position.lerpVectors(hands.R.position, hands.L.position, 0.5) : h.position.copy(s === 'chest' ? chest : hands[s].position)).add(off);
  });
  g.userData.look = face; // Settings shows it when nothing was picked
  return g;
}
// Turns a point in the torso's own frame into the figure's frame.
THREE.Group.prototype.localToWorldish = function (v) { return v.multiply(this.scale).applyQuaternion(this.quaternion).add(this.position); };
