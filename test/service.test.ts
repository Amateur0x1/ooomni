import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-service-')));
const PORT = 20000 + (process.pid % 20000);
const env = { ...process.env, PORT: String(PORT), HOME: tmp, USERPROFILE: tmp, XDG_CONFIG_HOME: '', OOOMNI_COMMAND: '', OOOMNI_HOME: '' };
const state = path.join(tmp, '.config', 'ooomni', 'studio.json');
// Its own small server: this is about staying open, not about the pages
const app = path.join(tmp, 'app.mjs');
fs.writeFileSync(app, `import http from 'node:http'
if (process.env.BROKEN) { console.error('broken on purpose'); process.exit(78) }
http.createServer((q, r) => { if (q.url === '/crash') process.exit(3); r.end(JSON.stringify({ app: 'demo', pid: process.pid })) }).listen(process.env.PORT, '127.0.0.1')`);
const driver = path.join(tmp, 'driver.mjs');
fs.writeFileSync(driver, `import { createService } from ${JSON.stringify(path.join(root, 'src', 'service.mjs'))}
const s = createService({ name: 'studio', app: 'demo', port: ${PORT}, dir: ${JSON.stringify(path.dirname(state))}, command: [${JSON.stringify(app)}], login: { args: [] } })
try { await s[process.argv[2]](process.argv[3]) } catch (e) { console.error(e.message); process.exitCode = 1 }`);
const run = (args: string[], extra: Record<string, string> = {}): Promise<{ code: number | null; out: string }> =>
  new Promise((resolve) => {
    const c = spawn(process.execPath, [driver, ...args], { env: { ...env, ...extra } });
    let out = '';
    c.stdout.on('data', (d) => (out += d));
    c.stderr.on('data', (d) => (out += d));
    c.on('close', (code) => resolve({ code, out }));
  });
const ask = (p = '/api/health') => fetch(`http://127.0.0.1:${PORT}${p}`).then((r) => r.json()).catch(() => null);
afterAll(async () => {
  await run(['stop']);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('stays open after start returns, once only, and comes back after a crash', async () => {
  assert.equal((await run(['start'])).code, 0);
  const first = await ask();
  assert.equal(first.app, 'demo');
  assert.match((await run(['start'])).out, /已经开着/);
  assert.equal((await ask()).pid, first.pid);
  await ask('/crash');
  let again = null;
  for (let i = 0; i < 40 && !again; i++) {
    await new Promise((r) => setTimeout(r, 150));
    again = await ask();
  }
  assert.ok(again && again.pid !== first.pid);
  assert.equal((await run(['restart'])).code, 0);
  assert.notEqual((await ask()).pid, again.pid);
  assert.match((await run(['status'])).out, /开着.*后台/);
  assert.equal((await run(['stop'])).code, 0);
  assert.equal(await ask(), null);
  assert.equal(fs.existsSync(state), false);
});

test('a server that cannot start says why and leaves nothing behind', async () => {
  const r = await run(['start'], { BROKEN: '1' });
  assert.equal(r.code, 1);
  assert.match(r.out, /broken on purpose/);
  assert.equal(fs.existsSync(state), false);
});

test('never touches a process or a port that is not its own', async () => {
  const other = http.createServer((q, r) => r.end('hello')).listen(PORT, '127.0.0.1');
  await new Promise((r) => other.once('listening', r));
  fs.writeFileSync(state, JSON.stringify({ pid: process.pid })); // an old file whose pid now belongs to someone else
  assert.match((await run(['start'])).out, /被别的程序占着/);
  await run(['stop']);
  assert.equal(await (await fetch(`http://127.0.0.1:${PORT}/`)).text(), 'hello');
  await new Promise((r) => (other.close(r), other.closeAllConnections()));
});

test('ooomni studio only takes known words, and a missing OOOMNI_HOME is an error', () => {
  const cli = (...a) => spawnSync(process.execPath, [path.join(root, 'bin', 'ooomni.mjs'), 'studio', ...a], { env, cwd: tmp, encoding: 'utf8' });
  assert.equal(cli('sotp').status, 1);
  assert.equal(cli('autostart').status, 1);
  const gone = spawnSync(process.execPath, [path.join(root, 'bin', 'ooomni.mjs'), 'studio', 'start'], { env: { ...env, OOOMNI_HOME: path.join(tmp, 'gone') }, encoding: 'utf8' });
  assert.equal(gone.status, 1);
  assert.match(gone.stderr, /OOOMNI_HOME/);
  assert.equal(cli('status').status, 1);
});
