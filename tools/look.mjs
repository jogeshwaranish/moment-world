// Pictures of a moment without the app: look.mjs moment.json out.png "t=3;time=night;weather=snow;side=0;up=0;near=1;story=4;size=1440x810" ...
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const [file, out, ...asks] = process.argv.slice(2), root = path.join(import.meta.dirname, '..'), tag = path.basename(out, '.png');
await mkdir(path.join(root, 'shots'), { recursive: true });
const js = (await build({ stdin: { resolveDir: path.join(root, 'src'), contents: `import { World } from './world.js'; window.moment = ${await readFile(file, 'utf8')}; window.world = new World(document.querySelector('canvas')); world.autoQuality = false; world.load(moment); window.ready = 1;` }, bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
const page = path.join(root, `shots/look-${tag}.html`);
await writeFile(page, `<body style="margin:0;background:#000"><canvas style="width:100vw;height:100vh;display:block"></canvas><script>${js.replaceAll('</script', '<\\/script')}</script>`);
const b = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist', '--use-angle=gl-egl', '--enable-gpu'] });
const files = [];
await Promise.all(asks.map(async (ask, i) => {
  const o = Object.fromEntries(ask.split(';').map((p) => p.split('='))), [w, h] = (o.size ?? '1440x810').split('x').map(Number);
  const t = await b.newPage({ viewport: { width: w, height: h } });
  t.on('pageerror', (e) => console.log('page error:', e.message)); t.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text()) && console.log(m.text().slice(0, 300)));
  await t.goto('file://' + page); await t.waitForFunction('window.ready', null, { timeout: 40000 });
  await t.evaluate((o) => {
    if (o.time) world.day.set(o.time, 0); if (o.weather) world.setWeather(o.weather, true);
    if (o.story) { world.playStory(); for (let k = 0; k < Number(o.story) * 10; k++) world.frame(0.1); }
    else { Object.assign(world.want, { side: +(o.side ?? 0), up: +(o.up ?? 0), near: +(o.near ?? 1) }); world.limit(); Object.assign(world.now, world.want); world.t = +(o.t ?? 3); world.frame(0); }
  }, o);
  files[i] = path.join(root, `shots/${tag}-${i}.png`);
  await t.screenshot({ path: files[i] });
  if (o.fps) { const n = await t.evaluate(() => new Promise((r) => { let n = 0; const s = performance.now(); const f = () => { world.frame(1 / 60); n++; performance.now() - s > 3000 ? r(n / 3) : requestAnimationFrame(f); }; f(); })); console.log('frames per second', n.toFixed(0), await t.evaluate(() => world.renderer.info.render)); }
  await t.close();
}));
await b.close();
if (files.length > 1) execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', `${files.map((_, i) => `[${i}]scale=960:540:force_original_aspect_ratio=decrease,pad=960:540[v${i}]`).join(';')};${files.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${files.length}:layout=${files.map((_, i) => `${(i % 2) * 960}_${Math.floor(i / 2) * 540}`).join('|')}`, out]);
else execFileSync('cp', [files[0], out]);
