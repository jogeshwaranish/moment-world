// The time of day. Every colour that depends on the light lives here, so the
// whole world can slide smoothly from one time to another.
import * as THREE from 'three';
import { random, rad } from './shapes.js';

export const TIMES = {
  sunrise: { skin: 0.26, high: '#3b559f', mid: '#b181bd', low: '#ffa869', glow: '#ff9a55', disc: '#fff0cf', sun: '#ffc188', sunPower: 4.2, skyLight: '#b3bdf0', groundLight: '#b5764c', skyPower: 1.45, fog: '#e8a99a', snowSun: '#ffab96', snowShade: '#6f78bd', rockSun: '#94606f', rockShade: '#3d4077', cloudLight: '#ffd2b8', cloudShade: '#8f82c4', stars: 0.05, lamps: 1, cloth: 0.1, height: 5, lightHeight: 16 },
  day: { skin: 0.14, high: '#2a6cc4', mid: '#74afe8', low: '#d3e9f6', glow: '#fff1c4', disc: '#ffffff', sun: '#fff1d6', sunPower: 2.9, skyLight: '#cfe3ff', groundLight: '#b99a78', skyPower: 1.35, fog: '#b9d4ec', snowSun: '#e9ebf2', snowShade: '#93b0e2', rockSun: '#a0958e', rockShade: '#566382', cloudLight: '#e8edf6', cloudShade: '#a3b9dd', stars: 0, lamps: 0.35, cloth: 0.2, height: 40, lightHeight: 44 },
  sunset: { skin: 0.26, high: '#35387f', mid: '#d86f86', low: '#ffae48', glow: '#ff7429', disc: '#ffe2ae', sun: '#ff9650', sunPower: 4.5, skyLight: '#ae95cf', groundLight: '#b8623a', skyPower: 1.3, fog: '#e58569', snowSun: '#ff8d69', snowShade: '#6458a8', rockSun: '#a04d57', rockShade: '#392d63', cloudLight: '#ffab84', cloudShade: '#8357a2', stars: 0.12, lamps: 1.15, cloth: 0.1, height: 4.5, lightHeight: 14 },
  night: { skin: 0.4, high: '#040820', mid: '#0d1b46', low: '#27407c', glow: '#5f86d8', disc: '#eef3ff', sun: '#a9c4ff', sunPower: 1.7, skyLight: '#5f79c8', groundLight: '#4a3238', skyPower: 0.8, fog: '#1b2c5e', snowSun: '#a3bcf5', snowShade: '#2a3c7c', rockSun: '#46568f', rockShade: '#141d46', cloudLight: '#6f86c8', cloudShade: '#202c60', stars: 1, lamps: 2.5, cloth: 0.02, height: 10, lightHeight: 24 },
};
const NUMBERS = ['skin', 'sunPower', 'skyPower', 'stars', 'lamps', 'cloth', 'height', 'lightHeight'];

export class Daylight {
  constructor(light = {}) {
    this.light = light;
    this.now = {};
    for (const [k, v] of Object.entries(TIMES[light.time] ?? TIMES.day)) this.now[k] = NUMBERS.includes(k) ? { value: v } : { value: new THREE.Color(v) };
    this.now.sunDir = { value: new THREE.Vector3() };
    this.now.lightDir = { value: new THREE.Vector3() };
    this.now.aurora = { value: 0 };
    this.now.clock = { value: 0 };
    this.time = light.time ?? 'day';
    this.angle = { value: this.angleFor(this.time) };
    this.wantAurora = !!light.aurora;
    this.watchers = [];
    this.settle();
  }
  angleFor(time) { const a = this.light.sunAngle ?? 25; return time === 'sunset' ? -a : time === 'night' ? this.light.moonAngle ?? a * 0.4 : a; }
  set(time, seconds = 3) {
    if (!TIMES[time]) return;
    this.time = time;
    this.from = Object.fromEntries(Object.entries(this.now).filter(([k]) => k in TIMES[time]).map(([k, u]) => [k, u.value.clone?.() ?? u.value]));
    this.fromAngle = this.angle.value; this.fromAurora = this.now.aurora.value;
    this.k = seconds ? 0 : 1; this.seconds = seconds || 1;
    if (!seconds) this.step(1);
  }
  get auroraTarget() { return this.time === 'night' && this.wantAurora ? 1 : 0; }
  step(dt) {
    if (this.k === undefined) return;
    this.k = Math.min(1, this.k + dt / this.seconds);
    const e = this.k * this.k * (3 - 2 * this.k), to = TIMES[this.time];
    for (const [k, was] of Object.entries(this.from)) {
      if (NUMBERS.includes(k)) this.now[k].value = THREE.MathUtils.lerp(was, to[k], e);
      else this.now[k].value.copy(was).lerp(new THREE.Color(to[k]), e);
    }
    this.angle.value = THREE.MathUtils.lerp(this.fromAngle, this.angleFor(this.time), e);
    this.now.aurora.value = THREE.MathUtils.lerp(this.fromAurora, this.auroraTarget, e);
    this.settle();
    if (this.k === 1) this.k = undefined;
  }
  settle() {
    const at = (out, height) => { const a = rad(this.angle.value), h = rad(height); out.set(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)); };
    at(this.now.sunDir.value, this.now.height.value);
    at(this.now.lightDir.value, this.now.lightHeight.value);
    for (const f of this.watchers) f(this.now);
  }
}

