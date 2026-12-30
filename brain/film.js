// Finds where the camera should be. It tries hundreds of spots, draws a straight
// line from each to every face and to what matters, and keeps the spot from which
// the most can really be seen, from the front, at a good size.
import { facts, isScenery } from './place.js';
import { find, clean } from './where.js';
import { ahead, toward, between, clamp, num, point, first, inside, faceOf, jointsAt, alive, isPet } from './measure.js';

const rad = (a) => (a * Math.PI) / 180, deg = (a) => (a * 180) / Math.PI, list = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), len = (a) => Math.hypot(...a), dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0), r2 = (a) => a.map((v) => +v.toFixed(3));
const step = (v, table) => { for (let i = 1; i < table.length; i++) if (v <= table[i][0]) { const [a, x] = table[i - 1], [b, y] = table[i]; return x + ((y - x) * (v - a)) / (b - a || 1); } return table.at(-1)[1]; };
const FRONT = [[0, 1], [35, 1], [60, 0.8], [80, 0.5], [97, 0.26], [130, 0.03], [180, 0]], HUG = [[0, 1], [60, 0.95], [95, 0.8], [125, 0.2], [180, 0]];

// Everything a picture should show: faces first, then things.
function subject(s, p) {
  const P = s.piece(p);
  const hug = alive(p) && s.people.some((q) => q !== p && s.has(q) && Math.hypot(q.at[0] - p.at[0], q.at[2] - p.at[2]) < 0.6 && Math.abs(between(s.piece(q).yaw, P.yaw)) > 130);
  if (alive(p)) { const l = p.look?.first && p.look?.then ? p.look.first : p.look?.first ?? [0, 0], f = faceOf(p, l), at = f.at.toArray(), way = f.way.toArray(), side = [-way[2], 0, way[0]]; return { p, P, face: true, at, way, size: f.size, eyes: hug ? [at, add(at, [0, 1, 0], f.size * 0.45), add(at, way, f.size * 0.3)] : [add(at, way, f.size * 0.56), add(add(at, way, f.size * 0.46), side, f.size * 0.3), add(add(at, way, f.size * 0.46), side, -f.size * 0.3), add(at, [0, 1, 0], f.size * 0.56)], box: [add(at, [0, f.size * 0.75, 0]), P.middle], weight: p.isUser ? 1.35 : isPet(p) ? 0.75 : 1, hug, front: hug ? HUG : FRONT, free: s.turnsHead?.get(p) ?? 0 }; }
  const { min, max } = P.world, sc = facts(p).screen, c = sc ? P.spot(...sc.at) : P.middle, [fx, fz] = ahead(P.yaw), k = sc ? 0.05 : 0;
  const wide = sc ? sc.wide * 0.4 : 0, q = [Math.sin(rad(P.yaw)), Math.cos(rad(P.yaw))], pts = sc ? [-1, 0, 1].map((e) => [c[0] + fx * k + q[0] * wide * e, c[1], c[2] + fz * k + q[1] * wide * e]) : [c, [c[0], max[1], c[2]], [min[0], c[1], c[2]], [max[0], c[1], c[2]]];
  return { p, P, at: c, way: sc || facts(p).faces ? [fx, 0, fz] : null, screen: !!sc, size: len(sub(max, min)) * 0.6, eyes: pts, box: sc ? pts : [[min[0], min[1], min[2]], [max[0], max[1], max[2]], [min[0], max[1], max[2]], [max[0], max[1], min[2]]].map((v) => add(c, sub(v, c), 0.8)), weight: 0.8 };
}
// How much of something can be seen from a spot, 0 to 1.
function seen(from, sub_, blocks) {
  let n = 0;
  for (const e of sub_.eyes) { const hit = first(from, e, blocks); if (!hit || hit.k > 0.97 || ((!sub_.face || sub_.hug) && hit.piece === sub_.P)) n++; }
  return n / sub_.eyes.length;
}
// Aims so that everything fits, and says how wide the view must be.
function aim(from, pts, aspect) {
  let look = pts.reduce((a, b) => add(a, b), [0, 0, 0]).map((v) => v / pts.length), across = 0, up = 0;
  for (let i = 0; i < 3; i++) {
    const d = sub(look, from), yaw = Math.atan2(d[0], -d[2]), tilt = Math.atan2(d[1], Math.hypot(d[0], d[2])), a = pts.map((p) => { const e = sub(p, from), far = Math.hypot(e[0], e[2]); let h = Math.atan2(e[0], -e[2]) - yaw; h = Math.atan2(Math.sin(h), Math.cos(h)); return [h, Math.atan2(e[1], far) - tilt]; });
    const [x0, x1] = [Math.min(...a.map((v) => v[0])), Math.max(...a.map((v) => v[0]))], [y0, y1] = [Math.min(...a.map((v) => v[1])), Math.max(...a.map((v) => v[1]))], far = len(d), y = yaw + (x0 + x1) / 2, t = tilt + (y0 + y1) / 2;
    look = [from[0] + Math.sin(y) * Math.cos(t) * far, from[1] + Math.sin(t) * far, from[2] - Math.cos(y) * Math.cos(t) * far]; across = x1 - x0; up = y1 - y0;
  }
  const need = Math.max(up + rad(9), 2 * Math.atan(Math.tan(Math.min((across + rad(11)) / 2, 1.4)) / aspect));
  return { look, need: deg(need), across: deg(across) };
}
const within = (s, at, gap) => {
  if (s.tents?.some((r) => { const x = (at[0] - r.x) * r.c - (at[2] - r.z) * r.s, z = (at[0] - r.x) * r.s + (at[2] - r.z) * r.c; return Math.abs(x) < r.hx && Math.abs(z) < r.hz && at[1] < r.high; })) return false;
  if (s.room) { const { w, d, h } = s.size; return Math.abs(at[0]) < w / 2 - gap && Math.abs(at[2]) < d / 2 - gap && at[1] < h - 0.25; }
  if (s.tent) { const { half = 1.95, high = 2.4, deep = 3.9 } = s.tent; return at[2] < 0 ? at[2] < -0.2 : Math.abs(at[0]) < half * (1 - at[1] / high) - 0.2 && at[2] < deep - 0.2; }
  return true;
};
// How much of the picture's width shows a view, from 0 to 1. Angles count from ahead.
const share = (yaw, wide, v) => { if (v.half >= 180) return 1; const off = Math.abs(between(yaw, v.yaw)); return clamp((Math.min(wide / 2, v.half - off) + Math.min(wide / 2, v.half + off)) / wide, 0, 1); };
const EDGES = [[0, 0], [-0.5, 0], [0.5, 0], [0, -0.3], [-0.45, -0.3], [0.45, -0.3], [-0.85, 0], [0.85, 0]];

