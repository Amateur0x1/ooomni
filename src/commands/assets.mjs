import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HELP, printPage, unknownMessage } from '../help.mjs';
import { home } from '../workspace.mjs';

// The work is done by src/assets/assets.py (Python 3 standard library, plus Pillow for images).
const SCRIPT = fileURLToPath(new URL('../assets/assets.py', import.meta.url));

export async function runAssets(args) {
  if (!args.length) return printPage('assets');
  if (!Object.hasOwn(HELP.assets.subs, args[0])) throw new Error(unknownMessage(['assets'], args[0]));
  const res = spawnSync('python3', [SCRIPT, ...args], { stdio: 'inherit', env: { ...process.env, OOOMNI_HOME: home() } });
  if (res.error) throw new Error(`运行不了 python3，先装好 Python 3：${res.error.message}`);
  process.exitCode = res.status ?? 1;
}
