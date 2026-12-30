// A cat, built like the dog: overlapping spheres under a short coat. It faces +x
// with its paws on y = 0. Cats differ by the colours and pattern of their fur.
import * as THREE from 'three';
import { coat, ball, material, Limb, glance, pulse, rad, lerp } from './shapes.js';
import { through } from './dog.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), step = THREE.MathUtils.smoothstep;

// Spine from rump to neck: [x, y, radius back-to-belly, radius side].
const POSES = {
  lie: {
    spine: [[-0.17, 0.1, 0.092, 0.095], [-0.09, 0.115, 0.108, 0.108], [0, 0.118, 0.106, 0.104], [0.08, 0.128, 0.098, 0.094], [0.135, 0.165, 0.076, 0.073]],
    head: [0.185, 0.25], thigh: [[-0.11, 0.075, 0.07, 0.085, 0.07, 0.05]],
    hind: [[-0.12, 0.04, 0.1], [-0.05, 0.028, 0.112], [0.01, 0.024, 0.112]], front: [[0.1, 0.075, 0.055], [0.15, 0.034, 0.052], [0.235, 0.024, 0.046]],
    tail: [[-0.24, 0.08, 0], [-0.31, 0.045, 0.06], [-0.27, 0.032, 0.14], [-0.16, 0.03, 0.18], [-0.05, 0.03, 0.185]],
  },
  sit: {
    spine: [[-0.1, 0.095, 0.094, 0.1], [-0.07, 0.16, 0.1, 0.098], [-0.025, 0.235, 0.09, 0.086], [0.015, 0.305, 0.076, 0.073], [0.04, 0.36, 0.062, 0.061]],
    head: [0.07, 0.445], thigh: [[-0.045, 0.085, 0.076, 0.088, 0.078, 0.048]],
    hind: [[-0.09, 0.03, 0.095], [-0.01, 0.027, 0.105], [0.06, 0.024, 0.105]], front: [[0.05, 0.24, 0.046], [0.078, 0.12, 0.043], [0.092, 0.024, 0.041]],
    tail: [[-0.18, 0.06, 0], [-0.25, 0.035, 0.06], [-0.22, 0.03, 0.14], [-0.11, 0.03, 0.18], [0, 0.03, 0.185]],
  },
  stand: {
    spine: [[-0.2, 0.275, 0.074, 0.073], [-0.12, 0.285, 0.081, 0.079], [-0.03, 0.28, 0.083, 0.081], [0.07, 0.285, 0.08, 0.076], [0.15, 0.305, 0.069, 0.065], [0.2, 0.345, 0.056, 0.055]],
    head: [0.255, 0.405], thigh: [[-0.17, 0.225, 0.05, 0.068, 0.078, 0.036]],
    hind: [[-0.165, 0.2, 0.056], [-0.205, 0.1, 0.056], [-0.18, 0.024, 0.056]], front: [[0.13, 0.225, 0.05], [0.134, 0.115, 0.05], [0.145, 0.024, 0.05]],
    tail: [[-0.255, 0.3, 0], [-0.32, 0.36, 0], [-0.345, 0.46, 0.01], [-0.33, 0.55, 0.02], [-0.285, 0.61, 0.035]],
  },
};
POSES.sleep = { ...POSES.lie, head: [0.225, 0.095] };
POSES.walk = POSES.stand;

const FURS = {
  orange: { main: '#d98a45', dark: '#b9642a', white: '#f3dcbc', eyes: '#c9a23a', pattern: 'stripes' },
  tabby: { main: '#93816c', dark: '#4b3f35', white: '#d9cbb7', eyes: '#9fb04a', pattern: 'stripes' },
  gray: { main: '#8a8f99', dark: '#747a85', white: '#a9aeb8', eyes: '#d2a83c', pattern: 'plain' },
  black: { main: '#2c2b31', dark: '#1e1d22', white: '#38373e', eyes: '#d8c23f', pattern: 'plain' },
  white: { main: '#f3efe8', dark: '#e3dcd1', white: '#fbf9f5', eyes: '#6fb1dc', pattern: 'plain' },
  tuxedo: { main: '#2c2b31', dark: '#1e1d22', white: '#f5f2ec', eyes: '#9fc04f', pattern: 'bib' },
  calico: { main: '#f4eee4', dark: '#2f2a2a', white: '#fbf8f2', patch: '#cf7f3c', eyes: '#a9b24a', pattern: 'patches' },
  siamese: { main: '#e6d6bd', dark: '#4a382f', white: '#efe3cf', eyes: '#5aa6de', pattern: 'points' },
};