const NOISE = `
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }`;

export function makeSky(day) {
  const u = day.now;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { high: u.high, mid: u.mid, low: u.low, glow: u.glow, disc: u.disc, sunDir: u.sunDir, aurora: u.aurora, clock: u.clock, stars: u.stars },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 high, mid, low, glow, disc, sunDir; uniform float aurora, clock, stars; ${NOISE}
      void main(){
        vec3 v = normalize(d);
        vec3 c = mix(low, mid, smoothstep(-0.03, 0.18, v.y));
        c = mix(c, high, smoothstep(0.12, 0.55, v.y));
        float a = max(dot(v, sunDir), 0.0);
        c += glow * (pow(a, 26.0) * 0.32 + pow(a, 240.0) * 0.45);
        c = mix(c, disc * 3.2, smoothstep(0.99968, 0.99976, a));
        // A pale band of distant stars.
        float band = exp(-pow(dot(v, normalize(vec3(0.55, 0.6, 0.5))) * 3.6, 2.0));
        c += stars * band * smoothstep(0.02, 0.4, v.y) * vec3(0.10, 0.12, 0.22) * (0.4 + noise(v.xz * 7.0 + v.y * 5.0) + 0.6 * noise(v.xy * 17.0));
        // Northern lights: tall curtains sampled at many heights and added together.
        if (aurora > 0.01 && v.y > 0.02) {
          vec3 sum = vec3(0.0);
          for (int i = 0; i < 22; i++) {
            float h = float(i) / 21.0;
            vec2 p = v.xz / (v.y + 0.16) * (1.0 + h * 0.42);
            float w = noise(p * 0.8 + vec2(clock * 0.03, 2.0)) * 2.4 + noise(p * 2.1 - clock * 0.05) * 0.5;
            float line = pow(max(0.0, 1.0 - abs(fract(p.x * 0.34 + w * 0.5) - 0.5) * 3.4), 3.0);
            float rays = 0.45 + 0.75 * noise(vec2(p.x * 9.0 + w * 3.0, clock * 0.25));
            vec3 tint = mix(vec3(0.12, 1.0, 0.52), vec3(0.5, 0.22, 0.95), smoothstep(0.25, 0.95, h));
            sum += tint * line * rays * (1.0 - h) * 0.105;
          }
          c += sum * aurora * smoothstep(0.03, 0.2, v.y) * smoothstep(0.98, 0.45, v.y);
        }
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  dome.renderOrder = -2;
  dome.userData.shadow = false;

  const rnd = random(77), n = 2600, pos = new Float32Array(n * 3), size = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const y = Math.pow(rnd(), 1.15) * 0.98 + 0.01, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r * 380, y * 380, Math.sin(a) * r * 380], i * 3);
    size[i] = 0.9 + Math.pow(rnd(), 9) * 4.2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const stars = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { stars: u.stars, clock: u.clock, ratio: { value: 1 } },
    vertexShader: `attribute float size; uniform float clock, ratio; varying float k;
      void main(){ k = 0.62 + 0.38 * sin(clock * (1.0 + fract(size * 7.3) * 2.2) + position.x); gl_PointSize = size * 1.5 * ratio; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: 'uniform float stars; varying float k; void main(){ float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.92, 0.95, 1.0) * k * stars * 1.6, smoothstep(0.5, 0.12, r)); }',
  }));
  stars.renderOrder = -1;
  stars.frustumCulled = false;
  const group = new THREE.Group();
  group.add(dome, stars);
  group.stars = stars;
  return group;
}

// ---------- Weather ----------
const FALL = {
  snow: { count: 900, shape: () => new THREE.SphereGeometry(0.5, 6, 5), size: [0.018, 0.045], speed: 0.65, sway: 0.35, color: '#ffffff', glow: 0.55 },
  rain: { count: 1300, shape: () => new THREE.CylinderGeometry(0.12, 0.12, 26, 4), size: [0.011, 0.016], speed: 8.5, sway: 0, color: '#b9cdea', glow: 0.5, opacity: 0.5 },
  petals: { count: 260, shape: () => new THREE.SphereGeometry(0.5, 6, 4).scale(1, 0.18, 0.62), size: [0.035, 0.065], speed: 0.38, sway: 0.7, color: '#ffc4d6', glow: 0.4, tumble: 1 },
  leaves: { count: 180, shape: () => new THREE.SphereGeometry(0.5, 5, 3).scale(1, 0.12, 0.55), size: [0.05, 0.1], speed: 0.5, sway: 0.8, color: '#e08a35', glow: 0.3, tumble: 1 },
  fireflies: { count: 70, shape: () => new THREE.SphereGeometry(0.5, 8, 6), size: [0.02, 0.034], speed: 0, sway: 0.7, color: '#ffe680', glow: 3.2, blink: 1 },
  embers: { count: 90, shape: () => new THREE.SphereGeometry(0.5, 5, 4), size: [0.008, 0.02], speed: -0.5, sway: 0.4, color: '#ff8c3a', glow: 3, blink: 1 },
};
export const WEATHER = ['clear', 'snow', 'rain', 'mist', 'petals', 'leaves', 'fireflies', 'embers'];

export function makeWeather(kind, area, tint) {
  const f = FALL[kind];
  if (!f) return null;
  const { from, to } = area;
  const wide = to.map((v, i) => v - from[i]);
  const room = Math.min(1.4, Math.max(0.35, (wide[0] * wide[2]) / 220));
  const count = Math.round(f.count * room), rnd = random(3);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(f.color), transparent: !!f.opacity || !!f.blink, opacity: f.opacity ?? 1, fog: !f.blink });
  const mesh = new THREE.InstancedMesh(f.shape(), mat, count);
  mesh.frustumCulled = false;
  mesh.userData.shadow = false;
  const list = Array.from({ length: count }, () => [rnd(), rnd(), rnd(), rnd()]);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const wrap = (v) => ((v % 1) + 1) % 1;
  mesh.move = (t) => {
    // Falling things catch the light of the sky, so night snow isn't pure white.
    if (!f.blink) mat.color.set(f.color).multiply(tint.value).multiplyScalar(f.glow * 1.9);
    else mat.color.set(f.color).multiplyScalar(f.glow);
    list.forEach(([a, b, c, d], i) => {
      const y = wrap(b - (t * f.speed * (0.7 + d * 0.6)) / wide[1]);
      p.set(from[0] + wrap(a + (t * 0.012 * f.sway)) * wide[0] + Math.sin(t * (0.5 + d) + c * 40) * f.sway * 0.35, from[1] + y * wide[1] + (f.speed ? 0 : Math.sin(t * 0.6 + a * 30) * 0.3), from[2] + c * wide[2] + Math.cos(t * (0.4 + d * 0.7) + a * 40) * f.sway * 0.35);
      const pulse = f.blink ? Math.max(0, Math.sin(t * (0.8 + d * 1.6) + a * 50)) : 1;
      const size = THREE.MathUtils.lerp(f.size[0], f.size[1], d) * pulse;
      if (f.tumble) q.setFromEuler(e.set(t * (0.6 + d) + a * 9, t * 0.7 + b * 9, t * (0.4 + a)));
      mesh.setMatrixAt(i, m.compose(p, q, s.setScalar(size)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  return mesh;
}