function score(s, at, subs, blocks, { aspect = 1.6, fixed, most = -Infinity } = {}) {
  const { look, need } = fixed ?? aim(at, subs.flatMap((x) => x.box), aspect), view = clamp(need, 34, 60), wide = deg(2 * Math.atan(Math.tan(rad(view) / 2) * aspect));
  let bad = Math.max(0, need - 58) * 0.03, whole = 0;
  const dir = sub(look, at), far = len(dir), f = dir.map((v) => v / far), q = [-f[2], 0, f[0]];
  // First what costs nothing to know: how far, from which side, how large.
  const each = subs.map((x) => {
    const d = sub(at, x.at), l = len(d), a = x.way ? deg(Math.acos(clamp(dot(d, x.way) / l, -1, 1))) : 0;
    whole += x.weight;
    if (!x.face) return { x, turn: x.way ? step(a, [[0, 1], [60, 0.95], [76, 0.6], [88, 0.12], [180, 0]]) : 1, big: clamp(x.size / l / 0.12, 0.3, 1) };
    if (l < 0.85) bad += 1;
    return { x, turn: step(Math.max(0, a - x.free), x.front), big: 0.35 + 0.65 * clamp(x.size / (2 * l * Math.tan(rad(view) / 2)) / 0.125, 0, 1) };
  });
  const eye = subs.reduce((n, x) => n + x.at[1], 0) / subs.length;
  bad += Math.max(0, far - 3.2) * 0.07 + Math.max(0, at[1] - eye - 0.55) * 0.12 + Math.abs(at[1] - eye - 0.12) * 0.07;
  let plus = 0;
  if (s.vistas?.length) { const yaw = deg(Math.atan2(-f[0], -f[2])); for (const v of s.vistas) plus = Math.max(plus, v.weight * Math.min(1, share(yaw, wide, v) / (v.star ? 0.65 * Math.min(1, (2 * v.half) / wide) : 0.36)) * clamp((deg(Math.asin(f[1])) + view / 2) / (v.high ?? 7), 0.15, 1)); } // with the horizon in the picture
  const sum = (see) => { let good = 0, worst = 1; each.forEach(({ x, turn, big }, i) => { good += see[i] * turn * big * x.weight; if (x.face && !x.extra) worst = Math.min(worst, see[i] * turn); }); return (whole ? good / whole + worst * 0.45 : 0) + plus - bad; };
  if (sum(each.map(() => 1)) <= most) return null;
  // Then what can really be seen, and whether something big is right before the lens.
  const good = sum(subs.map((x) => seen(at, x, blocks)));
  if (good <= most) return null;
  let near = 0;
  for (const [u, v] of EDGES) { const t = add(add(add(at, f, 1.05), q, u * 1.05 * Math.tan(rad(view) / 2) * aspect), [0, 1, 0], v * 2.1 * Math.tan(rad(view) / 2)), hit = first(at, t, blocks); if (hit) near += (Math.abs(u) > 0.7 ? 0.07 : 0.1) * (1.3 - hit.k); }
  return { good: good - near, look, view, need, at };
}
function search(s, subs, blocks, { near = [1.5, 1.9, 2.4, 2.9, 3.5, 4.2, 5.1], high, ...more } = {}) {
  const c = subs.reduce((a, x) => add(a, x.at), [0, 0, 0]).map((v) => v / subs.length), reach = Math.max(...subs.map((x) => Math.hypot(x.at[0] - c[0], x.at[2] - c[2]))), floor = s.floorAt(c[0], c[2]), eye = c[1] - floor;
  high ??= [...new Set([eye - 0.22, eye + 0.1, eye + 0.45, eye + 0.9].map((v) => +clamp(v, 0.5, 2.5).toFixed(2)))];
  let best = null;
  const tryAt = (at) => {
    if (!within(s, at, 0.22) || inside(at, blocks, 0.16)) return;
    const got = score(s, at, subs, blocks, { ...more, most: best?.good });
    if (got && (!best || got.good > best.good)) best = got;
  };
  for (const y of high) for (const d of near) for (let a = 0; a < 360; a += 15) { const r = d + reach * 0.55; tryAt([c[0] + Math.cos(rad(a)) * r, floor + y, c[2] - Math.sin(rad(a)) * r]); }
  // Corners and walls of a room are good places to stand too.
  if (s.room) { const { w, d } = s.size; for (const y of high) for (const x of [-1, -0.5, 0, 0.5, 1]) for (const z of [-1, -0.5, 0, 0.5, 1]) if (Math.abs(x) === 1 || Math.abs(z) === 1) tryAt([x * (w / 2 - 0.27), y, z * (d / 2 - 0.27)]); }
  if (best) for (const k of [0.3, 0.14]) { const from = best.at; for (const dx of [-k, 0, k]) for (const dy of [-k * 0.6, 0, k * 0.6]) for (const dz of [-k, 0, k]) tryAt([from[0] + dx, Math.max(floor + 0.7, from[1] + dy), from[2] + dz]); }
  return best;
}
const orbit = (at, look, a, k = 1, up = 0) => { const d = sub(at, look), c = Math.cos(rad(a)), t = Math.sin(rad(a)); return [look[0] + (d[0] * c + d[2] * t) * k, look[1] + d[1] * k + up, look[2] + (-d[0] * t + d[2] * c) * k]; };

