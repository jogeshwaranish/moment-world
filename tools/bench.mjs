// A plain stage for inspecting figures: bench.mjs out.png '<parts json file>' then camera views "x,y,z,tx,ty,tz" ...
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const [out, file, ...views] = process.argv.slice(2);
const root = path.join(import.meta.dirname, '..');
const js = (await build({ stdin: { resolveDir: path.join(root, 'src'), contents: `
import * as THREE from 'three'; import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildPart, furry } from './shapes.js'; import { person } from './person.js'; import { dog } from './dog.js';
const parts = ${await readFile(file, 'utf8')};
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(innerWidth, innerHeight); document.body.append(r.domElement);
r.shadowMap.enabled = true; r.toneMapping = THREE.ACESFilmicToneMapping; const s = new THREE.Scene(); s.background = new THREE.Color('#b9a9c9');
s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture; s.environmentIntensity = .35;
const k = new THREE.DirectionalLight('#ffd9b0', 3); k.position.set(3, 4, 2.5); k.castShadow = true; k.shadow.mapSize.set(2048,2048); Object.assign(k.shadow.camera,{left:-2,right:2,top:2,bottom:-2}); k.shadow.normalBias=.02; k.shadow.bias=-.0004; s.add(k, new THREE.HemisphereLight('#cfd6ff', '#a8785c', 1.4));
const f = new THREE.Mesh(new THREE.CircleGeometry(4, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#cbbfd4' })); f.receiveShadow = true; s.add(f);
const ctx = { named: {}, moves: [], mine: [], me: {}, breath: 4.8, build: buildPart, kinds: { person, dog, furry } };
for (const p of parts) s.add(buildPart(p, ctx));
const c = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, .02, 50);
window.shoot = (v, t) => { for (const m of ctx.moves) m(t); c.position.set(v[0], v[1], v[2]); c.lookAt(v[3], v[4], v[5]); r.render(s, c); return r.info.render.triangles; };
` }, bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
await writeFile(path.join(root, 'shots/bench.html'), `<body style="margin:0"><script>${js.replaceAll('</script', '<\\/script')}</script>`);
const b = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist', '--use-angle=gl-egl', '--enable-gpu'] });
const t = await b.newPage({ viewport: { width: 720, height: 560 } });
t.on('pageerror', (e) => console.log('page error:', e.message)); t.on('console', (m) => m.type() === 'error' && console.log(m.text()));
await t.goto('file://' + path.join(root, 'shots/bench.html'));
await t.waitForFunction('window.shoot', null, { timeout: 30000 });
const files = [];
for (const [i, v] of views.entries()) { console.log('triangles', await t.evaluate(([v]) => window.shoot(v, 2.2), [v.split(',').map(Number)])); files.push(path.join(root, `shots/bench${i}.png`)); await t.screenshot({ path: files[i] }); }
await b.close();
const n = files.length, cols = n > 1 ? 2 : 1, rows = Math.ceil(n / cols);
execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap((f) => ['-i', f]), '-filter_complex', n > 1 ? `${files.map((_, i) => `[${i}]`).join('')}xstack=inputs=${n}:layout=${files.map((_, i) => `${(i % 2) * 720}_${Math.floor(i / 2) * 560}`).join('|')}` : 'null', out]);
