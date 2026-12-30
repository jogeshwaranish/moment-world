// Makes sure a moment file can really be shown before it reaches the screen:
// first its form, then by building every part, without drawing anything.
import * as THREE from 'three';
import { KINDS } from '../src/kinds.js';
import { buildPart, GEO } from '../src/shapes.js';
import { TIMES, WEATHER, Daylight } from '../src/sky.js';
import { MOODS } from '../src/sound.js';
import { tidy, HEX } from './tidy.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 5000;
const point = (v) => Array.isArray(v) && v.length === 3 && v.every(num);
const LIMITS = { count: 4000, list: 400, balls: 60 };

// When a model can't get it right, keep everything that works.
export function rescue(m) {
  if (!Array.isArray(m?.parts)) return null;
  m = structuredClone(m);
  m.title = typeof m.title === 'string' ? m.title : 'My moment'; m.feeling = typeof m.feeling === 'string' ? m.feeling : '';
  if (!TIMES[m.light?.time]) m.light = { ...(m.light && typeof m.light === 'object' ? m.light : {}), time: 'sunset' };
  for (const k of ['haze', 'focus', 'lamps']) if (m.light[k] !== undefined && !Array.isArray(m.light[k])) delete m.light[k];
  if (!WEATHER.includes(m.weather?.kind)) m.weather = { kind: 'clear' };
  if (!MOODS[m.music?.mood]) m.music = { mood: 'calm' };
  if (!point(m.camera?.at) || !point(m.camera?.look)) m.camera = { at: [0.5, 1.5, 5], look: [0, 0.8, 0], view: 48 };
  const alone = { title: '', feeling: '', light: m.light, camera: { at: [900, 900, 900], look: [0, 0, 0] } };
  m.parts = m.parts.filter((p) => p && !check({ ...structuredClone(alone), parts: [structuredClone(p)] }).length);
  m.shots = (Array.isArray(m.shots) ? m.shots : []).filter((s) => s && !check({ ...structuredClone(m), shots: [structuredClone(s)] }).some((w) => w.startsWith('shots')));
  const left = check(m);
  return left.every((w) => w.startsWith('camera is inside')) ? m : null;
}

