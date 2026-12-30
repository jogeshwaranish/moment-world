// A stand-in for OpenRouter, for testing the website without a key. What someone
// writes can make it misbehave, so many tests can run side by side:
//   "... pretend:glm=busy,intellect=down"  or  "pretend:all=daily"
//   behaviours: ok busy down cut policy broken badpart slow silent thinks crawl picky,
//   and for all: daily minute refused broke
// "pretend:first=cut" makes only the first request with that id misbehave.
// PRETEND_SPEED='{"glm":8}' reports a speed (tokens a second) for models with that name.
// "world:gaming" is answered with tools/worlds/gaming.json. A change that says
// 'pretend answers {...}' gets just that back.
// "id:abc" in the text lets a test read back what was asked: GET /pretend?id=abc
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const here = import.meta.dirname, wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function pretend(port) {
  const models = await readFile(path.join(here, 'pretend-models.json')), { said, ...world } = JSON.parse(await readFile(path.join(here, '../web/examples/bonfire.json'), 'utf8'));
  const log = {}, left = Number(process.env.PRETEND_LEFT ?? 50);
  http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), send = (code, v) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); }, no = (code, message) => send(code, { error: { code, message } });
    if (url.pathname === '/pretend') return send(200, log[url.searchParams.get('id')] ?? []);
    if (url.pathname === '/api/v1/models') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(models); }
    if (url.pathname.endsWith('/endpoints')) {
      const speed = Object.entries(JSON.parse(process.env.PRETEND_SPEED ?? '{}')).find(([k]) => url.pathname.includes(k))?.[1], p50 = (v) => (v ? { p50: v, p75: v, p90: v, p99: v } : null);
      return send(200, { data: { endpoints: [{ uptime_last_30m: url.pathname.includes('ultra') ? 0 : 100, throughput_last_30m: p50(speed), latency_last_30m: p50(speed && 900) }] } });
    }
    if (req.headers.authorization !== 'Bearer pretend-key') return no(401, 'User not found.');
    if (url.pathname === '/api/v1/key') return send(200, { data: { limit: 1, limit_remaining: 1, is_free_tier: true, free_model_daily_requests: { used: 50 - left, limit: 50, remaining: left } } });
    if (url.pathname !== '/api/v1/chat/completions') return no(404, 'Not found');
    const b = JSON.parse(Buffer.concat(await Array.fromAsync(req)).toString()), last = b.messages.at(-1).content, text = typeof last === 'string' ? last : last[0].text;
    const mood = Object.fromEntries((/pretend:([\w.=,-]+)/.exec(text)?.[1] ?? '').split(',').map((x) => x.split('='))), past = (log[/id:(\w+)/.exec(text)?.[1]] ??= []), how = (!past.length && mood.first) || mood.all || Object.entries(mood).find(([k]) => k && b.model.includes(k))?.[1] || 'ok';
    const note = { model: b.model, how, keep: b.provider?.data_collection, pictures: Array.isArray(last) ? last.length - 1 : 0, json: !!b.response_format, think: b.reasoning?.effort ?? null, guide: b.messages[0].role === 'system' && b.messages[0].content.length, skin: /skin tone is (#\w+)/.exec(text)?.[1] ?? null, knows: /already knows their hair/.test(text), finished: false };
    past.push(note);
    if (how === 'refused') return no(401, 'User not found.');
    if (how === 'broke') return no(402, 'Insufficient credits');
    if (how === 'daily') return no(429, 'Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day');
    if (how === 'minute') return no(429, 'Rate limit exceeded: free-models-per-min.');
    if (how === 'busy') return no(429, 'Provider returned error');
    if (how === 'down') return req.socket.destroy();
    if (how === 'policy' && b.provider?.data_collection === 'deny') return no(404, 'No endpoints found matching your data policy.');
    if (how === 'picky' && (b.reasoning || b.response_format)) return no(400, 'Unsupported parameter.');
    const named = /world:([a-z]+)/.exec(text)?.[1], given = /pretend answers (\{.*\})\n<\/wish>/s.exec(text)?.[1];
    let answer = named ? JSON.parse(await readFile(path.join(here, `worlds/${named}.json`), 'utf8')) : structuredClone(world);
    if (/What they want changed/.test(text)) answer = given ? JSON.parse(given) : { note: 'I made it snow.', set: { weather: { kind: 'snow' } } };
    if (/The pictures show how it really looks/.test(text)) answer = { note: 'nothing' };
    if (how === 'badpart' && answer.parts) { answer.parts[1] = { kind: 'spaceship', name: 'oops', at: [0, 0, 0] }; answer.shots[0].at = 'nowhere'; }
    const out = how === 'broken' ? 'Here is a lovely poem instead.' : '```json\n' + JSON.stringify(answer).replace(/}$/, ',}') + '\n```'; // fences and a stray comma, as small models like to do
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(': OPENROUTER PROCESSING\n\n');
    const say = (delta, end = null) => res.write(`data: ${JSON.stringify({ choices: [{ delta, finish_reason: end }] })}\n\n`);
    while (how === 'silent' && !res.destroyed) { res.write(': OPENROUTER PROCESSING\n\n'); await wait(1000); }
    do { say({ reasoning: 'Thinking.' }); await wait(300); } while (how === 'thinks' && !res.destroyed);
    const n = Math.ceil(out.length / 60);
    for (let i = 0; i < 60; i++) {
      if (res.destroyed) { note.left = true; return; }
      if (how === 'cut' && i === 30) { res.write(`data: ${JSON.stringify({ error: { code: 502, message: 'Provider disconnected' }, choices: [{ delta: {}, finish_reason: 'error' }] })}\n\n`); return res.end(); }
      say({ content: out.slice(i * n, (i + 1) * n) }); await wait(how === 'crawl' ? 9000 : how === 'slow' ? 200 : 25);
    }
    note.finished = true; say({}, 'stop'); res.end('data: [DONE]\n\n');
  }).listen(port, '127.0.0.1');
  return `http://localhost:${port}`;
}
