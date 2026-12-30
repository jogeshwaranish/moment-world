// Renders each mood to a sound file and measures it: listen.mjs [mood ...]
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const root = path.join(import.meta.dirname, '..'), out = path.join(root, 'shots/music'); await mkdir(out, { recursive: true });
const js = (await build({ stdin: { resolveDir: path.join(root, 'src'), contents: `import { renderMusic, MOODS } from './sound.js'; window.moods = Object.keys(MOODS); window.render = async (mood) => { const t = performance.now(), [l, r] = await renderMusic({ mood, key: 'D' }, 40); const d = new Int16Array(l.length * 2); let over = 0; for (let i = 0; i < l.length; i++) { d[i*2] = Math.max(-1, Math.min(1, l[i])) * 32767; d[i*2+1] = Math.max(-1, Math.min(1, r[i])) * 32767; if (Math.abs(l[i]) > 1 || Math.abs(r[i]) > 1) over++; } let s = ''; const b = new Uint8Array(d.buffer); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return { data: btoa(s), over, ms: Math.round(performance.now() - t) }; };` }, bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
const b = await chromium.launch({ channel: 'chrome' });
const p0 = await b.newPage(); await p0.setContent(`<script>${js}</script>`); const all = await p0.evaluate(() => window.moods); await p0.close();
await Promise.all((process.argv.length > 2 ? process.argv.slice(2) : all).map(async (mood) => {
  const p = await b.newPage(); p.on('pageerror', (e) => console.log(mood, e.message)); await p.setContent(`<script>${js}</script>`);
  const { data, over, ms } = await p.evaluate((m) => window.render(m), mood), raw = path.join(out, `${mood}.raw`), wav = path.join(out, `${mood}.wav`);
  await writeFile(raw, Buffer.from(data, 'base64'));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 's16le', '-ar', '44100', '-ac', '2', '-i', raw, wav]);
  const r = execFileSync('bash', ['-c', `ffmpeg -hide_banner -i "${wav}" -af ebur128=peak=true -f null - 2>&1 | grep -E "^ +(I|LRA|Peak):" | tr -s ' ' | tr '\\n' ' '`]).toString();
  console.log(mood.padEnd(11), r, 'clipped samples', over, `made in ${ms} ms`);
}));
await b.close();
