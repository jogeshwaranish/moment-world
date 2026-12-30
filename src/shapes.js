// Turns the parts listed in a moment file into three.js meshes.
// Everything is one of a few basic shapes. Units are metres, turns are degrees.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const GEO = {
  sphere: new THREE.SphereGeometry(0.5, 32, 22),
  half: new THREE.SphereGeometry(0.5, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2),
  box: new THREE.BoxGeometry(1, 1, 1),
  cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 28),
  cone: new THREE.ConeGeometry(0.5, 1, 28),
  pyramid: new THREE.ConeGeometry(0.5, 1, 4),
  rock: new THREE.IcosahedronGeometry(0.5, 0),
  ring: new THREE.TorusGeometry(0.5, 0.06, 12, 40),
  cushion: new RoundedBoxGeometry(1, 1, 1, 3, 0.15), // a box with soft edges
};
// Built at its real size, or stretching it would stretch its round edges too.
const cushion = (size) => { const [least, , most] = [...size].sort((a, b) => a - b); return new RoundedBoxGeometry(...size, 3, Math.min(least * 0.4, 0.05 + most * 0.04)); };
export const SHARED = new Set(Object.values(GEO));
const UP = new THREE.Vector3(0, 1, 0);
export const rad = THREE.MathUtils.degToRad;
export const vec = (a) => new THREE.Vector3(...a);
export const lerp = THREE.MathUtils.lerp;

export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function material(color, finish = 'soft') {
  if (finish === 'glow') return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(3), fog: false });
  if (finish === 'screen') return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.12), fog: false }); // lit from within, but never blinding
  if (finish === 'cloth') return new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide });
  if (finish === 'puffy') return new THREE.MeshStandardMaterial({ color, roughness: 0.46 });
  if (finish === 'wet') return new THREE.MeshStandardMaterial({ color, roughness: 0.12 });
  if (finish === 'metal') return new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.6 });
  if (finish === 'glass') return new THREE.MeshStandardMaterial({ color, roughness: 0.08, transparent: true, opacity: 0.35 });
  if (finish === 'pane') return new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: true, opacity: 0.06, depthWrite: false }); // a window you look through
  return new THREE.MeshStandardMaterial({ color, roughness: 0.88, flatShading: finish === 'faceted' });
}

export function ball(size, mat, at) {
  const m = new THREE.Mesh(GEO.sphere, mat);
  m.scale.set(...(Array.isArray(size) ? size : [size, size, size]));
  if (at) m.position.set(...at);
  return m;
}

// A rounded stick between two points: one cylinder with a sphere on each end.
export class Limb extends THREE.Group {
  constructor(r1, r2, mat) {
    super();
    this.rod = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, 1, 20, 1, true), mat);
    this.a = ball(r1 * 2, mat);
    this.b = ball(r2 * 2, mat);
    this.add(this.rod, this.a, this.b);
  }
  span(from, to) {
    const d = to.clone().sub(from);
    this.rod.position.copy(from).addScaledVector(d, 0.5);
    this.rod.scale.y = Math.max(d.length(), 1e-4);
    this.rod.quaternion.setFromUnitVectors(UP, d.normalize());
    this.a.position.copy(from);
    this.b.position.copy(to);
    return this;
  }
}

// A padded sleeve: a row of squashed spheres, like the stuffed rolls of a winter jacket.
export class Puffs extends THREE.Group {
  constructor(n, r1, r2, mat) {
    super();
    this.balls = Array.from({ length: n }, (_, i) => {
      const b = ball(1, mat);
      b.userData.r = lerp(r1, r2, n > 1 ? i / (n - 1) : 0);
      this.add(b);
      return b;
    });
  }
  span(from, to) {
    const d = to.clone().sub(from), long = d.length(), n = this.balls.length;
    const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
    this.balls.forEach((b, i) => {
      b.position.copy(from).addScaledVector(d, (i + 0.5) / n);
      b.quaternion.copy(q);
      b.scale.set(b.userData.r * 2, (long / n) * 2.35, b.userData.r * 2);
    });
    return this;
  }
}

// ---------- Fur ----------
// A body made of overlapping spheres, covered in thousands of tiny cones.
// Cones that would start inside a neighbouring sphere are left out, so the
// spheres disappear under one continuous coat.
const TUFT = (() => {
  const g = new THREE.ConeGeometry(0.5, 1, 4, 2, true).translate(0, 0.5, 0);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setX(i, p.getX(i) + y * y * 0.35);
    const k = 0.62 + 0.5 * y;
    col.set([k, k, k], i * 3);
  }
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
})();
SHARED.add(TUFT);

