// Places, made from many copies of basic shapes: peaks are dented cones,
// clouds are squashed spheres, trees are stacked cones and spheres.
import * as THREE from 'three';
import { random, material, Limb, ball, rad, lerp, vec, GEO, SHARED } from './shapes.js';

const C = (c) => new THREE.Color(c);
const quiet = (o) => { o.userData.shadow = false; return o; };
const hills = (x, z, s = 1) => Math.sin(x * 0.9 * s + 1.3) * Math.cos(z * 1.1 * s) * 0.5 + Math.sin(x * 2.3 * s + z * 1.7 * s) * 0.25 + Math.cos(z * 3.1 * s - x * 1.9 * s) * 0.15;

const FAR = {
  vertexShader: `attribute vec2 look; varying vec2 k; varying vec3 n; varying float dist;
    void main(){ k = look; n = normalize(mat3(modelMatrix) * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); dist = -p.z; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `varying vec2 k; varying vec3 n; varying float dist; uniform vec3 snowSun, snowShade, rockSun, rockShade, fog, lightDir; uniform float near, far;
    void main(){ vec3 sun = normalize(vec3(lightDir.x * 1.6 + sign(lightDir.x + 0.0001) * 0.55, 0.42, 0.14 + lightDir.z * 0.05));
      float lit = smoothstep(-0.12, 0.72, dot(normalize(n), sun));
      vec3 c = mix(mix(rockShade, rockSun, lit), mix(snowShade, snowSun, lit), k.x) * k.y;
      gl_FragColor = vec4(mix(c, fog, smoothstep(near, far, dist) * 0.92), 1.0); }`,
};

function onePeak({ at, wide, high, seed = 1, snow = 0.5 }) {
  const rnd = random(seed), rings = 15, sides = 23;
  const geo = new THREE.ConeGeometry(wide / 2, high, sides, rings);
  const pos = geo.attributes.position, ridge = Array.from({ length: sides }, () => rnd()), dents = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), up = y / high + 0.5;
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    if (!dents.has(key)) {
      const side = Math.round(((Math.atan2(x, z) / (Math.PI * 2) + 1) % 1) * sides) % sides;
      const body = Math.sin(Math.min(up, 1) * Math.PI);
      const push = 1 + (ridge[side] - 0.5) * 0.72 * body + Math.sin(up * 13 + ridge[side] * 9) * 0.05 * body + (rnd() - 0.5) * 0.2;
      dents.set(key, [push, (rnd() - 0.5) * (high / rings) * 0.8 * (up < 0.99 ? 1 : 0)]);
    }
    const [push, lift] = dents.get(key);
    pos.setXYZ(i, x * push, y + lift, z * push);
  }
  const flat = geo.toNonIndexed();
  geo.dispose();
  flat.computeVertexNormals();
  const p = flat.attributes.position, n = flat.attributes.normal, look = new Float32Array(p.count * 2);
  for (let f = 0; f < p.count; f += 3) {
    const up = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3 / high + 0.5;
    const white = up + (rnd() - 0.5) * 0.17 + n.getY(f) * 0.12 > 1 - snow ? 1 : 0, tone = 0.95 + rnd() * 0.1;
    for (let k = 0; k < 3; k++) look.set([white, tone], (f + k) * 2);
  }
  flat.setAttribute('look', new THREE.BufferAttribute(look, 2));
  flat.translate(at[0], at[1] + high / 2, at[2]);
  return flat;
}
export function peaks(part, ctx) {
  const u = ctx.day.now, g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({ ...FAR, uniforms: { snowSun: u.snowSun, snowShade: u.snowShade, rockSun: u.rockSun, rockShade: u.rockShade, fog: u.fog, lightDir: u.lightDir, near: ctx.fogRange.near, far: ctx.fogRange.far } });
  for (const p of part.list) g.add(quiet(new THREE.Mesh(onePeak(p), mat)));
  return g;
}

export function clouds(part, ctx) {
  const rnd = random(part.seed ?? 4), puffs = [], u = ctx.day.now;
  for (let i = 0; i < (part.count ?? 60); i++) {
    const at = [0, 1, 2].map((k) => lerp(part.from[k], part.to[k], k === 2 ? Math.pow(rnd(), 0.8) : rnd()));
    const s = lerp(part.puff?.[0] ?? 8, part.puff?.[1] ?? 18, rnd());
    for (let k = 0; k < 4; k++) puffs.push([at[0] + (rnd() - 0.5) * s * 1.5, at[1] + (rnd() - 0.5) * s * 0.12, at[2] + (rnd() - 0.5) * s * 0.6, s * (0.55 + rnd() * 0.6)]);
  }
  const mesh = quiet(new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 20, 14), new THREE.ShaderMaterial({
    uniforms: { light: u.cloudLight, shade: u.cloudShade, fog: u.fog, lightDir: u.lightDir, near: ctx.fogRange.near, far: ctx.fogRange.far },
    vertexShader: 'varying vec3 n; varying float dist; void main(){ n = normal; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); dist = -p.z; gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec3 n; varying float dist; uniform vec3 light, shade, fog, lightDir; uniform float near, far;
      void main(){ vec3 m = normalize(n); float k = smoothstep(-0.35, 0.95, m.y * 0.75 + m.x * sign(lightDir.x + 0.0001) * 0.35); gl_FragColor = vec4(mix(mix(shade, light, k), fog, smoothstep(near, far, dist) * 0.9), 1.0); }`,
  }), puffs.length));
  const m = new THREE.Matrix4(), flat = part.flat ?? 0.3;
  puffs.forEach(([x, y, z, s], i) => mesh.setMatrixAt(i, m.makeScale(s * 1.35, s * flat, s).setPosition(x, y, z)));
  mesh.frustumCulled = false;
  ctx.moves.push((t) => { mesh.position.x = Math.sin(t * 0.02) * (part.drift ?? 6); });
  return mesh;
}