// The views worth showing, each as a direction and how wide it is. What the AI
// named, or what someone is looking at, has to be in the picture. Fireworks that the
// moment is about (a `star`) matter more than a face: whoever watches them alone is
// seen over the shoulder, and from close by in the opening.
const watching = (s, p) => (s.eyes.get(p) ?? []).some((t) => Array.isArray(t) || (t && (isScenery(t) || s.aloft.has(t)) && t.kind !== 'fire'));
function views(s, cam) {
  if (s.inside) return [];
  const named = list(cam.shows).filter((w) => typeof w === 'string').map((w) => find(w, s.parts)).filter(Boolean), eyes = [...s.eyes.values()].flat(), half = { peaks: 66, hills: 66, water: 62, city: 44, trees: 40, fireworks: 26 }, out = [];
  const star = (p) => p.kind === 'fireworks' && (named.includes(p) || eyes.includes(p)) && { star: true, weight: named.includes(p) || !named.length ? 2.2 : 1.35 };
  for (const p of s.parts) {
    if (s.aloft.has(p)) { out.push({ yaw: deg(Math.atan2(-p.at[0], -p.at[2])), half: 16, high: 20, weight: named.includes(p) || eyes.includes(p) ? 1.3 : 0.2 }); continue; }
    if (!half[p.kind] || p.added || (p.kind === 'trees' && !named.includes(p))) continue;
    const around = /around|everywhere/.test(p.where ?? '') && p.kind !== 'water', t = s.far(p); if (!t || (p.kind === 'water' && s.sea?.aboard)) continue;
    out.push({ yaw: deg(Math.atan2(-t[0], -t[2])), half: around ? 180 : half[p.kind], high: p.kind === 'fireworks' ? 21 : p.kind === 'peaks' ? 15 : p.kind === 'city' ? 11 : 7, weight: named.includes(p) || eyes.includes(p) ? 1.2 : around ? 0 : 0.3, ...star(p) });
  }
  if (eyes.some(Array.isArray)) out.push({ yaw: 0, half: 55, weight: 1.1 });
  if (['sunset', 'sunrise'].includes(s.m.light.time)) out.push({ yaw: s.m.light.time === 'sunset' ? (s.m.light.sunAngle ?? 25) : -(s.m.light.sunAngle ?? 25), half: 30, weight: 0.4 });
  // Whoever watches fireworks over a lake came for the fireworks: the lake alone won't do.
  if (out.some((v) => v.star)) for (const v of out) if (!v.star) v.weight *= 0.4;
  return out;
}

