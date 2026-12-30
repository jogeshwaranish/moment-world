// Shows the website on this computer, with the same rules and server code Vercel uses.
//   npm run site               the real thing, with the OpenRouter key saved by: npm run key
//   npm run site -- --pretend  a stand-in for OpenRouter, for testing without a key
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { site, out } from './build.mjs';

const root = path.join(import.meta.dirname, '..'), PORT = Number(process.env.PORT ?? 4748), pretend = process.argv.includes('--pretend');
if (pretend) Object.assign(process.env, { OPENROUTER_URL: await (await import('../tools/pretend.mjs')).pretend(PORT + 1), OPENROUTER_API_KEY: 'pretend-key' });
else try { process.loadEnvFile(path.join(root, '.env.site')); } catch { /* no such file yet */ }
if (!process.env.OPENROUTER_API_KEY) console.log('There is no OpenRouter key yet, so only the example worlds will work. Add one with: npm run key\n');
const api = await import('../api/ai.js'); // after the settings above, which it reads
await site();
const { headers } = JSON.parse(await readFile(path.join(root, 'vercel.json'), 'utf8'));
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', wasm: 'application/wasm', jpg: 'image/jpeg' };
http.createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(out, url === '/' ? 'index.html' : url);
  for (const h of headers) if (new RegExp(`^${h.source}$`).test(url)) for (const { key, value } of h.headers) res.setHeader(key, value);
  if (url === '/api/ai') {
    const gone = new AbortController(); res.on('close', () => gone.abort());
    if (!api[req.method]) { res.writeHead(405); return res.end(); }
    const body = req.method === 'POST' ? Buffer.concat(await Array.fromAsync(req)) : undefined;
    const r = await api[req.method](new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress }, body, signal: gone.signal }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    try { for await (const part of r.body) res.write(part); } catch { /* the visitor has gone */ }
    return res.end();
  }
  try { if (!file.startsWith(out + path.sep)) throw 0; const data = await readFile(file); res.writeHead(200, { 'content-type': TYPES[file.split('.').pop()] ?? 'application/octet-stream' }); res.end(data); } catch { res.writeHead(404); res.end('Not found'); }
}).listen(PORT, '127.0.0.1', () => console.log(`The website is running at http://localhost:${PORT}${pretend ? ' with a pretend OpenRouter' : ''}\nPress Ctrl+C to stop it.`));
