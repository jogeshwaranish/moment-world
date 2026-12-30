// Lays out every test world and measures it, without a browser or an AI: does
// everyone sit on something, does anything float, stick through a wall or stand
// inside something else, can it all be built?
//   npm test                    the worlds in tools/worlds
//   npm test -- some/moment.json
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { arrange } from '../brain/sense.js';
import { judge } from '../brain/judge.js';
import { check } from '../brain/check.js';

const dir = path.join(import.meta.dirname, 'worlds'), files = process.argv.length > 2 ? process.argv.slice(2) : [...(await readdir(dir)).map((f) => path.join(dir, f)), path.join(import.meta.dirname, '../brain/example.json')];
const plain = (v) => JSON.stringify(v, (k, x) => (k === 'was' ? undefined : x));
let bad = 0;
for (const f of files) {
  const start = performance.now(), { moment, scene, wrong } = arrange(JSON.parse(await readFile(f, 'utf8'))), ms = performance.now() - start, found = [...judge(scene).filter((w) => w.by > 0.12).map((w) => w.text), ...wrong, ...check(moment)];
  if (plain(arrange(moment).moment) !== plain(moment)) found.push('laying it out a second time changes it');
  bad += found.length;
  console.log(`${found.length ? 'WRONG' : 'ok   '} ${path.basename(f, '.json').padEnd(12)} ${String(moment.parts.length).padStart(3)} parts ${ms.toFixed(0).padStart(4)} ms${found.map((t) => `\n        ${t}`).join('')}`);
}
console.log(bad ? `\n${bad} things don't make sense.` : '\nEverything makes sense.');
process.exitCode = bad ? 1 : 0;