export function film(s, { said } = {}) {
  const { m } = s, cam = (m.camera = m.camera && typeof m.camera === 'object' ? m.camera : {}), folk = [...s.people, ...s.parts.filter(isPet)].filter((p) => s.has(p));
  // Views set by hand stay. Only what was asked for in words is worked out.
  const mine = s.byHand && point(cam.at) && point(cam.look);
  if (mine && list(m.shots).every((t) => point(t?.at) && point(t.look))) return;
  const blocks = s.done.filter((o) => !facts(o.part).flat && !isScenery(o.part)), named = (v) => list(v).flatMap((w) => { if (typeof w !== 'string') return []; const c = clean(w); if (/^(us|everyone|everybody|all|we|both|group|people|family)$/.test(c)) return folk; const p = find(w, s.parts); return p && s.has(p) && !facts(p).flat ? [p] : []; }).filter((p, i, l) => l.indexOf(p) === i);
  s.tents = m.parts.filter((p) => p.kind === 'tent' && p !== s.tent && s.has(p)).map((p) => s.piece(p).rect(0.25));
  // Nor does it film from the cab of a truck, unless that is where they are.
  for (const p of m.parts) if (facts(p).deck && s.has(p) && !folk.some((q) => s.sits.get(q)?.a === p && !s.sits.get(q).slot.open)) { const P = s.piece(p), [a, b] = facts(p).cab, k = (a + b) / 2, r = P.rect(0.12); s.tents.push({ ...r, x: P.at[0] + k * r.c, z: P.at[2] - k * r.s, hx: (b - a) / 2 + 0.12 }); }
  s.vistas = views(s, cam);
  s.turnsHead = new Map(folk.filter((p) => p.pose === 'hug' || (watching(s, p) && !folk.some((q) => q !== p && q.kind === 'person' && Math.hypot(q.at[0] - p.at[0], q.at[2] - p.at[2]) < 2.4))).map((p) => [p, 40]));
  let show = named(cam.shows);
  const wanted = show.filter((p) => !alive(p)), crowd = folk.filter((p) => !show.length || show.includes(p));
  if (!show.some(alive)) show = [...folk, ...wanted];
  if (!wanted.length && s.focus && s.has(s.focus) && !show.includes(s.focus) && s.focus.kind !== 'stage') wanted.push(s.focus);
  // Among several people, a pet that wasn't asked for is welcome in the picture, not needed.
  const extra = (p) => isPet(p) && s.people.length > 1 && !named(cam.shows).includes(p);
  let subs = [...show.filter(alive), ...wanted.slice(0, 2)].map((p) => (extra(p) ? { ...subject(s, p), extra: true, weight: 0.3 } : subject(s, p)));
  if (!subs.length) subs = s.done.filter((o) => !isScenery(o.part) && !facts(o.part).flat && facts(o.part).wall === undefined).slice(0, 5).map((o) => subject(s, o.part));
  if (!subs.length) { if (!point(cam.at) || !point(cam.look)) { s.setOn(cam, 'at', [0.4, 1.5, 5]); s.setOn(cam, 'look', [0, 1, 0]); s.setOn(cam, 'view', 48); } return; }
  let best = search(s, subs, blocks);
  if (subs.some((x) => x.extra)) { const rest = subs.filter((x) => !x.extra), without = search(s, rest, blocks); if (without && (!best || without.good > best.good + 0.06)) { best = without; subs = rest; } }
  const faces = subs.filter((x) => x.face && !x.extra);
  // When everything won't fit, the faces matter more than the thing they look at.
  if (faces.length && subs.length > faces.length) { const alone = search(s, faces, blocks); if (alone && (!best || alone.good > best.good + 0.4)) best = alone; }
  const own = point(cam.at) && point(cam.look) && !cam.was ? score(s, cam.at, subs, blocks, { fixed: { look: cam.look, need: cam.view ?? 48 } }) : null, keep = mine || (own && best && own.good > best.good * 0.72 && !inside(cam.at, blocks, 0.05));
  s.report = { best: best?.good, own: own?.good, faces: faces.map((x) => ({ name: x.p.name, seen: 0 })) };
  if (!best && !own) best = { at: [0.4, 1.6, 4.5], look: subs[0].at, view: 50 };
  if (!keep) {
    const c = best ?? own;
    s.setOn(cam, 'at', r2(c.at)); s.setOn(cam, 'look', r2(c.look)); s.setOn(cam, 'view', Math.round(clamp(c.view * 1.04, 35, 60)));
    const tall = search(s, faces.length ? faces : subs, blocks, { aspect: 0.62, near: [1.6, 2, 2.5, 3.1, 3.8, 4.6] });
    // `wide`: how many degrees across a phone has to show, so people fill its narrow picture.
    s.setOn(cam, 'tall', tall ? { at: r2(tall.at), look: r2(tall.look), wide: Math.round(clamp(aim(tall.at, (faces.length ? faces : subs).flatMap((x) => x.box), 0.62).across + 9, 24, 60)) } : undefined); if (!tall) delete cam.tall;
    if (s.room) { const { w, d, h } = s.size; s.setOn(cam, 'room', { from: r2([-w / 2 + 0.2, 0.5, -d / 2 + 0.2]), to: r2([w / 2 - 0.2, h - 0.2, d / 2 - 0.2]) }); } else if (s.tent && cam.at[2] > 0) { const { half = 1.95, high = 2.4, deep = 3.9 } = s.tent; s.setOn(cam, 'room', { half, high, deep }); } else if (cam.room) { s.setOn(cam, 'room', null); delete cam.room; }
    // How far someone may look around before the camera hits something.
    const free = (f) => { let ok = 0; for (const k of [0.15, 0.3, 0.45, 0.6]) if ([1, -1].every((e) => { const at = f(k * e); return within(s, at, 0.1) && !inside(at, blocks, 0.12) || (s.room && !inside(at.map((v, i) => clamp(v, cam.room.from[i], cam.room.to[i])), blocks, 0.12)); })) ok = k; else break; return ok; };
    s.setOn(cam, 'freedom', { side: Math.max(0.2, free((k) => orbit(cam.at, cam.look, deg(k)))), up: 0.2, down: 0.12, near: 0.55, far: s.room ? 1.05 : 1.15 });
  }
  // Someone alone with a view turns their head a little our way, so their face is seen.
  for (const [p, most] of s.byHand ? [] : s.turnsHead) {
    if (!s.has(p) || (!p.look?.first && p.pose !== 'hug')) continue;
    const P = s.piece(p), to = between(toward(cam.at[0] - p.at[0], cam.at[2] - p.at[2]), P.yaw), [a, b] = p.pose === 'hug' ? [0, 0] : p.look.first, off = between(to, a);
    if (p.pose === 'hug') s.set(p, 'look', { first: [Math.round(clamp(off, -38, 38)), -4], then: [Math.round(clamp(off, -30, 30)), -10], hold: [6, 4] });
    else if (Math.abs(off) > 58) s.set(p, 'look', { first: [Math.round(clamp(a + Math.sign(off) * Math.min(most, Math.abs(off) - 50), -66, 66)), b], then: [a, b], hold: [6, 3.5] });
    const x = faces.find((y) => y.p === p); if (x) Object.assign(x, subject(s, p));
  }
  s.report.faces = faces.map((x) => { const d = sub(cam.at, x.at), a = deg(Math.acos(clamp(dot(d, x.way) / len(d), -1, 1))); return { name: x.p.name, seen: +seen(cam.at, x, blocks).toFixed(2), angle: Math.round(a), far: +len(d).toFixed(1) }; });
  for (const x of subs.filter((y) => !y.face)) s.report.faces.push({ name: x.p.name, seen: +seen(cam.at, x, blocks).toFixed(2), thing: true });

  if (s.byHand) return shoot(s, { subs, faces, blocks, named, folk, said });
  // ---------- light where the action is ----------
  const c = subs.reduce((a, x) => add(a, x.P.middle), [0, 0, 0]).map((v) => v / subs.length), reach = Math.max(...s.done.filter((o) => !isScenery(o.part) && !facts(o.part).far).map((o) => Math.hypot(o.middle[0] - c[0], o.middle[2] - c[2]) + 0.8), 2);
  if (!point(m.light.focus) || m.light.was) { s.setOn(m.light, 'focus', s.room ? [0, r2([s.size.h / 2])[0], 0] : r2([c[0], 0.4, c[2]])); s.setOn(m.light, 'shadowSize', +(s.room ? Math.hypot(s.size.w, s.size.d, s.size.h) / 2 + 0.45 : clamp(reach, 4.5, 9)).toFixed(1)); } // a room lies in the shade as a whole
  if (!Array.isArray(m.light.haze) || m.light.was?.haze !== undefined) s.setOn(m.light, 'haze', m.parts.some((p) => p.kind === 'peaks' || (p.kind === 'clouds' && !s.inside)) ? [60, 430] : s.inside ? [40, 220] : [45, 260]);
  if (s.room?.closed) { // a soft light from the camera's side, so faces are never black
    const t = cam.at, night = m.light.time === 'night', { h } = s.size, away = Math.max(1, len(sub(cam.look, [t[0], h - 0.45, t[2]])));
    m.light.lamps = [...list(m.light.lamps).slice(0, 3), { at: r2([t[0], h - 0.45, t[2]]), color: '#ffe6cf', power: +((night ? 0.42 : 0.5) * away ** 1.6).toFixed(2), reach: 9, steady: true, auto: true }];
  } else if (m.light.time === 'night' || list(m.light.lamps).length) { const t = r2(add(cam.at, [0, 0.9, 0])), away = Math.max(1, len(sub(cam.look, t))), night = m.light.time === 'night'; if (list(m.light.lamps).length < 4) m.light.lamps = [...list(m.light.lamps), { at: t, color: night ? '#cfd8ff' : '#ffe6cf', power: +((night ? 0.36 : 0.25) * away ** 1.6).toFixed(2), reach: 9, steady: true, auto: true }]; }

  shoot(s, { subs, faces, blocks, named, folk, said });
}

