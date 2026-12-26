// Where the user's content lives. The program and the content are always two different folders.
//   1. OOOMNI_HOME      2. the nearest folder above here that has ooomni.json      3. the folder bound by `ooomni init`
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** How the user calls this program. Another CLI that passes commands through sets it, so help shows what really works. */
export const CMD = process.env.OOOMNI_COMMAND || 'ooomni';
export const PROGRAM = fs.realpathSync(fileURLToPath(new URL('..', import.meta.url)));
export const MARKER = 'ooomni.json';
export const CONFIG = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'ooomni', 'config.json');

export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function findHome(from = process.cwd()) {
  if (process.env.OOOMNI_HOME) return { dir: path.resolve(process.env.OOOMNI_HOME), by: 'OOOMNI_HOME' };
  for (let dir = path.resolve(from); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, MARKER))) return { dir, by: MARKER };
    if (dir === path.dirname(dir)) break;
  }
  const bound = readJson(CONFIG)?.home;
  return bound ? { dir: bound, by: 'init' } : null;
}

export function home() {
  const found = findHome();
  if (!found) throw new Error(`还没有绑定内容文件夹。先运行：${CMD} init <文件夹>`);
  if (!fs.existsSync(found.dir)) throw new Error(`内容文件夹不见了：${found.dir}。移动过的话，重新运行 ${CMD} init <新位置>`);
  return found.dir;
}

export const short = (dir) => (dir === os.homedir() || dir.startsWith(os.homedir() + path.sep) ? `~${dir.slice(os.homedir().length)}` : dir);
export const mediaRoot = () => path.join(home(), 'media');
export const accountIds = () => {
  try {
    return fs.readdirSync(mediaRoot(), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort();
  } catch {
    return [];
  }
};
export function needAccount(id) {
  const all = accountIds();
  if (!id && all.length === 1) return all[0];
  if (!id) throw new Error(all.length ? `要写是哪个账号：-a <${all.join(' | ')}>` : `还没有账号，先建一个：${CMD} account add <id> "<名字>"`);
  if (!all.includes(id)) throw new Error(`没有账号「${id}」。${all.length ? `现有：${all.join('、')}` : `先建一个：${CMD} account add <id> "<名字>"`}`);
  return id;
}

/** Skills that belong to the content folder, plus any folders in OOOMNI_SKILLS (separated like PATH). */
export function skillRoots(root = home()) {
  let ids = [];
  try {
    ids = fs.readdirSync(path.join(root, 'media'), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name);
  } catch {
    // no media folder yet
  }
  return [
    ...ids.map((id) => ({ dir: path.join(root, 'media', id, 'skills'), account: id })),
    ...[path.join(root, 'skills'), ...(process.env.OOOMNI_SKILLS || '').split(path.delimiter).filter(Boolean)].map((dir) => ({ dir, account: '' })),
  ];
}
