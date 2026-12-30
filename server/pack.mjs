// Bundles the screens. The same code runs in the app and in a saved single file.
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const app = path.join(import.meta.dirname, '../app');
export async function pack() {
  const r = await build({ entryPoints: [path.join(app, 'app.js')], bundle: true, minify: true, write: false, outdir: '/out', format: 'iife', loader: { '.woff2': 'dataurl' }, alias: { 'moment-backend': path.join(app, 'backend.js') } });
  const get = (end) => r.outputFiles.find((f) => f.path.endsWith(end)).text;
  return { html: await readFile(path.join(app, 'index.html'), 'utf8'), js: get('.js'), css: get('.css') };
}