// ---------- the opening ----------
function shoot(s, { subs, faces, blocks, named, folk, said }) {
  const { m } = s, cam = m.camera, ok = (at) => within(s, at, 0.15) && !inside(at, blocks, 0.13), done = [];
  const close = (l, how) => { // the best spot near one or two faces, or near a thing
    const x = l.map((p) => subject(s, p)), f = x.filter((y) => y.face), hands = how === 'hands' && f[0]?.p.kind === 'person', big = Math.max(...x.map((y) => y.size));
    if (hands) { const j = jointsAt(f[0].p), at = j.handR.clone().lerp(j.handL, 0.5).toArray(), t = [{ ...f[0], face: false, at, way: null, eyes: [add(at, [0, 0.1, 0])], box: [add(at, [0, 0.16, 0]), add(at, [0, -0.08, 0]), add(f[0].at, [0, -0.1, 0], 1)], size: 0.4 }]; return search(s, t, blocks.filter((b) => b !== f[0].P), { near: [0.8, 1, 1.25], high: [at[1] + 0.25, at[1] + 0.45, at[1] + 0.65] }); }
    const y = x.reduce((n, v) => n + v.at[1], 0) / x.length - s.floorAt(x[0].at[0], x[0].at[2]);
    return f.length ? search(s, x, blocks, { near: f.length > 1 ? [1.35, 1.6, 1.9, 2.3] : [1.05, 1.3, 1.6], high: [y - 0.08, y + 0.08, y + 0.28, y + 0.6].filter((v) => v > 0.35) }) : search(s, x, blocks, { near: [0.8, 1.1, 1.5, 2, 2.6].map((v) => v * clamp(big, 0.7, 2.2)), high: [y + 0.15, y + 0.35, y + 0.7, 1.5] });
  };
  const drift = (g, a) => { const from = orbit(g.at, g.look, a), to = orbit(g.at, g.look, -a * 0.4, 0.95); return ok(from) && ok(to) ? [from, to] : ok(g.at) && ok(to) ? [g.at, to] : [g.at, g.at]; };
  const given = list(m.shots), use = [], main = subs.find((x) => !x.face)?.p, turns = [...folk.filter((p) => p.isUser), ...folk.filter((p) => !p.isUser), ...(main ? [main] : [])];
  for (const [i, t] of given.entries()) {
    const last = i === given.length - 1, own = point(t.at) && point(t.look) && !t.was;
    if (own) { // numbers from the AI stay if the camera is in the open and sees something
      const hit = first(t.at, t.look, blocks), clear = ok(t.at) && (!point(t.toAt) || ok(t.toAt)) && (!hit || hit.k > 0.6 || len(sub(t.look, t.at)) * (1 - hit.k) < 0.6);
      if (clear || s.byHand) { use.push(t); continue; }
    }
    const who = named(t.of ?? t.shows ?? t.on), how = String(t.how ?? t.view ?? '').toLowerCase();
    if (typeof t.view === 'string') s.setOn(t, 'view', undefined);
    // A shot that names nobody goes to each person in turn, and then to what matters.
    if (!who.length && !how && i && turns.length) who.push(turns.shift());
    use.push({ t, who, how: last ? 'last' : /wide|far|place|whole/.test(how) || !who.length ? 'wide' : /hand|detail/.test(how) && who.some((p) => p.kind === 'person') ? 'hands' : 'close' });
  }
  if (!given.length) {
    const me = folk.find((p) => p.isUser) ?? folk[0], rest = folk.filter((p) => p !== me && p.kind === 'person'), thing = main, lines = phrases(said, 5);
    const plan = [['wide', []], ...(me ? [['close', [me]]] : []), ...(rest.length ? [['close', rest.slice(0, 2)]] : []), ...(thing ? [['close', [thing]]] : []), ['last', []]].slice(0, 5);
    plan.forEach(([how, who], i) => { const t = { auto: true, words: lines[i] ?? '', seconds: 6.5 }; m.shots.push(t); use.push({ t, who, how }); });
  }
  let n = 0;
  for (const u of use) {
    if (!u.t) { done.push(u); continue; }
    const { t, who, how } = u, put = (k, v) => s.setOn(t, k, v);
    let g = null;
    if (how === 'close' || how === 'hands') g = close((who.length ? who : folk).filter((p) => s.has(p)).slice(0, how === 'hands' ? 1 : 3), how);
    if (g && g.good > 0.12) { const [a, b] = drift(g, n++ % 2 ? -6 : 6); put('at', r2(a)); put('look', r2(g.look)); put('toAt', r2(b)); put('toLook', r2(g.look)); put('view', Math.round(clamp(g.view, 30, 52))); } else if (how === 'last') { const a = orbit(cam.at, cam.look, 5, 1.06); put('at', r2(ok(a) ? a : cam.at)); put('look', cam.look); } else {
      const [a, b] = [orbit(cam.at, cam.look, -15, 1.12, 0.15), orbit(cam.at, cam.look, -4, 1.02)]; put('at', r2(ok(a) ? a : ok(orbit(cam.at, cam.look, 12)) ? orbit(cam.at, cam.look, 12) : cam.at)); put('look', cam.look); put('toAt', r2(ok(b) ? b : cam.at)); put('toLook', cam.look); put('view', Math.min(cam.view + 3, 62));
    }
    if (!num(t.seconds) || t.seconds < 3) put('seconds', how === 'last' ? 8 : 6.5);
    done.push(t);
  }
  m.shots = done;
}
// Splits someone's own words into short lines to show over the opening.
export function phrases(said, most) {
  const parts = String(said ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?;])\s+|,\s+(?=(?:and|but|with|while|when|then|so)\b)/).filter(Boolean), out = [];
  for (const p of parts) if (out.length && (out.at(-1) + p).length < 60) out[out.length - 1] += ` ${p}`; else out.push(p);
  while (out.length > most) { let k = 0; for (let i = 1; i < out.length - 1; i++) if ((out[i] + out[i + 1]).length < (out[k] + out[k + 1]).length) k = i; out.splice(k, 2, `${out[k]} ${out[k + 1]}`); }
  return out.map((t) => (t.length > 150 ? `${t.slice(0, 146).replace(/\s\S*$/, '')}…` : t));
}