export function check(m) {
  const wrong = [], say = (s) => wrong.length < 25 && wrong.push(s);
  if (!m || typeof m !== 'object' || Array.isArray(m)) return ['The answer is not one JSON object.'];
  if (!Array.isArray(m.parts) || !m.parts.some((p) => p && typeof p === 'object')) return ['"parts" must be a list with at least one part.'];
  tidy(m);
  for (const s of m.shots) if (s.seconds === undefined) s.seconds = 6;
  for (const k of ['title', 'feeling']) if (typeof m[k] !== 'string') say(`"${k}" is missing.`);
  if (m.parts.length > 160) say('Too many top-level parts (160 at most). Group small things together.');
  if (!TIMES[m.light.time]) say(`light.time must be one of ${Object.keys(TIMES).join(', ')}.`);
  if (m.light.haze && !(m.light.haze.length === 2 && m.light.haze.every(num) && m.light.haze[0] < m.light.haze[1])) say('light.haze must be [near, far].');
  if (m.light.focus && !point(m.light.focus)) say('light.focus must be [x,y,z].');
  for (const l of m.light.lamps ?? []) if (!point(l.at)) say('Each lamp needs "at": [x,y,z].');
  if (!WEATHER.includes(m.weather.kind)) say(`weather.kind must be one of ${WEATHER.join(', ')}.`);
  if (m.weather.area && !(point(m.weather.area.from) && point(m.weather.area.to))) say('weather.area needs from and to.');
  if (m.music.mood !== 'none' && !MOODS[m.music.mood]) say(`music.mood must be one of ${Object.keys(MOODS).join(', ')}, none.`);
  if (!m.camera || !point(m.camera.at) || !point(m.camera.look)) say('camera needs "at" and "look", each [x,y,z].');
  if (m.camera?.tall && !(point(m.camera.tall.at) && point(m.camera.tall.look))) delete m.camera.tall;
  m.shots.forEach((s, i) => { for (const k of ['at', 'look']) if (!point(s[k])) say(`shots[${i}].${k} must be [x,y,z].`); for (const k of ['toAt', 'toLook']) if (s[k] && !point(s[k])) say(`shots[${i}].${k} must be [x,y,z].`); if (!num(s.seconds) || s.seconds < 1 || s.seconds > 30) say(`shots[${i}].seconds must be 1 to 30.`); });

  const names = new Set();
  let shapes = 0;
  const walk = (p, where) => {
    if (!p || typeof p !== 'object') return say(`${where} is not a part.`);
    if (++shapes > 2500) return;
    if (p.shape && p.shape !== 'limb' && !GEO[p.shape]) say(`${where}: unknown shape "${p.shape}".`);
    if (p.kind && !KINDS[p.kind]) say(`${where}: unknown kind "${p.kind}".`);
    for (const k of ['at', 'turn', 'size', 'from', 'to']) if (p[k] !== undefined && !(point(p[k]) || (k === 'size' && ['ground', 'water'].includes(p.kind) && p[k].length === 2) || (k === 'size' && num(p[k])))) say(`${where}.${k} must be [x,y,z] numbers.`);
    if (p.shape && typeof p.size === 'number') p.size = [p.size, p.size, p.size];
    if (p.shape === 'limb' && (!p.from || !p.to || p.thick === undefined)) say(`${where}: a limb needs from, to and thick.`);
    if (p.shape && !HEX.test(p.color ?? '')) say(`${where}.color must look like "#aabbcc".`);
    for (const [k, v] of Object.entries(p)) if (/colou?r|belly|wall|floor|trim/i.test(k) && typeof v === 'string' && !HEX.test(v)) say(`${where}.${k} must look like "#aabbcc".`);
    if (num(p.count) && p.count > LIMITS.count) p.count = LIMITS.count;
    if (p.scatter?.count > LIMITS.count) p.scatter.count = LIMITS.count;
    for (const k of ['list', 'balls']) if (p[k]?.length > LIMITS[k]) say(`${where}.${k} is too long (${LIMITS[k]} at most).`);
    for (const k of ['rightHandOn', 'leftHandOn']) if (p[k] && !(point(p[k].at) && p[k].thing)) say(`${where}.${k} needs "thing" and "at".`);
    if (p.walkTo && !point(p.walkTo.to)) say(`${where}.walkTo.to must be [x,y,z].`);
    (p.parts ?? []).forEach((c, i) => walk(c, `${where} > ${c?.name ?? i}`));
  };
  m.parts.forEach((p, i) => {
    if (!p) return say(`parts[${i}] is empty.`);
    let name = String(p.name ?? p.kind ?? `part ${i + 1}`);
    while (names.has(name)) name += ' again';
    p.name = name; names.add(name);
    walk(p, name);
  });
  if (shapes > 2500) say('Too many shapes (2500 at most).');
  return wrong.length ? wrong : tryBuilding(m);
}

// Builds the real thing and looks for the mistakes that are easy to make blind.
function tryBuilding(m) {
  const wrong = [], day = new Daylight(m.light), root = new THREE.Group();
  const ctx = { named: {}, moves: [], mine: [], me: {}, breath: 4.8, build: buildPart, kinds: KINDS, day, fogRange: { near: { value: 60 }, far: { value: 400 } } };
  const built = [];
  for (const part of m.parts) {
    try { const o = buildPart(part, ctx); root.add(o); built.push([part, o]); } catch (e) { wrong.push(`"${part.name}" can't be built: ${e.message}`); }
  }
  if (wrong.length) return wrong;
  try { for (const move of ctx.moves) move(1); } catch (e) { return [`Something can't move: ${e.message}`]; }
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(), spots = [['camera', m.camera.was ? null : m.camera.at], ...m.shots.flatMap((s, i) => (s.was || s.auto ? [] : [[`shots[${i}].at`, s.at], [`shots[${i}].toAt`, s.toAt]]))].filter(([, at]) => at); // places worked out by film.js were measured already
  for (const [part, o] of built) {
    box.setFromObject(o);
    if (!box.isEmpty() && ![...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite)) wrong.push(`"${part.name}" has a size or position that isn't a number.`);
    const solid = ['person', 'dog', 'cat', 'furry'].includes(part.kind) || (['box', 'sphere', 'rock', 'cylinder'].includes(part.shape) && !part.turn);
    if (solid) for (const [where, at] of spots) if (box.containsPoint(new THREE.Vector3(...at))) wrong.push(`${where} is inside "${part.name}". Move the camera out.`);
  }
  root.traverse((o) => { if (o.geometry && !Object.values(GEO).includes(o.geometry)) o.geometry.dispose(); });
  return wrong.slice(0, 12);
}