// The ground: gentle bumps that flatten out in the middle, where things stand.
export function ground(part, ctx) {
  const [w, d] = part.size ?? [60, 60], bumps = part.bumps ?? 0.4, flat = part.flat ?? 4;
  const n = part.shore ? 110 : 70, geo = new THREE.PlaneGeometry(w, d, n, n).rotateX(-Math.PI / 2), pos = geo.attributes.position;
  const at = part.at ?? [0, 0, 0], scale = 7 / Math.min(w, d);
  // Toward water the ground slopes down and goes under, along an uneven line.
  const [wx, wz] = part.shore ? [-Math.sin(rad(part.shore.way ?? 0)), -Math.cos(rad(part.shore.way ?? 0))] : [0, 0];
  const shore = (x, z) => (part.shore ? THREE.MathUtils.smoothstep(x * wx + z * wz - part.shore.off + hills(x * 0.32, z * 0.32) * 1.3, -0.6, 8) * 2.6 : 0);
  const height = (x, z) => (hills(x * scale * 1.4, z * scale * 1.4) + 0.3) * bumps * THREE.MathUtils.smoothstep(Math.hypot(x, z), flat, flat * 2.4) - shore(x, z);
  ctx.heightAt = (x, z) => at[1] + (Math.abs(x - at[0]) < w / 2 && Math.abs(z - at[2]) < d / 2 ? height(x - at[0], z - at[2]) : 0);
  const tone = C(part.color ?? '#7d9a5b'), alt = C(part.color2 ?? part.color ?? '#7d9a5b').offsetHSL(0, 0, part.color2 ? 0 : 0.035), c = C('#fff');
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  const facets = geo.toNonIndexed(); geo.dispose();
  const p = facets.attributes.position, col = new Float32Array(p.count * 3), rnd = random(9);
  for (let f = 0; f < p.count; f += 3) {
    c.copy(tone).lerp(alt, THREE.MathUtils.clamp(hills(p.getX(f) * 0.3, p.getZ(f) * 0.3) + 0.5 + (rnd() - 0.5) * 0.3, 0, 1));
    for (let k = 0; k < 3; k++) c.toArray(col, (f + k) * 3);
  }
  facets.setAttribute('color', new THREE.BufferAttribute(col, 3));
  facets.computeVertexNormals();
  return new THREE.Mesh(facets, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
}

export function rolling(part) {
  const g = new THREE.Group();
  for (const h of part.list) {
    const m = quiet(new THREE.Mesh(GEO.half, new THREE.MeshStandardMaterial({ color: h.color ?? part.color ?? '#6f9158', roughness: 1 })));
    m.scale.set(h.wide, h.high * 2, h.deep ?? h.wide * 0.7);
    m.position.set(...h.at);
    g.add(m);
  }
  return g;
}

export function water(part, ctx) {
  const [w, d] = part.size ?? [120, 80], wide = Math.max(w, d) > 200, n = wide ? 110 : 64;
  const geo = new THREE.PlaneGeometry(w, d, n, n).rotateX(-Math.PI / 2), pos = geo.attributes.position, waves = part.waves ?? 0.15;
  // A whole sea has its small waves close by, where they can be seen.
  if (wide) { const near = part.near ?? [0, 0], pull = (v, half, c) => { const a = (v / half) * 2; return THREE.MathUtils.clamp(c / half + a * (0.12 + 0.22 * a * a), -1, 1) * half; }; for (let i = 0; i < pos.count; i++) { pos.setX(i, pull(pos.getX(i), w / 2, near[0])); pos.setZ(i, pull(pos.getZ(i), d / 2, near[1])); } }
  const m = quiet(new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: part.color ?? '#2f7f9f', roughness: wide ? 0.38 : 0.24, specularIntensity: wide ? 0.16 : 0.35, flatShading: true })));
  m.receiveShadow = true;
  ctx.moves.push((t) => {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, (Math.sin(x * 0.45 + t * 0.9) * 0.5 + Math.sin(z * 0.8 - t * 1.1 + x * 0.2) * 0.4 + Math.sin((x + z) * 1.7 + t * 1.6) * 0.16) * waves);
    }
    pos.needsUpdate = true;
  });
  return m;
}

