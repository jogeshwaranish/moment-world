// A dog built from overlapping spheres under a coat of tiny cones.
// It faces +x with its paws on y = 0. Breeds differ by coat, ears and tail.
import * as THREE from 'three';
import { coat, ball, material, Limb, random, glance, pulse, rad, lerp } from './shapes.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const step = THREE.MathUtils.smoothstep;

// Spine runs from rump to neck: [x, y, radius back-to-belly, radius side].
const POSES = {
  lie: {
    spine: [[-0.33, 0.165, 0.135, 0.13], [-0.24, 0.19, 0.16, 0.155], [-0.11, 0.205, 0.158, 0.15], [0.03, 0.22, 0.168, 0.158], [0.16, 0.24, 0.172, 0.16], [0.26, 0.29, 0.155, 0.145], [0.33, 0.37, 0.132, 0.124], [0.375, 0.45, 0.115, 0.11]],
    head: [0.435, 0.555], thigh: [[-0.23, 0.13, 0.145, 0.15, 0.13, 0.085]],
    hind: [[-0.27, 0.05, 0.2], [-0.12, 0.045, 0.215], [-0.01, 0.036, 0.215]],
    front: [[0.2, 0.13, 0.125], [0.25, 0.055, 0.13], [0.5, 0.042, 0.115]],
    tail: [[-0.42, 0.2, 0], [-0.5, 0.27, 0.01], [-0.51, 0.37, 0.03], [-0.44, 0.445, 0.05], [-0.33, 0.455, 0.07], [-0.24, 0.4, 0.085]],
  },
  sleep: {
    spine: [[-0.33, 0.15, 0.13, 0.13], [-0.22, 0.17, 0.15, 0.155], [-0.09, 0.18, 0.15, 0.15], [0.05, 0.185, 0.155, 0.155], [0.18, 0.185, 0.155, 0.15], [0.29, 0.175, 0.135, 0.13], [0.37, 0.16, 0.115, 0.115]],
    head: [0.5, 0.135], thigh: [[-0.23, 0.12, 0.145, 0.15, 0.12, 0.085]],
    hind: [[-0.27, 0.05, 0.2], [-0.12, 0.045, 0.215], [-0.01, 0.036, 0.215]],
    front: [[0.2, 0.1, 0.13], [0.3, 0.05, 0.14], [0.56, 0.042, 0.12]],
    tail: [[-0.42, 0.14, 0], [-0.5, 0.1, 0.06], [-0.5, 0.08, 0.16], [-0.42, 0.075, 0.24], [-0.31, 0.075, 0.28]],
  },
  sit: {
    spine: [[-0.2, 0.15, 0.15, 0.145], [-0.15, 0.24, 0.165, 0.155], [-0.08, 0.34, 0.16, 0.15], [0.0, 0.45, 0.16, 0.152], [0.07, 0.55, 0.148, 0.14], [0.12, 0.64, 0.128, 0.122], [0.155, 0.72, 0.113, 0.11]],
    head: [0.215, 0.825], thigh: [[-0.09, 0.14, 0.145, 0.16, 0.135, 0.085]],
    hind: [[-0.16, 0.05, 0.18], [-0.02, 0.045, 0.19], [0.09, 0.036, 0.19]],
    front: [[0.09, 0.42, 0.095], [0.13, 0.22, 0.09], [0.16, 0.042, 0.088]],
    tail: [[-0.31, 0.12, 0], [-0.42, 0.13, 0.02], [-0.5, 0.2, 0.05], [-0.5, 0.3, 0.07], [-0.43, 0.36, 0.09]],
  },
  stand: {
    spine: [[-0.36, 0.53, 0.13, 0.125], [-0.26, 0.545, 0.145, 0.14], [-0.12, 0.535, 0.145, 0.14], [0.03, 0.535, 0.158, 0.148], [0.17, 0.55, 0.165, 0.15], [0.28, 0.61, 0.146, 0.136], [0.345, 0.69, 0.125, 0.12], [0.39, 0.77, 0.112, 0.108]],
    head: [0.455, 0.87], thigh: [[-0.3, 0.44, 0.105, 0.125, 0.15, 0.075]],
    hind: [[-0.29, 0.36, 0.115], [-0.36, 0.2, 0.115], [-0.31, 0.042, 0.115]],
    front: [[0.2, 0.43, 0.1], [0.205, 0.22, 0.1], [0.215, 0.042, 0.1]],
    tail: [[-0.45, 0.58, 0], [-0.52, 0.66, 0.01], [-0.51, 0.76, 0.02], [-0.42, 0.82, 0.03], [-0.31, 0.81, 0.04], [-0.24, 0.75, 0.05]],
  },
};
POSES.walk = POSES.stand;

