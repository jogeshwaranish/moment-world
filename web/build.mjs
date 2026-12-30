// Builds the website's pages into dist/. Vercel runs this too, and adds api/ai.js.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..'), at = (...p) => path.join(root, ...p);
export const out = path.resolve(process.env.OUT ?? at('dist'));
export async function site() {
  if (!path.basename(out).startsWith('dist')) throw new Error('OUT must be a folder whose name starts with "dist", because it is emptied first.');
  await rm(out, { recursive: true, force: true }); await mkdir(path.join(out, 'voice'), { recursive: true });
  const shared = { bundle: true, minify: true, logLevel: 'warning' };
  await build({ ...shared, entryPoints: [at('app/app.js')], outdir: out, format: 'iife', loader: { '.woff2': 'dataurl' }, alias: { 'moment-backend': at('web/backend.js') } });
  // The speech reader is separate, so it only loads for people who use their voice.
  await build({ ...shared, entryPoints: [at('web/listen.js')], outfile: path.join(out, 'voice/listen.js'), format: 'esm', platform: 'browser', conditions: ['browser', 'import'], alias: { 'onnxruntime-web/webgpu': 'onnxruntime-web/wasm' } });
  const ort = at('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded');
  await cp(`${ort}.mjs`, path.join(out, 'voice/ort.mjs')); await cp(`${ort}.wasm`, path.join(out, 'voice/ort.wasm'));
  await cp(at('web/examples'), path.join(out, 'examples'), { recursive: true, filter: (f) => !f.endsWith('.json') });
  const html = await readFile(at('app/index.html'), 'utf8');
  await writeFile(path.join(out, 'index.html'), html.replace('<link rel="stylesheet"', () => '<meta name="description" content="Describe a moment you remember or wish for, and step inside it: a small 3D world built from simple shapes.">\n<link rel="stylesheet"'));
}
if (process.argv[1] === import.meta.filename) await site();
