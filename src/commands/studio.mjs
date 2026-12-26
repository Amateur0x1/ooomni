import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HELP, unknownMessage } from '../help.mjs';
import { createService } from '../service.mjs';
import { CMD, CONFIG, home, PROGRAM, short } from '../workspace.mjs';

export const PORT = Number(process.env.PORT) || 24900;
const BIN = fileURLToPath(new URL('../../bin/ooomni.mjs', import.meta.url));

export const studio = () =>
  createService({
    name: 'studio',
    app: 'ooomni',
    port: PORT,
    dir: path.dirname(CONFIG),
    command: [BIN, 'studio', 'run'],
    login: { args: [BIN, 'studio'], env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('OOOMNI_'))) },
  });

function ready() {
  const root = home();
  if (!fs.existsSync(path.join(PROGRAM, 'studio', 'dist', 'index.html'))) throw new Error(`Studio 的网页还没有打包。先运行：cd "${PROGRAM}"，再依次运行 npm install 和 npm run build`);
  // The keeper runs from another folder, so the content folder found here is passed on.
  process.env.OOOMNI_HOME = root;
  return root;
}

export async function runStudio(args) {
  const [sub = 'start', ...rest] = args;
  if (!Object.hasOwn(HELP.studio.subs, sub)) throw new Error(unknownMessage(['studio'], sub));
  if (sub === 'autostart' ? !['on', 'off'].includes(rest[0]) || rest.length > 1 : rest.length) throw new Error(`参数不对，见 ${CMD} studio ${sub} --help`);
  if (sub === 'stop' || sub === 'status') return studio()[sub]();
  if (sub === 'autostart' && rest[0] === 'off') return studio().autostart('off');

  const root = ready();
  console.log(`内容文件夹：${short(root)}`);
  if (sub === 'run') return void (await import('../../studio/server.mjs'));
  if (sub === 'autostart') return studio().autostart('on');
  await studio()[sub]();
}