export function coat({ balls, color, length = 0.04, lean = [-1, -0.3, 0], flat = 0.68, amount = 1, thick = 0.36, seed = 7, skip }) {
  const rnd = random(seed);
  const B = balls.map(([x, y, z, rx, ry = rx, rz = rx]) => ({ c: new THREE.Vector3(x, y, z), r: new THREE.Vector3(rx, ry, rz) }));
  const colorAt = typeof color === 'function' ? color : (() => { const c = new THREE.Color(color); return () => c; })();
  const lengthAt = typeof length === 'function' ? length : () => length;
  const leanAt = typeof lean === 'function' ? lean : (() => { const l = vec(lean).normalize(); return () => l; })();
  const p = new THREE.Vector3(), n = new THREE.Vector3(), d = new THREE.Vector3(), t = new THREE.Vector3();

  const normalAt = (at) => {
    n.set(0, 0, 0);
    for (const { c, r } of B) {
      d.copy(at).sub(c);
      const reach = Math.hypot(d.x / r.x, d.y / r.y, d.z / r.z);
      if (reach > 2.2) continue;
      t.set(d.x / r.x ** 2, d.y / r.y ** 2, d.z / r.z ** 2).normalize();
      n.addScaledVector(t, Math.exp(-(reach - 1) * 7));
    }
    return n.normalize();
  };

  // The skin under the fur, painted with the same markings but darker.
  const skins = B.map(({ c, r }) => {
    const g = new THREE.SphereGeometry(1, 22, 16).scale(r.x, r.y, r.z).translate(c.x, c.y, c.z);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      colorAt(p, normalAt(p)).clone().multiplyScalar(0.62).toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
  const group = new THREE.Group();
  const skin = new THREE.Mesh(mergeGeometries(skins), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  group.add(skin);

  const spots = [];
  B.forEach(({ c, r }, me) => {
    const mean = Math.cbrt(r.x * r.y * r.z);
    const L0 = lengthAt(c, UP);
    const gap = Math.max(L0 * thick * 0.86, 0.0068);
    const count = Math.min(Math.ceil((4 * Math.PI * mean * mean * amount) / (gap * gap)), 9000);
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + rnd())) / count, a = i * 2.399963 + rnd() * 0.5, s = Math.sqrt(Math.max(0, 1 - y * y));
      p.set(c.x + Math.cos(a) * s * r.x, c.y + y * r.y, c.z + Math.sin(a) * s * r.z);
      const hidden = B.some((o, j) => j !== me && Math.hypot((p.x - o.c.x) / o.r.x, (p.y - o.c.y) / o.r.y, (p.z - o.c.z) / o.r.z) < 0.985);
      if (hidden || skip?.(p)) continue;
      const nn = normalAt(p).clone();
      spots.push([p.clone(), nn, lengthAt(p, nn), leanAt(p, nn).clone(), colorAt(p, nn).clone()]);
    }
  });
  const fur = new THREE.InstancedMesh(TUFT, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), roll = new THREE.Quaternion(), s = new THREE.Vector3();
  spots.forEach(([at, nn, L, ln, col], i) => {
    d.copy(ln).addScaledVector(nn, -ln.dot(nn));
    if (d.lengthSq() < 1e-6) d.set(0, -1, 0);
    d.normalize().multiplyScalar(flat).addScaledVector(nn, 1 - flat);
    d.x += (rnd() - 0.5) * 0.28; d.y += (rnd() - 0.5) * 0.28; d.z += (rnd() - 0.5) * 0.28;
    q.setFromUnitVectors(UP, d.normalize());
    roll.setFromAxisAngle(UP, rnd() * 6.283);
    const l = L * (0.75 + rnd() * 0.55), w = L * thick * (0.8 + rnd() * 0.45);
    at.addScaledVector(nn, -L * 0.06);
    fur.setMatrixAt(i, m.compose(at, q.multiply(roll), s.set(w, l, w)));
    fur.setColorAt(i, col.multiplyScalar(0.86 + rnd() * 0.26));
  });
  fur.castShadow = false;
  fur.receiveShadow = true;
  fur.userData.shadow = false;
  group.add(fur);
  return group;
}

// Any furry thing from a moment file: a list of spheres plus a coat colour.
export function furry(part) {
  const top = new THREE.Color(part.color), under = new THREE.Color(part.belly ?? part.color);
  const c = new THREE.Color();
  return coat({
    balls: part.balls, length: part.length ?? 0.04, lean: part.lean, seed: part.seed,
    color: (p, n) => c.copy(under).lerp(top, THREE.MathUtils.smoothstep(n.y + Math.sin(p.x * 60) * Math.sin(p.z * 70) * 0.12, -0.45, -0.05)),
  });
}
const alongLimb = (a, b, r1, r2) => {
  const n = Math.max(2, Math.ceil(vec(a).distanceTo(vec(b)) / (Math.min(r1, r2) * 0.7)) + 1);
  return Array.from({ length: n }, (_, i) => { const k = i / (n - 1); return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(r1, r2, k)]; });
};

