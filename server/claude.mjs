// Asks Claude through the Claude Code command already signed in on this
// computer. Only text, and pictures of generated worlds, are ever sent.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const MODEL = process.env.MOMENT_MODEL ?? 'claude-opus-5-6';
const empty = mkdtempSync(path.join(tmpdir(), 'moment-world-'));

export class ClaudeError extends Error {}

export function ask({ system, prompt, pictures = [], effort = 'medium', onText, signal }) {
  const env = { ...process.env };
  // When started from inside Claude Code, don't pass that session's settings on.
  for (const k of Object.keys(env)) if (k === 'CLAUDECODE' || k.startsWith('CLAUDE_CODE_')) delete env[k];
  const args = ['-p', '--model', MODEL, '--effort', effort, '--system-prompt', system, '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages', '--verbose'];
  return new Promise((resolve, reject) => {
    // Run from an empty folder, so no project notes leak into the request.
    const p = spawn(process.env.CLAUDE_COMMAND ?? 'claude', args, { cwd: empty, env, signal, stdio: ['pipe', 'pipe', 'pipe'] });
    let rest = '', all = '', result = null, errors = '';
    const late = setTimeout(() => { p.kill(); reject(new ClaudeError('Claude took longer than 10 minutes, so I stopped waiting. Try again.')); }, 600_000);
    p.stdout.setEncoding('utf8').on('data', (chunk) => {
      rest += chunk;
      const lines = rest.split('\n');
      rest = lines.pop();
      for (const line of lines) {
        let e;
        try { e = JSON.parse(line); } catch { continue; }
        const text = e.type === 'stream_event' && e.event.type === 'content_block_delta' && e.event.delta.type === 'text_delta' ? e.event.delta.text : '';
        if (text) { all += text; onText?.(all); }
        if (e.type === 'result') result = e;
      }
    });
    p.stderr.setEncoding('utf8').on('data', (d) => { errors = (errors + d).slice(-2000); });
    p.on('error', (e) => { clearTimeout(late); reject(e.name === 'AbortError' ? e : new ClaudeError(e.code === 'ENOENT' ? 'The "claude" command was not found. Install Claude Code, then try again.' : e.message)); });
    p.on('close', () => {
      clearTimeout(late);
      if (result && !result.is_error && (result.result || all)) return resolve(result.result || all);
      const why = String(result?.result || errors || 'no answer came back').trim().slice(0, 400);
      reject(new ClaudeError(/log ?in|auth|401|credential/i.test(why) ? `Claude Code needs you to sign in again. Run "claude" in a terminal, type /login, then try again. (${why})` : /limit/i.test(why) ? `Your Claude plan's limit has been reached. (${why})` : `Claude couldn't answer: ${why}`));
    });
    p.stdin.on('error', () => {});
    p.stdin.end(JSON.stringify({ type: 'user', message: { role: 'user', content: [...pictures.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: prompt }] } }) + '\n');
  });
}
