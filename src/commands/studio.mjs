import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HELP, unknownMessage } from '../help.mjs';
import { createService } from '../service.mjs';
import { CMD, CONFIG, findHome, PROGRAM, short } from '../workspace.mjs';

export const PORT = Number(process.env.PORT) || 24900;
const BIN = fileURLToPath(new URL('../../bin/ooomni.mjs', import.meta.url));

export const studio = (say) =>
  createService({
    say,
    name: 'studio',
    app: 'ooomni',
    port: PORT,
    dir: path.dirname(CONFIG),
    command: [BIN, 'studio', 'run'],
    login: { args: [BIN, 'studio', 'start'], env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('OOOMNI_'))) },
  });

/** The content folder, or null when there is none yet: then the page itself asks for one. */
export function ready() {
  if (!fs.existsSync(path.join(PROGRAM, 'studio', 'dist', 'index.html'))) throw new Error(`Studio 的网页还没有打包。先运行：cd "${PROGRAM}"，再依次运行 npm install 和 npm run build`);
  const found = findHome();
  if (!found) return null;
  if (!fs.existsSync(found.dir)) {
    // The page cannot change an environment variable, so it cannot fix this one.
    if (found.by === 'OOOMNI_HOME') throw new Error(`环境变量 OOOMNI_HOME 指着的文件夹不存在：${found.dir}`);
    return null;
  }
  // The keeper runs from another folder, so the content folder found here is passed on.
  process.env.OOOMNI_HOME = found.dir;
  return found.dir;
}

/** Opens the page in the user's browser. Nothing depends on it, so a computer without one is fine. */
export function openPage(url) {
  const [bin, args] = { darwin: ['open', [url]], win32: ['explorer.exe', [url]] }[process.platform] || ['xdg-open', [url]];
  spawn(bin, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

export async function runStudio(args) {
  const [sub = 'open', ...rest] = args;
  if (!Object.hasOwn(HELP.studio.subs, sub)) throw new Error(unknownMessage(['studio'], sub));
  if (sub === 'autostart' ? !['on', 'off'].includes(rest[0]) || rest.length > 1 : rest.length) throw new Error(`参数不对，见 ${CMD} studio ${sub} --help`);
  if (sub === 'stop' || sub === 'status') return studio()[sub]();
  if (sub === 'autostart' && rest[0] === 'off') return studio().autostart('off');

  const root = ready();
  console.log(root ? `内容文件夹：${short(root)}` : '还没有内容文件夹，在打开的网页里选一个');
  if (sub === 'run') {
    if (root) await import('../../studio/server.mjs');
    else (await import('../../studio/setup.mjs')).startSetup(PORT);
    return;
  }
  if (sub === 'autostart') return studio().autostart('on');
  if (sub !== 'open') return studio()[sub]();
  await studio().start();
  openPage(studio().url);
}
