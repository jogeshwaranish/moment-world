// Lays out every test world and measures it, without a browser or an AI: does
// everyone sit on something, does anything float, stick through a wall or stand
// inside something else, can it all be built?
// A world can also say what must come of its words, in `expect`: which kind a part
// is, what it is on, how high it is at least (`above`) or at most (`below`), and
// whether the opening picture shows it (`shown`).
//   npm test                    the worlds in tools/worlds
//   npm test -- some/moment.json
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { arrange } from '../brain/sense.js';
import { judge } from '../brain/judge.js';
import { check } from '../brain/check.js';

const dir = path.join(import.meta.dirname, 'worlds'), files = process.argv.length > 2 ? process.argv.slice(2) : [...(await readdir(dir)).map((f) => path.join(dir, f)), path.join(import.meta.dirname, '../brain/example.json')];
const plain = (v) => JSON.stringify(v, (k, x) => (k === 'was' ? undefined : x));
// Whether the opening picture points at something, however far away it is.
function pictured({ at, look, view }, spot) {
  const deg = 180 / Math.PI, way = (to) => { const [x, y, z] = to.map((v, i) => v - at[i]); return [Math.atan2(x, -z) * deg, Math.atan2(y, Math.hypot(x, z)) * deg]; };
  const [a, up] = way(look), [b, high] = way(spot), half = Math.atan(Math.tan(view / 2 / deg) * 1.6) * deg;
  return Math.abs(((a - b + 540) % 360) - 180) < half && Math.abs(up - high) < view / 2 + 6;
}
function missed(scene, moment, expect = []) {
  const get = (name) => moment.parts.find((p) => p.name === name);
  return expect.flatMap(({ part, kind, on, above, below, shown }) => {
    const p = get(part), y = p?.at?.[1], out = [];
    if (!p) return [`"${part}" is missing`];
    if (kind && p.kind !== kind) out.push(`"${part}" is a ${p.kind ?? 'thing of its own'}, not a ${kind}`);
    if (above !== undefined && !(y >= above)) out.push(`"${part}" is ${y?.toFixed(2)} m up, not ${above} or more`);
    if (below !== undefined && !(y <= below)) out.push(`"${part}" is ${y?.toFixed(2)} m up, not ${below} or less`);
    if (shown && !pictured(moment.camera, p.at)) out.push(`the opening picture doesn't show "${part}"`);
    if (on) { const r = scene.piece(get(on)).rect(), [x, , z] = scene.piece(p).middle, dx = x - r.x, dz = z - r.z; if (Math.abs(dx * r.c - dz * r.s) > r.hx + 0.3 || Math.abs(dx * r.s + dz * r.c) > r.hz) out.push(`"${part}" is not on "${on}"`); }
    return out;
  });
}
let bad = 0;
for (const f of files) {
  const { expect, ...world } = JSON.parse(await readFile(f, 'utf8')), start = performance.now(), { moment, scene, wrong } = arrange(world, { swap: !!expect }), ms = performance.now() - start, found = [...missed(scene, moment, expect), ...judge(scene).filter((w) => w.by > 0.12).map((w) => w.text), ...wrong, ...check(moment)];
  if (plain(arrange(moment, { swap: !!expect }).moment) !== plain(moment)) found.push('laying it out a second time changes it');
  bad += found.length;
  console.log(`${found.length ? 'WRONG' : 'ok   '} ${path.basename(f, '.json').padEnd(12)} ${String(moment.parts.length).padStart(3)} parts ${ms.toFixed(0).padStart(4)} ms${found.map((t) => `\n        ${t}`).join('')}`);
}
console.log(bad ? `\n${bad} things don't make sense.` : '\nEverything makes sense.');
process.exitCode = bad ? 1 : 0;