const BREEDS = {
  husky: { main: '#6d737d', dark: '#2f333b', white: '#f6f4f0', eyes: '#7fc9f2', pattern: 'mask', ears: 'up', fluff: 1 },
  shepherd: { main: '#b07a45', dark: '#2b2420', white: '#c99a63', eyes: '#5a3418', pattern: 'mask', ears: 'up', fluff: 0.8 },
  golden: { main: '#d6a05a', dark: '#c38a45', white: '#ecc88e', eyes: '#4a2c16', pattern: 'plain', ears: 'floppy', fluff: 1.05 },
  labrador: { main: '#d9b57c', dark: '#cda467', white: '#e8cfa2', eyes: '#4a2c16', pattern: 'plain', ears: 'floppy', fluff: 0.45 },
  indie: { main: '#c08a55', dark: '#a87342', white: '#f0e2cb', eyes: '#4a2c16', pattern: 'plain', ears: 'up', fluff: 0.4 },
  black: { main: '#2b2b2f', dark: '#1d1d21', white: '#38383d', eyes: '#5a3418', pattern: 'plain', ears: 'floppy', fluff: 0.6 },
};

export const through = (pts, n) => {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)));
  return Array.from({ length: n }, (_, i) => curve.getPoint(i / (n - 1)));
};