// ---------- Plants ----------
const TREES = {
  pine: (c) => [['cylinder', '#4a342a', [0, 0.1, 0], [0.07, 0.3, 0.07]], ...[0, 1, 2, 3].map((i) => ['cone', c, [0, 0.32 + i * 0.185, 0], [0.5 - i * 0.1, 0.36, 0.5 - i * 0.1], 1])],
  snowy: (c) => [['cylinder', '#4a342a', [0, 0.1, 0], [0.07, 0.3, 0.07]], ...[0, 1, 2, 3].flatMap((i) => [['cone', c, [0, 0.32 + i * 0.185, 0], [0.5 - i * 0.1, 0.36, 0.5 - i * 0.1], 1], ['cone', '#e4e8f6', [0, 0.32 + i * 0.185 + 0.094, 0], [(0.5 - i * 0.1) * 0.56, 0.18, (0.5 - i * 0.1) * 0.56], 1]])],
  round: (c) => [['cylinder', '#6b4a35', [0, 0.22, 0], [0.07, 0.46, 0.07]], ['sphere', c, [0, 0.66, 0], [0.52, 0.5, 0.52]], ['sphere', c, [0.16, 0.56, 0.08], [0.36, 0.34, 0.36]], ['sphere', c, [-0.15, 0.6, -0.08], [0.38, 0.36, 0.38]], ['sphere', c, [0.02, 0.82, -0.03], [0.34, 0.3, 0.34]]],
  blossom: (c) => TREES.round(c),
  bare: () => [['cylinder', '#5d463a', [0, 0.3, 0], [0.05, 0.62, 0.05]], ...[[0.5, 0.62, 0.3], [-0.6, 0.55, 0.32], [0.9, 0.74, 0.22], [-0.35, 0.78, 0.26]].map(([a, y, l], i) => ['cylinder', '#5d463a', [Math.sin(a) * l * 0.5, y + Math.cos(a) * l * 0.4, (i % 2 ? 1 : -1) * 0.05], [0.022, l, 0.022], 0, [0, 0, -a]])],
  palm: (c) => [['cylinder', '#8a6a4a', [0, 0.4, 0], [0.05, 0.82, 0.05]], ...Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return ['sphere', c, [Math.cos(a) * 0.2, 0.8 - (i % 2) * 0.03, Math.sin(a) * 0.2], [0.44, 0.035, 0.1], 0, [0, -a, -0.42]]; }), ['sphere', '#6b4a30', [0.03, 0.78, 0.03], [0.07, 0.07, 0.07]]],
};
const LEAF = { pine: '#3f7369', snowy: '#3f7369', round: '#5f9a4e', blossom: '#f4a9c1', bare: '#5d463a', palm: '#4f9a55' };
export function spread(part, ctx, defaultSize) {
  const list = (part.list ?? []).map(([x, y, z, h, turn = 0]) => [x, y, z, h, turn]);
  if (part.scatter) {
    const s = part.scatter, rnd = random(s.seed ?? 5), [lo, hi] = s.size ?? defaultSize;
    for (let i = 0, tries = 0; i < Math.min(s.count, 4000) && tries < s.count * 8; tries++) {
      const x = lerp(s.from[0], s.to[0], rnd()), z = lerp(s.from[1], s.to[1], rnd());
      if (s.clear && Math.hypot(x - s.clear[0], z - s.clear[1]) < s.clear[2]) continue;
      list.push([x, (ctx.heightAt?.(x, z) ?? 0) + (s.y ?? 0), z, lerp(lo, hi, rnd()), rnd() * 6.28]);
      i++;
    }
  }
  return list;
}
export function trees(part, ctx) {
  const g = new THREE.Group(), style = TREES[part.style] ? part.style : 'round', list = spread(part, ctx, [2, 4]);
  const m = new THREE.Matrix4(), base = new THREE.Matrix4(), local = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (const [shape, color, at, size, facet, turn] of TREES[style](part.color ?? LEAF[style])) {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: !!facet, emissive: color, emissiveIntensity: 0.16 });
    const mesh = new THREE.InstancedMesh(shape === 'cone' ? new THREE.ConeGeometry(0.5, 1, 9) : GEO[shape], mat, list.length);
    local.compose(vec(at), q.setFromEuler(new THREE.Euler(...(turn ?? [0, 0, 0]))), vec(size));
    list.forEach(([x, y, z, h, r], i) => mesh.setMatrixAt(i, m.multiplyMatrices(base.compose(new THREE.Vector3(x, y - 0.03 * h, z), q.setFromEuler(new THREE.Euler(0, r, 0)), new THREE.Vector3(h, h, h)), local)));
    mesh.computeBoundingSphere();
    g.add(mesh);
  }
  return g;
}
export function grass(part, ctx) {
  const list = spread({ scatter: { count: 1500, from: [-8, -8], to: [8, 8], ...part.scatter } }, ctx, [0.1, 0.24]);
  const geo = new THREE.ConeGeometry(0.5, 1, 4, 2, true).translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.clock = ctx.day.now.clock;
    s.vertexShader = 'uniform float clock;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 o = instanceMatrix[3].xyz; float b = position.y * position.y; transformed.x += b * (sin(clock * 1.3 + o.x * 1.1 + o.z * 0.7) * 1.1 + 0.6); transformed.z += b * cos(clock * 1.1 + o.z) * 0.6; }`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), rnd = random(2), c = C('#fff'), tone = C(part.color ?? '#6fa04f');
  list.forEach(([x, y, z, h, r], i) => {
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(new THREE.Euler(0, r, 0)), new THREE.Vector3(h * 0.13, h, h * 0.13)));
    mesh.setColorAt(i, c.copy(tone).offsetHSL((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.12));
  });
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData.shadow = true;
  return mesh;
}
export function flowers(part, ctx) {
  const list = spread({ scatter: { count: 120, from: [-6, -6], to: [6, 6], ...part.scatter } }, ctx, [0.12, 0.26]), g = new THREE.Group();
  const stem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 5).translate(0, 0.5, 0), material('#5d8a48'), list.length);
  const bloom = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 9, 7), new THREE.MeshStandardMaterial({ roughness: 0.8 }), list.length * 6);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), colors = (part.colors ?? ['#ff8fab', '#ffd166', '#ffffff']).map(C), mid = C('#ffcf4a');
  let k = 0;
  list.forEach(([x, y, z, h, r], i) => {
    stem.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.identity(), new THREE.Vector3(h * 0.5, h, h * 0.5)));
    const s = 0.05 + h * 0.09;
    for (let p = 0; p < 5; p++) { const a = r + (p / 5) * 6.283; bloom.setColorAt(k, colors[i % colors.length]); bloom.setMatrixAt(k++, m.makeScale(s, s * 0.4, s).setPosition(x + Math.cos(a) * s * 0.62, y + h, z + Math.sin(a) * s * 0.62)); }
    bloom.setColorAt(k, mid); bloom.setMatrixAt(k++, m.makeScale(s * 0.7, s * 0.6, s * 0.7).setPosition(x, y + h + s * 0.1, z));
  });
  for (const o of [stem, bloom]) o.frustumCulled = false;
  g.add(stem, bloom);
  return g;
}

