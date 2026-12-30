// Shows one moment: builds it, lights it, moves the camera, and takes changes
// like a new time of day without starting over.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildPart, SHARED } from './shapes.js';
import { KINDS } from './kinds.js';
import { ContactShade } from './contact.js';
import { Daylight, makeSky, makeWeather } from './sky.js';

const clamp = THREE.MathUtils.clamp, rad = THREE.MathUtils.degToRad, V = (a) => new THREE.Vector3(...a);
const DARK = { at: [0, -60, 0], power: 0 }, dispose = (g) => g.traverse((o) => { if (o.geometry && !SHARED.has(o.geometry)) o.geometry.dispose(); for (const m of [o.material ?? []].flat()) m.dispose(); });
// The same thing somewhere else, which can glide there. Things that move by themselves are built again.
const bare = ({ at, turn, ...rest }) => JSON.stringify(rest), sameThing = (a, b) => !a.move && !a.walkTo && bare(a) === bare(b);
const ease = (k) => k * k * k * (k * (k * 6 - 15) + 10);

export class World {
  constructor(canvas) {
    this.canvas = canvas;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.88;
    this.scene = new THREE.Scene();
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 900);
    this.quality = 'high';
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.shade = new ContactShade(this.camera);
    this.composer.addPass(this.shade);
    // Caps very bright spots, so sun on water glitters instead of flooding the picture.
    this.composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 u; uniform sampler2D tDiffuse; void main(){ vec4 c = texture2D(tDiffuse, u); float m = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c.rgb * min(1.0, 3.2 / max(m, 0.001)), 1.0); }' }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.28, 0.75, 1.25);
    this.composer.addPass(this.bloom);
    this.finish = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, clock: { value: 0 }, dark: { value: 0 } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 u; uniform sampler2D tDiffuse; uniform float clock, dark;
        void main(){ vec4 c = texture2D(tDiffuse, u); vec2 p = (u - 0.5) * vec2(1.0, 0.9); c.rgb *= 1.0 - smoothstep(0.32, 0.86, length(p)) * 0.42;
          float n = fract(sin(dot(u * 917.0 + fract(clock), vec2(12.9898, 78.233))) * 43758.5453); c.rgb *= 1.0 + (n - 0.5) * 0.035; c.rgb *= 1.0 - dark; gl_FragColor = c; }`,
    });
    this.composer.addPass(this.finish);
    this.composer.addPass(new OutputPass());
    this.want = { side: 0, up: 0, near: 1 };
    this.now = { side: 0, up: 0, near: 1 };
    this.t = 0;
    this.listen();
    addEventListener('resize', () => this.resize());
  }

  load(moment, choices) {
    this.open(moment, choices);
    // The ground goes first, so scattered trees and grass know how high it is.
    for (const part of [...moment.parts].sort((a, b) => (b.kind === 'ground') - (a.kind === 'ground'))) this.add(part);
    this.prepare();
    this.frame(0);
  }
  // Has the graphics card get every material ready at once. The first picture would
  // otherwise wait for one after another.
  prepare() {
    const r = this.renderer;
    r.setRenderTarget(this.composer.readBuffer); // they differ when drawn straight to the screen
    r.compile(this.scene, this.camera);
    r.setRenderTarget(null);
  }
  // An empty world with the right sky, light and camera, ready for parts.
  // `growing`: it is still being made, so lamps and people may come later.
  open(moment, { me = {}, time, weather, aurora, growing } = {}) {
    this.clear();
    this.moment = moment;
    this.problems = [];
    this.placed = new Map();
    const stage = (this.stage = new THREE.Group());
    this.scene.add(stage);
    const light = { ...moment.light, ...(time && { time }), ...(aurora !== undefined && { aurora }) };
    const day = (this.day = new Daylight(light));
    const haze = (this.haze = moment.light?.haze ?? [60, 420]);
    const fogRange = (this.fogRange = { near: { value: haze[0] }, far: { value: haze[1] } });
    this.scene.fog = new THREE.Fog('#ffffff', ...haze);
    this.ctx = { named: {}, moves: [], mine: [], me, breath: 4.8, build: buildPart, kinds: KINDS, day, fogRange };
    this.sky = makeSky(day);
    stage.add(this.sky);

    const key = (this.key = new THREE.DirectionalLight('#fff', 1)), focus = (this.focus = new THREE.Vector3());
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { near: 0.5, far: 40 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.025; key.shadow.radius = 4;
    const fill = new THREE.HemisphereLight('#fff', '#fff', 1);
    stage.add(key, key.target, fill);
    // A lamp that turns up later makes everything stutter once, so a growing world has all four from the start.
    this.lamps = Array.from({ length: growing ? 4 : Math.min(moment.light?.lamps?.length ?? 0, 4) }, () => { const p = new THREE.PointLight('#fff', 0, 6, 1.6); stage.add(p); return [p, DARK]; });
    this.lightUp(moment.light ?? {});
    day.watchers.push((u) => {
      key.color.copy(u.sun.value); key.intensity = u.sunPower.value; key.position.copy(focus).addScaledVector(u.lightDir.value, 18);
      fill.color.copy(u.skyLight.value); fill.groundColor.copy(u.groundLight.value); fill.intensity = u.skyPower.value;
      this.scene.fog.color.copy(u.fog.value);
      this.scene.environmentIntensity = 0.06 + u.skyPower.value * 0.07;
    });
    day.set(light.time ?? 'day', 0);
    this.setWeather(weather ?? moment.weather?.kind ?? 'clear', true);
    Object.assign(this.want, { side: 0, up: 0, near: 1 }); Object.assign(this.now, this.want);
    this.growing = growing; this.goal = null;
    this.story = this.blend = null; this.finish.uniforms.dark.value = 0; this.t = 0;
    this.resize();
  }
  // One part that can't be built is left out and noted; the rest still shows.
  add(part, pop) {
    const old = pop && this.placed.get(part.name);
    if (old && sameThing(old.part, part)) return this.slide(old, part);
    let o;
    try { o = buildPart(part, this.ctx); } catch (e) { this.problems.push(`${part.name ?? part.kind ?? part.shape}: ${e.message}`); return; }
    this.day.settle();
    if (old) this.remove(part.name);
    if (!pop || old) { this.stage.add(o); this.placed.set(part.name, { part, o, top: o }); return; }
    // While a world is being made, each new part springs up where it belongs.
    const holder = new THREE.Group(), at = V(part.at ?? [0, 0, 0]), from = this.t;
    holder.add(o); holder.scale.setScalar(0.001); this.stage.add(holder); this.placed.set(part.name, { part, o, top: holder });
    this.ctx.moves.push((t) => {
      const k = clamp((t - from) / 0.9, 0.001, 1), e = 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;
      holder.scale.set(e, e, e); holder.position.copy(at).multiplyScalar(1 - e);
    });
  }
  // Something that has to make room for what came later glides to its new spot.
  slide(old, part) {
    const { o } = old, at = o.position.clone(), turn = o.quaternion.clone(), to = V(part.at ?? [0, 0, 0]), way = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(part.turn ?? [0, 0, 0]).map(rad))), from = this.t, mine = (old.sliding = {});
    old.part = part;
    this.ctx.moves.push((t) => { if (old.sliding !== mine) return; const k = clamp((t - from) / 1.1, 0, 1), e = ease(k); o.position.lerpVectors(at, to, e); o.quaternion.slerpQuaternions(turn, way, e); if (k === 1) old.sliding = null; });
  }
  remove(name) {
    const old = this.placed.get(name);
    if (!old) return;
    this.placed.delete(name); old.top.removeFromParent(); dispose(old.top);
  }
  lightUp(light) {
    const reach = light.shadowSize ?? 6, c = this.key.shadow.camera;
    this.focus.set(...(light.focus ?? [0, 0.3, 0])); this.key.target.position.copy(this.focus);
    Object.assign(c, { left: -reach, right: reach, top: reach, bottom: -reach }); c.updateProjectionMatrix();
    this.lamps.forEach((pair, i) => { const [p] = pair, l = (pair[1] = light.lamps?.[i] ?? DARK); p.color.set(l.color ?? '#ffb060'); p.distance = l.reach ?? 6; p.position.set(...l.at); });
  }
  // The view and the lamps, once more of the world is known.
  aim({ camera, light, weather }) {
    const { weather: was } = this.moment;
    this.moment = { ...this.moment, camera, light, weather };
    this.lightUp(light); this.day.settle();
    if (JSON.stringify(was) !== JSON.stringify(weather)) this.setWeather(weather?.kind ?? 'clear', true);
    this.settleCamera();
  }
  clear() {
    if (!this.stage) return;
    this.scene.remove(this.stage);
    dispose(this.stage);
    this.stage = this.falling = null;
  }

  setTime(time) { this.day.set(time, 3.2); }
  setAurora(on) { this.day.wantAurora = on; this.day.set(this.day.time, 1.8); }
  setWeather(kind, now) {
    if (this.falling) { this.stage.remove(this.falling); this.falling.geometry.dispose(); this.falling.material.dispose(); this.falling = null; }
    this.weather = kind;
    const area = this.moment.weather?.area ?? { from: [-11, 0, -16], to: [11, 9, 6] };
    this.falling = makeWeather(kind, area, this.day.now.cloudLight);
    if (this.falling) this.stage.add(this.falling);
    this.mist = { from: now ? undefined : this.fogRange.far.value, to: kind === 'mist' ? Math.min(this.haze[1], 60) : ['snow', 'rain'].includes(kind) ? this.haze[1] * 0.72 : this.haze[1] };
    if (now) this.fogRange.far.value = this.mist.to;
  }
  setMine(what, value) { for (const m of this.ctx.mine) m[what]?.(value); }
  setQuality(q) { this.quality = q; this.shade.enabled = q === 'high'; this.resize(); }

  resize() {
    const w = innerWidth, h = innerHeight, ratio = Math.min(devicePixelRatio, this.quality === 'high' ? 1.75 : 1) * (this.quality === 'low' ? 0.8 : 1);
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio); this.composer.setSize(w, h);
    if (this.sky) this.sky.stars.material.uniforms.ratio.value = ratio;
    this.camera.aspect = w / h;
    this.settleCamera();
  }
  settleCamera() {
    // A tall phone screen can have its own best spot.
    if (this.moment) { const tall = innerWidth / innerHeight < 0.8 && this.moment.camera.tall, c = { ...this.moment.camera, ...tall }; this.home = tall?.wide ? tall.wide / 1.3 : c.view ?? 50; this.look = V(c.look); this.start = new THREE.Spherical().setFromVector3(V(c.at).sub(this.look)); }
  }
  // On a tall phone screen, widen the view so the scene still fits.
  lens(view) {
    const across = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(Math.min(view * 1.3, 60)) / 2) / this.camera.aspect);
    this.camera.fov = clamp(THREE.MathUtils.radToDeg(across), view, 98);
    this.camera.updateProjectionMatrix();
  }

  // ---------- the camera ----------
  limit() {
    const f = this.moment?.camera.freedom ?? {}, w = this.want;
    w.side = clamp(w.side, -(f.side ?? 0.7), f.side ?? 0.7); w.up = clamp(w.up, -(f.up ?? 0.3), f.down ?? 0.16); w.near = clamp(w.near, f.near ?? 0.45, f.far ?? 1.15);
  }
  listen() {
    const c = this.canvas, touches = new Map();
    let pinch = 0;
    const used = () => { if (this.story) this.endStory(true); this.onLook?.(); };
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
    c.addEventListener('pointermove', (e) => {
      const last = touches.get(e.pointerId);
      if (!last) return;
      if (touches.size === 1 && Math.hypot(e.clientX - last[0], e.clientY - last[1]) > 0) { this.want.side -= ((e.clientX - last[0]) / innerWidth) * 1.4; this.want.up -= ((e.clientY - last[1]) / innerHeight) * 0.8; used(); }
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 2) { const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.want.near *= pinch / d; pinch = d; used(); }
      this.limit();
    });
    for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, (e) => { touches.delete(e.pointerId); pinch = 0; });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.want.near *= 1 + e.deltaY * 0.0008; this.limit(); used(); }, { passive: false });
    c.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: ['side', -0.08], ArrowRight: ['side', 0.08], ArrowUp: ['up', -0.05], ArrowDown: ['up', 0.05], '+': ['near', -0.08], '=': ['near', -0.08], '-': ['near', 0.08] }[e.key];
      if (!step) return;
      this.want[step[0]] += step[1]; this.limit(); used(); e.preventDefault();
    });
  }
  keepInside(at) {
    const room = this.moment.camera.room;
    if (!room) { at.y = Math.max(at.y, 0.25); return; }
    const gap = room.gap ?? 0.22;
    if (room.high && room.half) {
      at.y = clamp(at.y, 0.3, room.high * 0.7);
      const side = room.half * (1 - at.y / room.high) - gap;
      if (at.z > 0) at.x = clamp(at.x, -side, side);
      at.z = Math.min(at.z, room.deep - gap);
    } else if (room.from) at.set(...['x', 'y', 'z'].map((a, i) => clamp(at[a], room.from[i], room.to[i])));
  }
  freeLook(t) {
    for (const k in this.now) this.now[k] += (this.want[k] - this.now[k]) * 0.08;
    const drift = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1, n = this.now;
    const s = new THREE.Spherical(this.start.radius * n.near, clamp(this.start.phi + n.up + Math.sin(t * 0.21) * 0.008 * drift, 0.1, 3), this.start.theta + n.side + Math.sin(t * 0.16) * 0.02 * drift);
    const at = new THREE.Vector3().setFromSpherical(s).add(this.look);
    this.keepInside(at);
    return { at, look: this.look.clone(), view: this.home };
  }
  // The story: a list of camera moves with the user's words over them, ending in the free view.
  playStory({ seconds } = {}) {
    const shots = this.moment.shots ?? [];
    if (!shots.length) return false;
    const total = shots.reduce((n, s) => n + s.seconds, 0), stretch = seconds ? Math.max(seconds / total, 0.6) : 1;
    Object.assign(this.want, { side: 0, up: 0, near: 1 }); Object.assign(this.now, this.want);
    this.story = { shots: shots.map((s) => ({ ...s, seconds: s.seconds * stretch })), t: 0, total: total * stretch, line: -1 };
    this.t = 0;
    return true;
  }
  endStory(skipped) {
    if (!this.story) return;
    if (skipped) this.blend = { from: this.view, t: 0, seconds: 1.2 };
    this.story = null; this.finish.uniforms.dark.value = 0;
    this.onWords?.(''); this.onStoryEnd?.();
  }
  storyView(t, dt) {
    const st = this.story;
    st.t += dt;
    let at = 0, i = 0;
    while (i < st.shots.length - 1 && st.t > at + st.shots[i].seconds) at += st.shots[i++].seconds;
    const s = st.shots[i], k = clamp((st.t - at) / s.seconds, 0, 1);
    if (i !== st.line) { st.line = i; this.onWords?.(s.words ?? ''); }
    const home = this.freeLook(t), last = i === st.shots.length - 1;
    const a = { at: V(s.at), look: V(s.look), view: s.view ?? home.view };
    const b = last ? home : { at: V(s.toAt ?? s.at), look: V(s.toLook ?? s.look), view: s.toView ?? s.view ?? home.view };
    const e = s.steady ? k : ease(k);
    // Each new shot starts with a short fade unless it carries on from the one before.
    const fade = s.glide ? 0 : 1 - clamp((st.t - at) / (i ? 0.7 : 1.6), 0, 1), out = !last && !st.shots[i + 1].glide ? clamp(1 - (at + s.seconds - st.t) / 0.5, 0, 1) : 0;
    this.finish.uniforms.dark.value = Math.max(fade, out);
    const view = { at: a.at.lerp(b.at, e), look: a.look.lerp(b.look, e), view: THREE.MathUtils.lerp(a.view, b.view, e) };
    if (s.over) view.at.y += Math.sin(e * Math.PI) * s.over;
    if (st.t >= st.total) this.endStory(false);
    return view;
  }

  frame(dt) {
    this.t += dt;
    const t = this.t;
    this.day.now.clock.value = t;
    this.day.step(dt);
    if (this.mist?.from !== undefined) { this.fogRange.far.value += (this.mist.to - this.fogRange.far.value) * Math.min(1, dt * 1.4); }
    this.scene.fog.far = this.fogRange.far.value;
    this.scene.fog.near = this.fogRange.near.value = Math.min(this.haze[0], this.fogRange.far.value * 0.2);
    for (const move of this.ctx.moves) move(t);
    this.falling?.move(t);
    for (const [p, l] of this.lamps) p.intensity = (l.power ?? 2) * (l.steady ? 0.6 + this.day.now.lamps.value * 0.4 : this.day.now.lamps.value) * (1 + Math.sin(t * 7.3) * 0.025 + Math.sin(t * 3.1) * 0.035);
    let view = this.story ? this.storyView(t, dt) : this.freeLook(t);
    if (this.blend) {
      const b = this.blend; b.t += dt;
      const e = ease(clamp(b.t / b.seconds, 0, 1));
      view = { at: b.from.at.clone().lerp(view.at, e), look: b.from.look.clone().lerp(view.look, e), view: THREE.MathUtils.lerp(b.from.view, view.view, e) };
      if (b.t >= b.seconds) this.blend = null;
    }
    // In a growing world the best spot keeps changing, so the camera drifts after it.
    if (this.growing && this.view) {
      const k = 1 - Math.exp(-dt * 2.6), near = (a, b) => ({ at: a.at.clone().lerp(b.at, k), look: a.look.clone().lerp(b.look, k), view: THREE.MathUtils.lerp(a.view, b.view, k) });
      this.goal = near(this.goal ?? view, view); view = near(this.t > dt ? this.view : view, this.goal);
    }
    this.view = view;
    this.camera.position.copy(view.at); this.camera.lookAt(view.look); this.lens(view.view);
    this.sky.position.copy(view.at);
    this.finish.uniforms.clock.value = t;
    this.composer.render();
  }
  run() {
    let last = performance.now(), slow = 0, n = 0;
    this.renderer.setAnimationLoop(() => {
      const now = performance.now(), dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (this.paused || !this.moment) return;
      this.frame(dt);
      // If this computer can't keep up, quietly drop the costliest effect.
      if (this.autoQuality !== false && document.visibilityState === 'visible') { n++; if (dt > 0.03) slow++; if (n === 150) { if (slow > 75 && this.quality !== 'low') { this.setQuality(this.quality === 'high' ? 'smooth' : 'low'); this.onQuality?.(this.quality); } n = slow = 0; } }
    });
  }
  stop() { this.renderer.setAnimationLoop(null); }
  // A small picture of the current view, or of a given one.
  picture(width = 960, view) {
    if (view) { this.camera.position.copy(view.at); this.camera.lookAt(view.look); this.lens(view.view); this.sky.position.copy(view.at); this.composer.render(); } else this.frame(0);
    const c = document.createElement('canvas'), s = this.canvas;
    c.width = width; c.height = Math.round((width * s.height) / s.width);
    c.getContext('2d').drawImage(s, 0, 0, c.width, c.height);
    return c;
  }
  // The main view and the middle of every story shot, for Claude to look over.
  portrait(width) { const dark = this.finish.uniforms.dark; const was = dark.value; dark.value = 0; const c = this.picture(width, this.freeLook(this.t)); dark.value = was; return c; }
  pictures() {
    this.t = Math.max(this.t, 3); this.frame(0);
    const home = this.freeLook(this.t), shots = (this.moment.shots ?? []).slice(0, 6);
    const views = [home, ...shots.map((s, i) => { const last = i === shots.length - 1, mix = (a, b) => V(a).lerp(b, 0.5); return { at: last ? V(s.at) : mix(s.at, V(s.toAt ?? s.at)), look: last ? V(s.look) : mix(s.look, V(s.toLook ?? s.look)), view: s.view ?? home.view }; })];
    return views.map((v, i) => this.picture(i ? 768 : 1152, v).toDataURL('image/jpeg', 0.82));
  }
}