export function dog(part, ctx) {
  const look = { ...(BREEDS[part.breed ?? 'husky'] ?? BREEDS.husky), ...part.coat };
  const P = POSES[part.pose ?? 'lie'];
  if (!P) throw new Error(`Unknown dog pose "${part.pose}"`);
  const main = new THREE.Color(look.main), dark = new THREE.Color(look.dark), white = new THREE.Color(look.white);
  const mixed = new THREE.Color(), F = look.fluff;
  const rnd = random(5), offsets = Array.from({ length: 64 }, () => rnd() - 0.5);
  const ragged = (p) => offsets[Math.abs(Math.floor(p.x * 90) * 7 + Math.floor(p.y * 90) * 13 + Math.floor(p.z * 90) * 29) % 64];
  const g = new THREE.Group();

  // ----- body -----
  const dir = P.spine.map((s, i) => { const a = P.spine[Math.max(i - 1, 0)], b = P.spine[Math.min(i + 1, P.spine.length - 1)]; return V(b[0] - a[0], b[1] - a[1], 0).normalize(); });
  const spine = P.spine.map((s, i) => ({ c: V(s[0], s[1], 0), r: s[2], back: V(-dir[i].y, dir[i].x, 0), along: dir[i], k: i / (P.spine.length - 1) }));
  const nearest = (p) => spine.reduce((a, b) => (p.distanceToSquared(b.c) < p.distanceToSquared(a.c) ? b : a));
  const bodyColor = (p, n) => {
    const s = nearest(p);
    const up = n.dot(s.back) + ragged(p) * 0.4;
    mixed.copy(white).lerp(main, step(up, -0.38, -0.12)).lerp(dark, step(up, 0.28, 0.75));
    return mixed;
  };
  const bodyLean = (p) => { const s = nearest(p); return s.along.clone().multiplyScalar(-1).addScaledVector(s.back, -0.35); };
  const torso = new THREE.Group();
  const balls = P.spine.map(([x, y, a, b]) => [x, y, 0, a * 0.98, a, b]);
  for (const [x, y, z, rx, ry, rz] of P.thigh) for (const s of [-1, 1]) balls.push([x, y, z * s, rx, ry, rz]);
  torso.add(coat({
    balls, color: bodyColor, lean: bodyLean, seed: 3,
    thick: 0.3,
    length: (p) => (0.044 + 0.026 * step(nearest(p).k, 0.55, 0.9)) * F,
  }));
  g.add(torso);

  // ----- legs -----
  const legs = [];
  const pad = material('#2a2224');
  for (const [name, pts] of [['front', P.front], ['hind', P.hind]]) for (const s of [-1, 1]) {
    const leg = new THREE.Group(), top = V(pts[0][0], pts[0][1], pts[0][2] * s);
    leg.position.copy(top);
    const line = through(pts.map(([x, y, z]) => [x - top.x, y - top.y, z * s - top.z]), 11);
    const r0 = name === 'front' ? 0.062 : 0.058;
    const b = line.map((p, i) => [p.x, p.y, p.z, lerp(r0, 0.038, i / 10)]);
    const paw = line.at(-1), before = line.at(-3);
    const f = V(paw.x - before.x, 0, 0).x > 0.02 ? 0.03 : 0.022;
    b.push([paw.x + f, paw.y - 0.006, paw.z, 0.056, 0.034, 0.047]);
    leg.add(coat({
      balls: b, seed: 11 + s, length: (p) => (p.distanceTo(paw) < 0.1 ? 0.014 : 0.024) * Math.max(F, 0.6), lean: [0.25, -1, 0],
      color: (p, n) => mixed.copy(white).lerp(main, name === 'hind' ? step(n.z * s + ragged(p) * 0.4, 0.2, 0.7) * step(p.distanceTo(paw), 0.12, 0.2) : step(p.distanceTo(paw), 0.2, 0.3)),
    }));
    for (const z of [-0.016, 0.016]) leg.add(new Limb(0.0032, 0.0032, pad).span(V(paw.x + f + 0.03, paw.y + 0.018, paw.z + z), V(paw.x + f + 0.052, paw.y - 0.016, paw.z + z)));
    g.add(leg);
    legs.push({ leg, phase: (name === 'front' ? 0 : Math.PI) + (s > 0 ? 0 : Math.PI) });
  }

  // ----- tail -----
  const tail = new THREE.Group(), root = V(...P.tail[0]);
  tail.position.copy(root);
  const line = through(P.tail.map(([x, y, z]) => [x - root.x, y - root.y, z - root.z]), 15);
  tail.add(coat({
    balls: line.map((p, i) => [p.x, p.y, p.z, (0.034 + 0.034 * Math.sin(Math.min(i / 14, 1) * Math.PI * 0.86)) * (0.55 + 0.45 * F)]),
    seed: 23, length: 0.078 * F, thick: 0.3, flat: 0.6,
    lean: (p) => { let i = 0; line.forEach((q, k) => { if (p.distanceToSquared(q) < p.distanceToSquared(line[i])) i = k; }); return line[Math.min(i + 1, 14)].clone().sub(line[Math.max(i - 1, 0)]).normalize(); },
    color: (p, n) => { const k = p.distanceTo(line.at(-1)); return mixed.copy(white).lerp(main, step(k + ragged(p) * 0.05, 0.05, 0.1)).lerp(dark, 0.75 * step(n.x * -0.8 + n.y * 0.4 + ragged(p) * 0.5, 0.1, 0.7) * step(k, 0.1, 0.18)); },
  }));
  g.add(tail);

  // ----- head -----
  const pivot = new THREE.Group();
  pivot.position.set(P.head[0], P.head[1], 0);
  const head = new THREE.Group();
  pivot.add(head);
  const eyeAt = (s) => V(0.0885, 0.017, 0.048 * s);
  const headColor = (p, n) => {
    if (look.pattern !== 'mask') return mixed.copy(main).lerp(white, step(p.x, 0.1, 0.17) * 0.6 + step(-n.y, 0.3, 0.8) * 0.4);
    const side = Math.abs(p.z), j = ragged(p) * 0.012;
    // Dark cap that dips to a point between the eyes, pale face, pale spots above the eyes.
    const cap = side < 0.05 ? 0.008 + side * 0.95 : 0.0555 - (side - 0.05) * 1.75;
    let k = step(p.y + j - (p.x > -0.03 ? cap : -0.05), -0.006, 0.01);
    for (const s of [-1, 1]) if (Math.hypot(p.x - 0.082, p.y - 0.057, p.z - 0.036 * s) < 0.021) k = 0;
    if (p.x > 0.095 && p.y < 0.022 && side < 0.0135 && n.y > 0.35) k = 0.5;
    return mixed.copy(white).lerp(dark, k);
  };
  const nearEye = (p) => [-1, 1].some((s) => p.distanceTo(eyeAt(s)) < 0.0265) || p.distanceTo(V(0.205, -0.022, 0)) < 0.024;
  head.add(coat({
    balls: [
      [0, 0, 0, 0.112, 0.106, 0.114], [0.035, 0.028, 0, 0.078, 0.074, 0.09], [-0.05, -0.03, 0, 0.095, 0.1, 0.105],
      [0.02, -0.042, 0.062, 0.078, 0.07, 0.058], [0.02, -0.042, -0.062, 0.078, 0.07, 0.058],
      [0.085, -0.026, 0, 0.062, 0.05, 0.056], [0.13, -0.036, 0, 0.058, 0.041, 0.046], [0.17, -0.036, 0, 0.038, 0.033, 0.037],
      [0.11, -0.074, 0, 0.066, 0.02, 0.032],
    ],
    color: headColor, seed: 31, skip: nearEye, thick: 0.42, flat: 0.74,
    length: (p) => (p.x > 0.06 ? 0.0135 : 0.021 + 0.026 * step(Math.abs(p.z), 0.07, 0.12) * step(-p.x, -0.06, 0.03) + 0.022 * step(-p.x, 0.02, 0.1)) * Math.max(F, 0.6),
    lean: (p) => V(-1, p.y < -0.02 ? -0.55 : 0.12, p.z * 5),
  }));

  const black = material('#141216', 'wet'), rim = material('#17141a'), iris = material(look.eyes, 'wet'), glint = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  iris.emissive.set(look.eyes); iris.emissiveIntensity = 0.28;
  const lids = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.copy(eyeAt(s));
    eye.rotation.set(rad(-16) * s, rad(-27) * s, 0, 'YXZ');
    eye.add(ball([0.034, 0.043, 0.057], rim, [-0.0052, 0, 0]));
    const open = new THREE.Group();
    open.add(ball([0.024, 0.029, 0.033], iris, [0.0025, 0, 0]), ball([0.014, 0.0205, 0.0205], black, [0.0089, 0, 0]), ball(0.0066, glint, [0.0142, 0.006, 0.004]), ball(0.0032, glint, [0.0145, -0.0045, -0.004]));
    eye.add(open);
    lids.push(eye);
    head.add(eye);
  }
  head.add(ball([0.04, 0.033, 0.045], black, [0.206, -0.021, 0]), ball([0.012, 0.01, 0.026], glint.clone(), [0.2145, -0.0085, 0]));
  head.children.at(-1).material.color.set('#6b6872');
  for (const s of [-1, 1]) {
    head.add(ball([0.012, 0.01, 0.01], rim, [0.222, -0.023, 0.011 * s]));
    const lip = [V(0.21, -0.046, 0), V(0.198, -0.06, 0.016 * s), V(0.17, -0.0635, 0.036 * s), V(0.143, -0.06, 0.05 * s), V(0.125, -0.051, 0.06 * s)];
    for (let i = 0; i < 4; i++) head.add(new Limb(0.0029, 0.0027, rim).span(lip[i], lip[i + 1]));
  }
  head.add(new Limb(0.003, 0.003, rim).span(V(0.216, -0.034, 0), V(0.206, -0.046, 0)));
  const tongue = new THREE.Group();
  if (part.happy !== false && part.pose !== 'sleep') {
    const pink = material('#ea8390');
    tongue.add(ball([0.06, 0.012, 0.036], pink, [0.165, -0.074, 0]), ball([0.026, 0.044, 0.034], pink, [0.192, -0.09, 0]));
    head.add(tongue);
  }

  const inner = new THREE.Color('#e9c3b8').lerp(white, 0.35);
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    const up = look.ears === 'up';
    ear.position.set(-0.022, up ? 0.078 : 0.06, (up ? 0.066 : 0.098) * s);
    ear.rotation.set(rad(up ? 13 : 152) * s, rad(up ? -14 : 0) * s, rad(up ? 7 : -8));
    const rows = [0, 0.2, 0.4, 0.6, 0.8, 1];
    const shape = (w, h, x) => rows.map((k) => [x, k * h, 0, lerp(0.017, 0.006, k), 0.02, lerp(w, 0.007, k ** 1.15)]);
    ear.add(coat({ balls: shape(up ? 0.05 : 0.05, up ? 0.088 : 0.13, 0), color: look.pattern === 'mask' ? dark : main, length: up ? 0.014 : 0.024, thick: 0.5, flat: 0.8, lean: [0, 1, 0], seed: 41 + s }));
    if (up) ear.add(coat({ balls: shape(0.031, 0.06, 0.013).map((b) => [b[0], b[1] + 0.008, ...b.slice(2)]), color: inner, length: 0.011, thick: 0.5, flat: 0.8, lean: [0, 1, 0], seed: 47 + s }));
    head.add(ear);
    ears.push([ear, ear.rotation.clone(), s]);
  }
  g.add(pivot);

  // ----- things it can wear -----
  if (part.wears) {
    const [style, tint = '#c8372d'] = [part.wears.style ?? part.wears, part.wears.color];
    const at = spine[spine.length - 2], cloth = material(tint);
    const band = new THREE.Mesh(new THREE.TorusGeometry(at.r + 0.028 * F, style === 'scarf' ? 0.034 : style === 'collar' ? 0.011 : 0.02, 12, 40), cloth);
    band.position.copy(at.c);
    band.quaternion.setFromUnitVectors(V(0, 0, 1), at.along);
    g.add(band);
    const front = at.c.clone().addScaledVector(at.back, -(at.r + 0.03 * F));
    if (style === 'collar') g.add(ball([0.012, 0.036, 0.034], material('#f0c24b', 'metal'), front.clone().add(V(0.012, -0.022, 0)).toArray()));
    if (style === 'bandana') {
      const flap = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.17, 3), cloth);
      flap.scale.set(1, 1, 0.22);
      flap.position.copy(front).add(V(0.0, -0.05, 0));
      flap.quaternion.setFromUnitVectors(V(0, 0, 1), V(at.along.x, at.along.y * 0.4, 0).normalize());
      flap.rotateZ(Math.PI);
      g.add(flap);
    }
    if (style === 'scarf') g.add(new Limb(0.034, 0.03, cloth).span(front.clone().add(V(0, 0.02, 0.05)), front.clone().add(V(0.03, -0.17, 0.09))));
  }

  // ----- life -----
  const gaze = { first: [0, 0], then: [0, 0], hold: [6, 4], ease: 1.3, offset: 0, ...part.look };
  const asleep = part.pose === 'sleep';
  ctx.moves.push((t) => {
    const breath = Math.sin((t / (ctx.breath * 0.8)) * Math.PI * 2);
    torso.scale.set(1, 1 + breath * 0.012, 1 + breath * 0.018);
    const k = glance(t, gaze.hold, gaze.ease, gaze.offset);
    head.rotation.set(rad(lerp(gaze.first[2] ?? 0, gaze.then[2] ?? 0, k)), rad(lerp(gaze.first[0], gaze.then[0], k)), rad(lerp(gaze.first[1], gaze.then[1], k) + breath * 0.5), 'YZX');
    const shut = asleep ? 1 : pulse(t, 5.3, 0.2, 1);
    for (const o of lids) o.scale.y = 1 - shut * 0.86;
    if (part.wag !== false && !asleep) tail.rotation.y = Math.sin(t * (part.pose === 'walk' ? 6 : 3.2)) * rad(9);
    tongue.scale.y = 1 + Math.sin(t * 9) * 0.05;
    for (const [ear, r, s] of ears) ear.rotation.x = r.x + rad(15) * s * pulse(t, s > 0 ? 7.1 : 10.3, 0.28, s * 2);
    if (part.pose === 'walk') {
      for (const { leg, phase } of legs) { leg.rotation.z = Math.sin(t * 5.2 + phase) * 0.42; }
      const from = V(...(part.at ?? [0, 0, 0])), w = part.walkTo;
      if (w) g.position.lerpVectors(from, V(...w.to), THREE.MathUtils.clamp((t - (w.wait ?? 0)) / (w.seconds ?? 10), 0, 1));
      else g.position.copy(from);
      g.position.y += Math.abs(Math.sin(t * 5.2)) * 0.012;
    }
  });
  return g;
}