// ---------- Built places ----------
// Where a city's buildings stand and which of their windows are lit.
const cities = new WeakMap();
export function blocks(part) {
  if (cities.has(part)) return cities.get(part);
  const rnd = random(part.seed ?? 8), [lo, hi] = part.tall ?? [6, 26], list = [], lights = [];
  for (let i = 0; i < (part.count ?? 60); i++) {
    const x = lerp(part.from[0], part.to[0], rnd()), y = part.from[1] ?? 0, z = lerp(part.from[2], part.to[2], rnd()), h = lerp(lo, hi, rnd() ** 1.6), w = 2.5 + rnd() * 3.5;
    list.push({ x, y, z, h, w, tone: [(rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.14] });
    for (let row = y < -2 ? -10.8 : 1.2; row < h - 0.8; row += 1.5) for (let k = -1; k <= 1; k++) if (rnd() < 0.42) lights.push([x + k * w * 0.29, y + row, z + w / 2 + 0.03]);
  }
  const made = { list, lights };
  cities.set(part, made);
  return made;
}
export function city(part, ctx) {
  const { list, lights } = blocks(part), g = new THREE.Group(), m = new THREE.Matrix4(), tone = C(part.color ?? '#8a86a8'), c = C('#fff');
  const towers = new THREE.InstancedMesh(GEO.box, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), list.length);
  list.forEach((b, i) => {
    towers.setMatrixAt(i, m.makeScale(b.w, b.h + 60, b.w).setPosition(b.x, b.y + b.h / 2 - 30, b.z)); // deep roots, so nobody sees them end
    towers.setColorAt(i, c.copy(tone).offsetHSL(b.tone[0], 0, b.tone[1]));
  });
  const glow = new THREE.MeshBasicMaterial({ color: '#ffd58a' });
  ctx.day.watchers.push((u) => glow.color.set('#ffd58a').multiplyScalar(0.45 + u.lamps.value * 0.7));
  const windows = quiet(new THREE.InstancedMesh(GEO.box, glow, lights.length));
  lights.forEach(([x, y, z], i) => windows.setMatrixAt(i, m.makeScale(0.5, 0.7, 0.05).setPosition(x, y, z)));
  towers.frustumCulled = windows.frustumCulled = false;
  g.add(quiet(towers), windows);
  return g;
}
// A room. Its walls and ceiling can only be seen from inside, so the camera can
// stand anywhere without one getting in the way. The front (+z) stays open unless
// the room is `closed`. `windows` and `doorway` say which wall they are in.
const SIDES = ['back', 'left', 'right', 'front'];
// "windows": 2, or ["left"], or each one described in full.
const openings = (w) => (typeof w === 'number' ? SIDES.slice(0, w).map((wall) => ({ wall })) : [w ?? []].flat().map((x) => (typeof x === 'string' ? { wall: SIDES.find((s) => x.includes(s)) } : x)));
const WALLS = { back: 0, left: 90, front: 180, right: -90 };
export function room(part, ctx) {
  const { wide: w = 5, deep: d = 5, high: h = 2.8 } = part, g = new THREE.Group();
  const wall = material(part.wall ?? '#d9c3a5'), floor = material(part.floor ?? '#8a5f42'), trim = material(part.trim ?? '#f3ead9'), roof = material(part.ceiling && part.ceiling !== true ? part.ceiling : C(part.wall ?? '#d9c3a5').lerp(C('#fff'), 0.35));
  const box = (x, y, z, a, b, c, mat, to = g) => { const m = new THREE.Mesh(GEO.box, mat); m.scale.set(a, b, c); m.position.set(x, y, z); to.add(m); return m; };
  box(0, -0.05, 0, w, 0.1, d, floor);
  const seam = material(C(part.floor ?? '#8a5f42').multiplyScalar(0.7));
  if (!part.plainFloor) for (let i = 1; i < Math.round(w / 0.45); i++) box(-w / 2 + i * 0.45, 0.001, 0, 0.012, 0.004, d, seam);
  const windows = [...(part.window ? [{ wall: 'back', ...part.window }] : []), ...openings(part.windows)], light = part.closed ? 0.16 : 0;
  // Light bounces around a closed room, so its walls are never quite dark.
  for (const m of light ? [wall, floor, roof] : []) { m.emissive.copy(m.color); m.emissiveIntensity = light; }
  for (const [side, turn] of Object.entries(WALLS)) {
    if (side === 'front' ? !part.closed : part.openSide === side && !part.closed) continue;
    const across = side === 'back' || side === 'front' ? w : d, out = side === 'back' || side === 'front' ? d / 2 : w / 2, face = new THREE.Group(), holes = [];
    face.rotation.y = rad(turn); g.add(face);
    const plane = (x0, x1, y0, y1) => { if (x1 - x0 < 0.001 || y1 - y0 < 0.001) return; const m = new THREE.Mesh(PLANE, wall); m.scale.set(x1 - x0, y1 - y0, 1); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -out); face.add(m); };
    for (const win of windows.filter((x) => (x.wall ?? 'back') === side)) {
      const [x, y] = win.at ?? [0, 1.5], a = Math.min(win.wide ?? 1.6, across - 0.3), b = Math.min(win.high ?? 1.3, h - 0.3);
      holes.push([x - a / 2, x + a / 2, y - b / 2, y + b / 2]);
      for (const s of [-1, 1]) { box(x + (s * a) / 2, y, -out - 0.02, 0.07, b + 0.07, 0.12, trim, face); box(x, y + (s * b) / 2, -out - 0.02, a + 0.07, 0.07, 0.14, trim, face); }
      box(x, y, -out - 0.05, 0.035, b, 0.05, trim, face); box(x, y, -out - 0.05, a, 0.035, 0.05, trim, face);
      if (win.curtains) for (const s of [-1, 1]) for (let i = 0; i < 5; i++) face.add(new Limb(0.045, 0.055, material(win.curtains)).span(new THREE.Vector3(x + s * (a / 2 + 0.02 + i * 0.07), y + b / 2 + 0.12, -out + 0.09), new THREE.Vector3(x + s * (a / 2 + 0.03 + i * 0.075), Math.max(0.1, y - b / 2 - 0.25), -out + 0.09)));
    }
    // The wall fills whatever the windows leave.
    holes.sort((p, q) => p[0] - q[0]);
    let from = -across / 2;
    for (const [x0, x1, y0, y1] of holes) { plane(from, Math.max(x0, from), 0, h); plane(Math.max(x0, from), x1, 0, y0); plane(Math.max(x0, from), x1, y1, h); from = Math.max(from, x1); }
    plane(from, across / 2, 0, h);
    box(0, 0.06, -out + 0.012, across, 0.12, 0.03, trim, face);
  }
  // Posts and a slab outside a closed room keep light from leaking in at the edges.
  if (part.closed) { for (const x of [-1, 1]) for (const z of [-1, 1]) box(x * (w / 2 + 0.16), h / 2, z * (d / 2 + 0.16), 0.32, h, 0.32, wall); box(0, h + 0.13, 0, w + 0.6, 0.24, d + 0.6, wall); box(0, -0.16, 0, w + 0.6, 0.2, d + 0.6, wall); }
  if (part.ceiling || part.closed) { const m = new THREE.Mesh(PLANE, roof); m.rotation.x = Math.PI / 2; m.scale.set(w, d, 1); m.position.y = h; g.add(m); }
  return g;
}
const PLANE = new THREE.PlaneGeometry(1, 1);
SHARED.add(PLANE);
export function fire(part, ctx) {
  const g = new THREE.Group(), size = part.size ?? 1, rnd = random(6);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, r = new THREE.Mesh(GEO.rock, material('#77727c', 'faceted')); r.scale.set(0.16, 0.12, 0.14); r.position.set(Math.cos(a) * 0.34, 0.03, Math.sin(a) * 0.34); r.rotation.set(rnd() * 3, rnd() * 3, 0); g.add(r); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI; g.add(new Limb(0.035, 0.03, material('#5a3a28')).span(new THREE.Vector3(Math.cos(a) * 0.26, 0.04, Math.sin(a) * 0.26), new THREE.Vector3(-Math.cos(a) * 0.12, 0.17, -Math.sin(a) * 0.12))); }
  // Each flame is a teardrop: a sphere drawn up to a point. Big red ones behind, small pale ones inside.
  const drop = new THREE.SphereGeometry(0.5, 14, 12), dp = drop.attributes.position;
  for (let i = 0; i < dp.count; i++) { const y = dp.getY(i) + 0.5, k = (1 - y) ** 0.75 * 1.25; dp.setXYZ(i, dp.getX(i) * k, y ** 1.25, dp.getZ(i) * k); }
  const flames = [['#ff4a1a', 0.3, 0.5, 5, 0.12], ['#ff7a1f', 0.25, 0.44, 5, 0.075], ['#ffae35', 0.19, 0.34, 4, 0.045], ['#ffe9a0', 0.13, 0.22, 2, 0.02]].flatMap(([c, w, h, n, out], layer) => {
    const mat = new THREE.MeshBasicMaterial({ color: C(c).multiplyScalar(1.25 + layer * 0.2), fog: false, transparent: true, opacity: 0.86, depthWrite: false });
    return Array.from({ length: n }, (_, i) => { const m = quiet(new THREE.Mesh(drop, mat)), a = (i / n) * 6.283 + layer; m.position.set(Math.cos(a) * out, 0.07, Math.sin(a) * out); m.renderOrder = 2 + layer; g.add(m); return [m, w * (0.8 + rnd() * 0.4), h * (0.7 + rnd() * 0.6), layer * 3 + i * 1.7]; });
  });
  const glow = new THREE.PointLight('#ff9040', 6 * size, 9 * size, 1.5); glow.position.y = 0.55; g.add(glow);
  ctx.moves.push((t) => {
    for (const [m, w, h, i] of flames) { const f = 1 + Math.sin(t * (6 + (i % 4)) + i) * 0.22 + Math.sin(t * 13 + i * 3) * 0.1; m.scale.set(w * (2 - f), h * f, w * (2 - f)); m.rotation.set(Math.sin(t * 5 + i) * 0.1, t * (1 + i * 0.3), Math.cos(t * 6 + i) * 0.1); }
    glow.intensity = (5 + Math.sin(t * 11) * 0.7 + Math.sin(t * 23) * 0.5) * size * (0.5 + ctx.day.now.lamps.value * 0.45);
  });
  g.add(specks({ at: [0, 0, 0], count: 16, color: '#ffb45a', size: 0.018, area: [0.25, 0.1, 0.25], rise: 1.3, life: 3.2, wander: 0.09, opacity: 0.9 }, ctx));
  g.scale.setScalar(size);
  return g;
}
export function lightString(part, ctx) {
  const a = vec(part.from), b = vec(part.to), n = part.count ?? 14, sag = part.sag ?? 0.4, g = new THREE.Group(), colors = part.colors ?? ['#ffcf7a'];
  const at = (k) => a.clone().lerp(b, k).add(new THREE.Vector3(0, -Math.sin(k * Math.PI) * sag, 0)), wire = material('#2c2622');
  const mats = colors.map((c) => new THREE.MeshBasicMaterial({ color: C(c), fog: false }));
  for (let i = 0; i < n; i++) { const k = (i + 0.5) / n; g.add(quiet(ball(part.size ?? 0.055, mats[i % mats.length], at(k).add(new THREE.Vector3(0, -0.045, 0)).toArray()))); if (i < n - 1) g.add(new Limb(0.005, 0.005, wire).span(at(k), at((i + 1.5) / n))); }
  ctx.moves.push((t) => mats.forEach((m, i) => m.color.set(colors[i]).multiplyScalar(1.3 + ctx.day.now.lamps.value * 0.9 + Math.sin(t * 2 + i * 2) * 0.3)));
  return g;
}
export function birds(part, ctx) {
  const g = new THREE.Group(), mat = material(part.color ?? '#3b3a4a'), rnd = random(4), all = [];
  mat.side = THREE.DoubleSide;
  for (let i = 0; i < (part.count ?? 7); i++) {
    const b = new THREE.Group(), wings = [-1, 1].map((s) => { const w = new THREE.Group(), m = quiet(new THREE.Mesh(new THREE.ConeGeometry(0.5, 1, 3), mat)); m.scale.set(0.13, 0.42, 0.03); m.rotation.set(Math.PI / 2, 0, s < 0 ? Math.PI : 0); m.position.z = 0.2 * s; if (s < 0) m.rotation.x = -Math.PI / 2; w.add(m); b.add(w); return [w, s]; });
    b.add(quiet(ball([0.26, 0.07, 0.07], mat)));
    b.scale.setScalar(part.size ?? 1); g.add(b); all.push([b, wings, rnd() * 9, i]);
  }
  const wide = part.wide ?? 14;
  ctx.moves.push((t) => { for (const [b, wings, o, i] of all) { const a = t * 0.12 + i * 0.09; b.position.set(Math.cos(a) * wide * (1 + (i % 3) * 0.08), Math.sin(t * 0.5 + o) * 0.4 + (i % 4) * 0.35, Math.sin(a) * wide * 0.5); b.rotation.y = -a - Math.PI / 2; const f = Math.sin(t * 7 + o) * 0.65 * (Math.sin(t * 0.4 + o) > -0.3 ? 1 : 0.15); for (const [w, s] of wings) w.rotation.x = -f * s; } });
  return g;
}