// A glow the size of a lamp or a flame looks right. The size of a television it
// would flood the picture, so big flat ones shine like a screen instead.
const finishOf = (part, size) => { const [, b, c] = [...size].sort((x, y) => x - y); return part.finish === 'glow' && b * c > 0.09 && !['sphere', 'half'].includes(part.shape) ? 'screen' : part.finish; };

export function buildPart(part, ctx) {
  let obj;
  if (part.kind) {
    if (!ctx.kinds[part.kind]) throw new Error(`Unknown kind "${part.kind}"`);
    obj = ctx.kinds[part.kind](part, ctx);
  } else if (part.shape === 'limb') {
    const [r1, r2] = Array.isArray(part.thick) ? part.thick : [part.thick, part.thick];
    obj = new THREE.Group();
    if (part.fur) obj.add(coat({ balls: alongLimb(part.from, part.to, r1, r2), color: part.color, length: part.fur }));
    else obj.add(new Limb(r1, r2, material(part.color, part.finish)).span(vec(part.from), vec(part.to)));
  } else if (part.shape) {
    if (!GEO[part.shape]) throw new Error(`Unknown shape "${part.shape}" in ${part.name ?? 'unnamed part'}`);
    obj = new THREE.Group();
    const size = part.size ?? [1, 1, 1];
    if (part.fur && part.shape === 'sphere') obj.add(coat({ balls: [[0, 0, 0, size[0] / 2, size[1] / 2, size[2] / 2]], color: part.color, length: part.fur }));
    else {
      const soft = part.shape === 'cushion', mesh = new THREE.Mesh(soft ? cushion(size) : GEO[part.shape], material(part.color, finishOf(part, size)));
      if (!soft) mesh.scale.set(...size);
      obj.add(mesh);
    }
  } else {
    obj = new THREE.Group();
  }
  if (part.at) obj.position.set(...part.at);
  if (part.scale) obj.scale.setScalar(part.scale);
  if (part.turn) obj.rotation.set(...part.turn.map(rad));
  for (const child of part.parts ?? []) obj.add(buildPart(child, ctx));
  const shadows = !['glow', 'glass', 'pane', 'screen'].includes(part.finish) && part.shadow !== false;
  obj.traverse((o) => {
    if (o.isMesh && o.userData.shadow === undefined) {
      o.castShadow = o.receiveShadow = shadows;
      o.userData.shadow = shadows;
    }
  });
  if (part.name) ctx.named[part.name] = obj;
  for (const m of part.move ?? []) ctx.moves.push(mover(obj, m));
  return obj;
}

// Movements. "sway" goes back and forth, "glance" holds one angle then another,
// "twitch" is a quick flick now and then, "spin" turns forever, "travel" goes somewhere once.
const smooth = (x) => x * x * x * (x * (x * 6 - 15) + 10);
export function glance(t, [holdA, holdB], ease = 1.4, offset = 0) {
  const total = holdA + holdB + ease * 2;
  let p = (((t + offset) % total) + total) % total;
  if (p < holdA) return 0;
  if ((p -= holdA) < ease) return smooth(p / ease);
  if ((p -= ease) < holdB) return 1;
  return 1 - smooth((p - holdB) / ease);
}
export const pulse = (t, every, length, offset = 0) => {
  const p = (((t + offset) % every) + every) % every;
  return p < length ? Math.sin((p / length) * Math.PI) : 0;
};
function mover(obj, m) {
  const rot = obj.rotation.clone(), pos = obj.position.clone(), scl = obj.scale.clone();
  const axis = m.axis ?? 'y', every = m.every ?? 4, off = m.offset ?? 0;
  return (t) => {
    const wave = Math.sin(((t + off) / every) * Math.PI * 2);
    switch (m.do) {
      case 'breathe': obj.scale[axis] = scl[axis] * (1 + wave * m.by); break;
      case 'bob': obj.position[axis] = pos[axis] + wave * m.by; break;
      case 'spin': obj.rotation[axis] = rot[axis] + ((t + off) / every) * Math.PI * 2; break;
      case 'twitch': obj.rotation[axis] = rot[axis] + pulse(t, every, m.length ?? 0.25, off) * rad(m.by); break;
      case 'blink': obj.scale[axis] = scl[axis] * (1 - 0.92 * pulse(t, every, m.length ?? 0.2, off)); break;
      case 'glance': {
        const k = glance(t, m.hold ?? [6, 4], m.ease, off);
        obj.rotation.set(...['x', 'y', 'z'].map((a, i) => rot[a] + k * rad(m.by[i])));
        break;
      }
      case 'travel': {
        const k = Math.min(Math.max((t - (m.wait ?? 0)) / (m.seconds ?? 10), 0), 1);
        obj.position.lerpVectors(pos, vec(m.to), k);
        break;
      }
      default: obj.rotation[axis] = rot[axis] + wave * rad(m.by);
    }
  };
}
