// A local web page that stays open in the background: start, stop, restart, status, autostart.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KEEP = fileURLToPath(new URL('./keep.mjs', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const xml = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * app: what /api/health answers, so another program on the same port is never mistaken for it
 * command: node arguments that run the server in the foreground
 * login: node arguments that run `start`, and the environment it needs at login
 */
export function createService({ name, app, port, dir, command, login, say = console.log }) {
  const state = path.join(dir, `${name}.json`);
  const log = path.join(dir, `${name}.log`);
  const url = `http://127.0.0.1:${port}`;
  const label = `com.${app}.${name}`;
  const plist = path.join(os.homedir(), 'Library', 'LaunchAgents', `${label}.plist`);

  /** 'up', 'other' (someone else has the port) or 'down' */
  async function health() {
    try {
      const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(3000) });
      return (await res.json().catch(() => ({}))).app === app ? 'up' : 'other';
    } catch (e) {
      return e.name === 'TimeoutError' ? 'other' : 'down';
    }
  }

  /** The keeper's pid, only if that process really is our keeper: pids get reused */
  function keeper() {
    let pid;
    try {
      pid = Number(JSON.parse(fs.readFileSync(state, 'utf8')).pid);
      if (!Number.isInteger(pid) || pid < 2) return 0;
      process.kill(pid, 0);
    } catch {
      return 0;
    }
    if (process.platform === 'win32') return pid;
    const { stdout } = spawnSync('ps', ['-ww', '-p', String(pid), '-o', 'args='], { encoding: 'utf8' });
    return stdout.includes(KEEP) && stdout.includes(state) ? pid : 0;
  }

  async function kill(pid) {
    process.kill(pid, 'SIGTERM');
    for (let i = 0; i < 50 && keeper() === pid; i++) await sleep(100);
    if (keeper() === pid) process.kill(pid, 'SIGKILL');
  }

  async function start() {
    const now = await health();
    if (now === 'up') return say(`已经开着：${url}`);
    if (now === 'other') throw new Error(`端口 ${port} 被别的程序占着，先把它关掉`);
    const old = keeper();
    if (old) await kill(old);

    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(log) && fs.statSync(log).size > 1 << 20) fs.rmSync(log);
    const from = fs.existsSync(log) ? fs.statSync(log).size : 0;
    const out = fs.openSync(log, 'a');
    let gone = false;
    const child = spawn(process.execPath, [KEEP, state, ...command], { detached: true, stdio: ['ignore', out, out], cwd: os.homedir(), env: { ...process.env, PORT: String(port) } });
    fs.closeSync(out);
    child.on('exit', () => (gone = true));
    for (let i = 0; i < 100 && !gone; i++) {
      await sleep(150);
      if ((await health()) === 'up') {
        child.unref();
        return say(`开好了，在后台一直运行：${url}`);
      }
    }
    if (!gone) await kill(child.pid);
    throw new Error(`没能打开：\n${fs.readFileSync(log).subarray(from).toString().trim().split('\n').slice(-8).join('\n')}`);
  }

  async function stop() {
    const pid = keeper();
    if (pid) await kill(pid);
    const now = await health();
    if (now === 'up') throw new Error(`${url} 还开着，但不是在后台启动的。到打开它的那个终端里按 Ctrl+C`);
    say(pid ? '停掉了' : '本来就没开');
  }

  async function status() {
    const now = await health();
    const pid = keeper();
    say(now === 'up' ? `开着：${url}${pid ? '（后台）' : '（在某个终端里）'}` : now === 'other' ? `没开，端口 ${port} 被别的程序占着` : pid ? `出了问题，正在重试。看记录：${log}` : '没开');
    say(`开机自动打开：${fs.existsSync(plist) ? '是' : '否'}`);
    say(`运行记录：${log}`);
    if (now !== 'up') process.exitCode = 1;
  }

  async function autostart(want) {
    if (process.platform !== 'darwin') throw new Error('开机自动打开现在只支持 macOS');
    if (want === 'off') {
      fs.rmSync(plist, { force: true });
      return say('以后开机不会自动打开。现在开着的不受影响');
    }
    const strings = (list) => list.map((s) => `    <string>${xml(s)}</string>`).join('\n');
    const env = Object.entries({ PATH: process.env.PATH, ...login.env }).filter(([, v]) => v);
    fs.mkdirSync(path.dirname(plist), { recursive: true });
    // It only runs `start` once at login; the keeper it leaves behind does the rest.
    fs.writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${xml(label)}</string>
  <key>ProgramArguments</key>
  <array>
${strings([process.execPath, ...login.args])}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${env.map(([k, v]) => `    <key>${xml(k)}</key><string>${xml(v)}</string>`).join('\n')}
  </dict>
  <key>RunAtLoad</key><true/>
  <key>AbandonProcessGroup</key><true/>
</dict>
</plist>
`);
    say('以后登录这台电脑就会自动打开');
    await start();
  }

  return { url, health, start, stop, status, autostart, running: () => Boolean(keeper()), restart: async () => {
    const pid = keeper();
    if (pid) await kill(pid);
    if ((await health()) === 'up') await stop(); // says how to stop one that runs in a terminal
    await start();
  } };
}