// Bursts of sparks, again and again: one flies up, opens into a ball of streaks, then
// hangs, falls and fades. Each spark is a sphere stretched along the way it flies.
const RISE = 0.9, BLOOM = 2.6;
export function fireworks(part, ctx) {
  const g = new THREE.Group(), n = Math.round(THREE.MathUtils.clamp(part.count ?? 5, 1, 9)), sparks = 150, colors = part.colors?.length ? part.colors : ['#ff6a5c', '#ffd166', '#7fd8ff', '#c79bff', '#fff0c8', '#8fe59a'], wide = part.wide ?? 46, high = part.high ?? 9, far = part.size ?? 12;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), way = new THREE.Vector3(), size = new THREE.Vector3(), gone = new THREE.Matrix4().makeScale(0, 0, 0);
  const all = Array.from({ length: n }, (_, i) => {
    const mesh = quiet(new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ fog: false }), sparks));
    mesh.frustumCulled = false; g.add(mesh);
    return { mesh, every: 4.4 + (i % 3) * 0.5, off: (i / n) * 4.7 + 1.1, round: null };
  });
  // Every round opens somewhere else, in another colour.
  const renew = (b, i, round) => {
    const rnd = random(i * 131 + round * 17 + 5), color = C(colors[(i + round * 2) % colors.length]);
    Object.assign(b, { round, color, x: ((i + 0.5) / n - 0.5) * wide + (rnd() - 0.5) * 5, y: (rnd() - 0.5) * high, z: (rnd() - 0.5) * 10, r: far * (0.75 + rnd() * 0.45) });
    b.ways = Array.from({ length: sparks }, (_, k) => { const y = 1 - (2 * (k + 0.5)) / sparks, a = k * 2.399963 + rnd(), s = Math.sqrt(1 - y * y), v = 0.86 + rnd() * 0.2; return [Math.cos(a) * s * v, y * v, Math.sin(a) * s * v, rnd()]; });
  };
  ctx.moves.push((t) => all.forEach((b, i) => {
    const time = t + b.off, round = Math.floor(time / b.every), s = time - round * b.every;
    if (round !== b.round) renew(b, i, round);
    const open = s - RISE, k = open / BLOOM;
    b.mesh.visible = k < 1;
    if (k >= 1) return;
    b.mesh.material.color.copy(b.color).multiplyScalar(open < 0 ? 1.8 : 1.7 + 2.4 * Math.exp(-open * 2));
    b.ways.forEach(([x, y, z, late], j) => {
      if (open < 0) { // a short tail on its way up
        if (j > 6) return b.mesh.setMatrixAt(j, gone);
        const p = Math.max(0, s - j * 0.035) / RISE, w = 0.34 * (1 - j / 8);
        return b.mesh.setMatrixAt(j, m.makeScale(w, w * 2.4, w).setPosition(b.x, b.y - (1 - p) ** 2 * 22, b.z));
      }
      const out = b.r * (1 - Math.exp(-open * 2.3)), speed = b.r * 2.3 * Math.exp(-open * 2.3), fall = 0.55 * open * open, end = Math.max(0, 1 - Math.max(0, k - 0.5 - late * 0.2) / 0.32), glint = k > 0.55 ? 0.65 + 0.35 * Math.sin(t * 24 + late * 40) : 1, w = 0.3 * end * glint;
      way.set(x * speed, y * speed - 1.1 * open, z * speed); at.set(b.x + x * out, b.y + y * out - fall, b.z + z * out);
      const l = way.length(); q.setFromUnitVectors(up, way.normalize());
      b.mesh.setMatrixAt(j, m.compose(at, q, size.set(w, w + Math.max(Math.min(l * 0.18, 3.6), 1.1) * end, w)));
    });
    b.mesh.instanceMatrix.needsUpdate = true;
  }));
  return g;
}