export function cat(part, ctx) {
  const look = { ...(FURS[part.fur ?? 'tabby'] ?? FURS.tabby), ...part.coat }, P = POSES[part.pose ?? 'lie'];
  if (!P) throw new Error(`Unknown cat pose "${part.pose}"`);
  const [main, dark, white, patch] = ['main', 'dark', 'white', 'patch'].map((k) => new THREE.Color(look[k] ?? look.main)), mixed = new THREE.Color(), g = new THREE.Group();
  const how = look.pattern, spots = (p) => Math.sin(p.x * 17 + 1.3) * Math.sin(p.y * 19 + p.x * 6) + Math.sin(p.z * 21 + 0.6) * 0.75;
  // `out` runs from 0 on the body to 1 at the tips: face, paws, end of the tail.
  const paint = (p, up, out, along) => {
    mixed.copy(white).lerp(main, step(up, -0.6, -0.1));
    if (how === 'stripes') mixed.lerp(dark, 0.85 * step(Math.sin(along * 88 + Math.sin(p.y * 40) * 0.7), 0.25, 0.75) * step(up, -0.25, 0.35));
    else if (how === 'patches') { const k = spots(p); mixed.lerp(patch, step(k, 0.35, 0.42)).lerp(dark, step(-k, 0.5, 0.57)); } else if (how === 'points') mixed.lerp(dark, step(out, 0.35, 0.95));
    else if (how === 'bib') { mixed.copy(main); if (out > 0.86) mixed.copy(white); }
    return mixed;
  };

  // ----- body -----
  const spine = P.spine.map(([x, y, r], i) => { const a = P.spine[Math.max(i - 1, 0)], b = P.spine[Math.min(i + 1, P.spine.length - 1)], along = V(b[0] - a[0], b[1] - a[1], 0).normalize(); return { c: V(x, y, 0), r, along, back: V(-along.y, along.x, 0), k: i / (P.spine.length - 1) }; });
  const nearest = (p) => spine.reduce((a, b) => (p.distanceToSquared(b.c) < p.distanceToSquared(a.c) ? b : a));
  const torso = new THREE.Group(), balls = P.spine.map(([x, y, a, b]) => [x, y, 0, a, a, b]);
  for (const [x, y, z, rx, ry, rz] of P.thigh) for (const s of [-1, 1]) balls.push([x, y, z * s, rx, ry, rz]);
  torso.add(coat({
    balls, seed: 5, thick: 0.42, length: (p) => 0.017 + 0.009 * step(nearest(p).k, 0.6, 0.95),
    color: (p, n) => { const s = nearest(p), up = n.dot(s.back); return how === 'bib' && s.k > 0.55 && up < -0.25 ? mixed.copy(white) : paint(p, up, 0, s.along.dot(p)); },
    lean: (p) => { const s = nearest(p); return s.along.clone().multiplyScalar(-1).addScaledVector(s.back, -0.3); },
  }));
  g.add(torso);

  // ----- legs -----
  const legs = [];
  for (const [name, pts] of [['front', P.front], ['hind', P.hind]]) for (const s of [-1, 1]) {
    const leg = new THREE.Group(), top = V(pts[0][0], pts[0][1], pts[0][2] * s), line = through(pts.map(([x, y, z]) => [x - top.x, y - top.y, z * s - top.z]), 9), paw = line.at(-1);
    leg.position.copy(top);
    leg.add(coat({ balls: [...line.map((p, i) => [p.x, p.y, p.z, lerp(name === 'front' ? 0.036 : 0.038, 0.023, i / 8)]), [paw.x + 0.014, paw.y - 0.002, paw.z, 0.034, 0.023, 0.028]], seed: 11 + s, length: 0.011, lean: [0.2, -1, 0], color: (p, n) => paint(p, 0.4 + n.y * 0.3, 1 - step(p.distanceTo(paw), 0.03, 0.11), p.y * 0.7) }));
    g.add(leg);
    legs.push({ leg, phase: (name === 'front' ? 0 : Math.PI) + (s > 0 ? 0 : Math.PI) });
  }

  // ----- tail -----
  const tail = new THREE.Group(), root = V(...P.tail[0]), line = through(P.tail.map(([x, y, z]) => [x - root.x, y - root.y, z - root.z]), 17), at = (p) => line.reduce((b, q, i) => (p.distanceToSquared(q) < p.distanceToSquared(line[b]) ? i : b), 0);
  tail.position.copy(root);
  tail.add(coat({
    balls: line.map((p, i) => [p.x, p.y, p.z, lerp(0.027, 0.018, i / 16)]), seed: 23, length: 0.019, thick: 0.42,
    lean: (p) => { const i = at(p); return line[Math.min(i + 1, 16)].clone().sub(line[Math.max(i - 1, 0)]).normalize(); },
    color: (p) => paint(p, 0.5, how === 'bib' ? 0 : step(at(p) / 16, 0.1, 0.8), at(p) * 0.012),
  }));
  g.add(tail);

  // ----- head -----
  const pivot = new THREE.Group(), head = new THREE.Group(), eyeAt = (s) => V(0.062, 0.008, 0.0345 * s);
  pivot.position.set(P.head[0], P.head[1], 0);
  pivot.add(head);
  head.add(coat({
    balls: [[0, 0, 0, 0.076, 0.07, 0.083], [0.012, -0.022, 0.036, 0.05, 0.042, 0.044], [0.012, -0.022, -0.036, 0.05, 0.042, 0.044], [0.056, -0.021, 0.0125, 0.024, 0.0175, 0.0195], [0.056, -0.021, -0.0125, 0.024, 0.0175, 0.0195], [0.05, -0.04, 0, 0.023, 0.013, 0.021]],
    seed: 31, thick: 0.44, flat: 0.76, length: (p) => (p.x > 0.035 ? 0.0085 : 0.0135 + 0.012 * step(Math.abs(p.z), 0.05, 0.085)), lean: (p) => V(-1, p.y < -0.015 ? -0.5 : 0.15, p.z * 6),
    skip: (p) => [-1, 1].some((s) => p.distanceTo(eyeAt(s)) < 0.0205) || p.distanceTo(V(0.08, -0.0125, 0)) < 0.0095,
    color: (p, n) => {
      const mouth = step(p.x, 0.045, 0.06) * step(-p.y, 0.002, 0.016);
      if (how === 'points') return paint(p, 0.5, 1 - step(p.distanceTo(V(0.07, -0.01, 0)), 0.045, 0.085), 0);
      if (how === 'bib') return mixed.copy(main).lerp(white, Math.max(mouth, step(-p.y, 0.03, 0.05)));
      if (how === 'stripes') return paint(p, n.y > 0.1 ? 0.6 : 0, 0, 0).lerp(dark, 0.8 * step(Math.sin(Math.abs(p.z) * 210 + 1.2), 0.3, 0.8) * step(p.y, 0.022, 0.034)).lerp(white, mouth * 0.85);
      return paint(p, n.y > -0.3 ? 0.6 : -0.2, 0, 0).lerp(white, mouth * 0.7);
    },
  }));
  const black = material('#121014', 'wet'), rim = material('#1c181b'), iris = material(look.eyes, 'wet'), glint = new THREE.MeshBasicMaterial({ color: '#ffffff' }), pink = material('#d98f92', 'wet'), lids = [];
  iris.emissive.set(look.eyes); iris.emissiveIntensity = 0.3;
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.copy(eyeAt(s));
    eye.rotation.set(rad(-10) * s, rad(-24) * s, 0, 'YXZ');
    eye.add(ball([0.022, 0.0375, 0.041], rim, [-0.004, 0, 0]), ball([0.0185, 0.03, 0.0325], iris, [0.001, 0, 0]), ball([0.0085, 0.0265, 0.0145], black, [0.0065, 0, 0]), ball(0.0052, glint, [0.0105, 0.0065, 0.004]), ball(0.0026, glint, [0.0108, -0.006, -0.0035]));
    lids.push(eye);
    head.add(eye);
    const lip = [V(0.0835, -0.018, 0), V(0.0825, -0.0265, 0), V(0.0805, -0.034, 0.0085 * s), V(0.0755, -0.034, 0.0175 * s), V(0.0675, -0.0255, 0.0275 * s)];
    for (let i = 0; i < 4; i++) head.add(new Limb(0.0016, 0.0015, rim).span(lip[i], lip[i + 1]));
    const hair = material('#' + new THREE.Color('#ffffff').lerp(main, 0.45).getHexString());
    for (const k of [-1, 0, 1]) head.add(new Limb(0.0007, 0.0004, hair).span(V(0.068, -0.0185 + k * 0.004, 0.022 * s), V(0.06, -0.016 + k * 0.021, 0.115 * s)));
  }
  head.add(ball([0.011, 0.0095, 0.0155], pink, [0.0815, -0.012, 0]));

  const inner = new THREE.Color('#e7b9b0'), ears = [], rows = [0, 0.16, 0.32, 0.48, 0.64, 0.8, 1], tip = how === 'points' || how === 'bib' ? dark : how === 'patches' ? patch : main;
  for (const s of [-1, 1]) {
    const ear = new THREE.Group(), shape = (w, h, x) => rows.map((k) => [x, k * h, 0, lerp(0.011, 0.004, k), 0.0125, lerp(w, 0.004, k ** 1.05)]);
    ear.position.set(-0.012, 0.05, 0.05 * s);
    ear.rotation.set(rad(17) * s, rad(-16) * s, rad(4));
    ear.add(coat({ balls: shape(0.036, 0.066, 0), color: tip, length: 0.008, thick: 0.55, flat: 0.8, lean: [0, 1, 0], seed: 41 + s }), coat({ balls: shape(0.023, 0.047, 0.0085).map((b) => [b[0], b[1] + 0.006, ...b.slice(2)]), color: inner, length: 0.006, thick: 0.55, flat: 0.8, lean: [0, 1, 0], seed: 47 + s }));
    head.add(ear);
    ears.push([ear, ear.rotation.clone(), s]);
  }
  g.add(pivot);

  if (part.wears) {
    const o = spine.at(-1), band = new THREE.Mesh(new THREE.TorusGeometry(o.r + 0.013, 0.0085, 10, 36), material(part.wears.color ?? '#c8372d'));
    band.position.copy(o.c); band.quaternion.setFromUnitVectors(V(0, 0, 1), o.along);
    g.add(band, ball(0.02, material('#f0c24b', 'metal'), o.c.clone().addScaledVector(o.back, -(o.r + 0.02)).toArray()));
  }

  // ----- life -----
  const gaze = { first: [0, 0], then: [0, 0], hold: [7, 5], ease: 1.1, offset: 0, ...part.look }, asleep = part.pose === 'sleep', flat = ['lie', 'sleep', 'sit'].includes(part.pose ?? 'lie');
  ctx.moves.push((t) => {
    const breath = Math.sin((t / (ctx.breath * 0.75)) * Math.PI * 2), k = glance(t, gaze.hold, gaze.ease, gaze.offset), shut = asleep ? 1 : Math.max(pulse(t, 6.1, 0.22, 2), pulse(t, 17, 1.5, 6) * 0.8); // now and then a slow blink
    torso.scale.set(1, 1 + breath * 0.014, 1 + breath * 0.02);
    head.rotation.set(rad(lerp(gaze.first[2] ?? 0, gaze.then[2] ?? 0, k)), rad(lerp(gaze.first[0], gaze.then[0], k)), rad(lerp(gaze.first[1], gaze.then[1], k) + breath * 0.5), 'YZX');
    for (const o of lids) o.scale.y = 1 - shut * 0.88;
    if (!asleep) { tail.rotation.y = Math.sin(t * 0.9) * rad(flat ? 4 : 10); if (!flat) tail.rotation.x = Math.sin(t * 1.3) * rad(7); }
    for (const [ear, r, s] of ears) ear.rotation.x = r.x + rad(16) * s * pulse(t, s > 0 ? 8.3 : 12.7, 0.22, s * 2);
    if (part.pose !== 'walk') return;
    for (const { leg, phase } of legs) leg.rotation.z = Math.sin(t * 5.6 + phase) * 0.4;
    const from = V(...(part.at ?? [0, 0, 0])), w = part.walkTo;
    if (w) g.position.lerpVectors(from, V(...w.to), THREE.MathUtils.clamp((t - (w.wait ?? 0)) / (w.seconds ?? 10), 0, 1)); else g.position.copy(from);
    g.position.y += Math.abs(Math.sin(t * 5.6)) * 0.006;
  });
  return g;
}
