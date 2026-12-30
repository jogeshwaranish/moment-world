// Uses the app like a person would: try.mjs name [steps...]   e.g. try.mjs a "make:text" "change:text" "open:0" "wait:5" "shot"
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
const [name, ...steps] = process.argv.slice(2), size = (process.env.SIZE ?? '1440x810').split('x').map(Number), url = process.env.URL ?? 'http://localhost:4747';
await mkdir('shots', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist', '--use-angle=gl-egl', '--enable-gpu', '--autoplay-policy=user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(process.env.MIC ? [`--use-file-for-fake-audio-capture=${process.env.MIC}`] : [])] });
const p = await b.newPage({ viewport: { width: size[0], height: size[1] }, hasTouch: size[0] < 600 });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message)); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall/.test(m.text()) && console.log(m.type(), m.text().slice(0, 300)));
p.on('request', (r) => !r.url().startsWith(url) && !/^(data|blob|file):/.test(r.url()) && console.log('OUTSIDE REQUEST', r.url()));
await p.goto(url); await p.waitForFunction(() => window.momentWorld && !document.body.classList.contains('starting'), null, { timeout: 30000 });
let n = 0; const began = Date.now(), at = () => `${((Date.now() - began) / 1000).toFixed(0)} s`;
for (const s of steps) {
  const [what, ...r] = s.split(':'), v = r.join(':');
  if (what === 'shot') await p.screenshot({ path: `shots/${name}-${n++}.png` });
  if (what === 'wait') await p.waitForTimeout(Number(v) * 1000);
  if (what === 'open') await p.locator('#shelf button').nth(Number(v)).click();
  if (what === 'click') await p.click(v);
  if (what === 'press') await p.keyboard.press(v);
  if (what === 'eval') console.log(v.slice(0, 60), '=>', JSON.stringify(await p.evaluate(v)));
  if (what === 'make' || what === 'change') {
    await p.fill(what === 'make' ? '#said' : '#wish', v); await p.click(what === 'make' ? '#build' : '#change button');
    let last = ''; for (;;) { const [step, cls, note] = await p.evaluate(() => [document.querySelector('#step').textContent, document.body.className, document.querySelector('#note.on')?.textContent]); if (step !== last) { console.log(at(), step); last = step; if (process.env.WATCH && /^Adding/.test(step) && Math.random() < 0.12) await p.screenshot({ path: `shots/${name}-making-${n++}.png` }); } if (!cls.includes('making')) { console.log(at(), 'finished on', cls, note ?? ''); break; } await p.waitForTimeout(150); }
    await p.waitForTimeout(700);
  }
}
await b.close();