// Little spheres that rise and fade, for steam or dust in the light.
export function specks(part, ctx) {
  const rnd = random(part.seed ?? 1), count = part.count ?? 20, area = part.area ?? [1, 1, 1];
  const mat = new THREE.MeshBasicMaterial({ color: part.color ?? '#fff4e6', transparent: true, opacity: part.opacity ?? 0.3, depthWrite: false });
  const mesh = quiet(new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 10, 8), mat, count));
  mesh.frustumCulled = false;
  const list = Array.from({ length: count }, () => [rnd(), rnd(), rnd(), rnd()]), m = new THREE.Matrix4();
  ctx.moves.push((t) => {
    list.forEach(([a, b, c, d], i) => {
      const life = (t / (part.life ?? 4) + d) % 1, s = (part.size ?? 0.02) * (0.5 + a) * Math.sin(life * Math.PI), w = part.wander ?? 0.02;
      mesh.setMatrixAt(i, m.makeScale(s, s, s).setPosition((a - 0.5) * area[0] + Math.sin(t * 0.7 + b * 9) * w, (b - 0.5) * area[1] + life * (part.rise ?? 0.2), (c - 0.5) * area[2] + Math.cos(t * 0.6 + a * 9) * w));
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return mesh;
}

// An A-frame tent with its doorway at z = 0 and its inside running toward +z.
export function tent(part, ctx) {
  const { half = 1.95, high = 2.4, deep = 3.9 } = part, open = part.open ?? { half: half * 0.88, high: high * 0.92 }, color = part.color ?? '#e08a3c', edge = part.trim ?? '#a9562a';
  const g = new THREE.Group(), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const cloth = new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.1 });
  ctx.day.watchers.push((u) => { cloth.emissiveIntensity = u.cloth.value; });
  const trim = new THREE.MeshStandardMaterial({ color: edge, roughness: 1, side: THREE.DoubleSide }), pole = material('#cfc6b8', 'metal');
  const slope = Math.hypot(half, high), lean = Math.atan2(half, high);
  for (const s of [-1, 1]) {
    // Each side is a grid that sags a little between the poles, like real cloth.
    const geo = new THREE.PlaneGeometry(deep, slope, 40, 18), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) / deep + 0.5, v = p.getY(i) / slope + 0.5; p.setZ(i, -s * (Math.sin(u * Math.PI * 3) ** 2 * Math.sin(v * Math.PI) * 0.045 + Math.sin(u * 31 + v * 9) * 0.004)); }
    geo.computeVertexNormals();
    const side = new THREE.Mesh(geo, cloth);
    side.rotation.set(0, Math.PI / 2, 0);
    const wrap = new THREE.Group(); wrap.add(side); wrap.rotation.z = s * lean; wrap.position.set((s * half) / 2, high / 2, deep / 2);
    g.add(wrap);
    for (const z of [deep / 3, (deep * 2) / 3]) g.add(new Limb(0.014, 0.014, trim).span(V(s * half, 0, z), V(0, high, z)));
    const a = V(s * (open.half + 0.02), 0.05, 0.05), b = V(0, open.high + 0.03, 0.05), n = 9;
    for (let i = 0; i < n; i++) { const r = (k) => lerp(0.082, 0.03, k) * (1 + Math.sin(k * 26) * 0.07); g.add(new Limb(r(i / n), r((i + 1) / n), cloth).span(a.clone().lerp(b, i / n), a.clone().lerp(b, (i + 1) / n))); }
    for (const k of [0.24, 0.58]) { const tie = new THREE.Mesh(new THREE.TorusGeometry(0.083 - 0.05 * k, 0.012, 10, 24), trim); tie.position.lerpVectors(a, b, k); tie.quaternion.setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize()); g.add(tie); }
  }
  const outline = (pts) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  g.add(new THREE.Mesh(new THREE.ShapeGeometry(outline([[-half - 0.05, 0], [0, high + 0.05], [half + 0.05, 0], [open.half, 0], [0, open.high], [-open.half, 0]])), cloth));
  const back = new THREE.Mesh(new THREE.ShapeGeometry(outline([[-half, 0], [half, 0], [0, high]])), cloth); back.position.z = deep; g.add(back);
  g.add(new Limb(0.018, 0.018, pole).span(V(0, high - 0.03, -0.05), V(0, high - 0.03, deep)));
  const floor = new THREE.Mesh(GEO.box, material(part.floor ?? '#5d4a4a')); floor.scale.set(half * 2 + 0.24, 0.02, deep + 0.05); floor.position.set(0, -0.01, deep / 2); g.add(floor);
  return g;
}
