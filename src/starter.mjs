// The starter pack: sounds and skills for a new content folder. It is its own npm package (ooomni-starter),
// so the program stays small. Used by `ooomni starter`, `ooomni init` and Studio.
// What the user changed is never overwritten, and what they deleted does not come back.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { home, readJson } from './workspace.mjs';

export const PACK = 'ooomni-starter';
const RECORD = '.ooomni-starter.json';
const run = promisify(execFile);
const sha1 = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
const writeJson = (file, data, indent) => {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, indent));
  fs.renameSync(`${file}.tmp`, file);
};
export const installed = (root = home()) => readJson(path.join(root, RECORD))?.version || '';

/** Only plain files in audio/ and skills/<name>/ are taken from a pack. */
function listFiles(pack) {
  const files = [];
  for (const top of ['audio', 'skills']) {
    if (!fs.existsSync(path.join(pack, top))) continue;
    for (const d of fs.readdirSync(path.join(pack, top), { recursive: true, withFileTypes: true })) {
      if (!d.isFile() || d.name.startsWith('.')) continue;
      const key = path.relative(pack, path.join(d.parentPath || d.path, d.name)).split(path.sep).join('/');
      if (key.split('/').length > 2) files.push(key);
    }
  }
  return files.sort();
}
/** A skill works as a whole, so it is updated as a whole. Every sound stands alone. */
const unitOf = (key) => (key.startsWith('skills/') ? key.split('/').slice(0, 2).join('/') : key);

/** False when a link on the way would lead out of the content folder. */
function inside(root, key) {
  let at = path.dirname(path.join(root, key));
  while (!fs.existsSync(at)) at = path.dirname(at);
  const real = fs.realpathSync(at);
  const top = fs.realpathSync(root);
  return real === top || real.startsWith(top + path.sep);
}

/** Puts an unpacked pack into the content folder. With check, only says what would happen. */
export function applyPack(pack, { root = home(), check = false } = {}) {
  const info = readJson(path.join(pack, 'package.json'));
  if (info?.name !== PACK || !info.version) throw new Error(`这不是上手包：${pack}`);
  const old = readJson(path.join(root, RECORD))?.files || {};
  const yours = new Set(info.ooomni?.yours || []);
  const units = new Map();
  for (const key of listFiles(pack)) units.set(unitOf(key), [...(units.get(unitOf(key)) || []), key]);

  const result = { version: info.version, from: installed(root), added: [], updated: [], same: [], kept: [], deleted: [] };
  const record = { ...old };
  const copies = [];
  const gone = [];
  for (const [unit, keys] of units) {
    const at = (key) => path.join(root, key);
    const known = Object.keys(old).filter((k) => unitOf(k) === unit);
    const exists = fs.existsSync(at(unit));
    if (!exists && known.length) { result.deleted.push(unit); continue; }
    if (!keys.every((k) => inside(root, k))) { result.kept.push(unit); continue; }
    const fresh = new Map(keys.map((k) => [k, sha1(path.join(pack, k))]));
    const now = new Map([...new Set([...keys, ...known])].map((k) => [k, fs.existsSync(at(k)) ? sha1(at(k)) : '']));
    // Changed by the user: not what we put there, and not what the pack holds either
    const touched = exists && [...now].some(([k, sum]) => !yours.has(k) && sum !== fresh.get(k) && (k in old ? sum !== old[k] : sum));
    if (touched) { result.kept.push(unit); continue; }
    const todo = keys.filter((k) => now.get(k) !== fresh.get(k) && !(yours.has(k) && (now.get(k) || k in old)));
    const drop = known.filter((k) => !fresh.has(k) && now.get(k) && !yours.has(k));
    for (const k of keys) record[k] = fresh.get(k);
    for (const k of drop) delete record[k];
    copies.push(...todo);
    gone.push(...drop);
    result[!exists ? 'added' : todo.length || drop.length ? 'updated' : 'same'].push(unit);
  }
  if (check) return result;

  for (const key of copies) {
    const to = path.join(root, key);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(pack, key), `${to}.part`);
    fs.renameSync(`${to}.part`, to);
  }
  for (const key of gone) fs.rmSync(path.join(root, key), { force: true });
  // Tags for the sounds that are there and have none yet
  const file = path.join(root, 'catalog.json');
  const catalog = fs.existsSync(file) ? readJson(file) : { version: 1, assets: {} };
  const tags = readJson(path.join(pack, 'catalog.json'))?.assets || {};
  const missing = Object.keys(tags).filter((k) => units.has(k) && !result.kept.includes(k) && fs.existsSync(path.join(root, k)) && !catalog?.assets?.[k]);
  if (missing.length) {
    if (!catalog?.assets) throw new Error('文件放好了，但 catalog.json 读不出来，标签没有加上。修好它再运行一次');
    for (const k of missing) catalog.assets[k] = tags[k];
    catalog.assets = Object.fromEntries(Object.entries(catalog.assets).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    writeJson(file, catalog, 1);
  }
  writeJson(path.join(root, RECORD), { version: info.version, files: record }, 1);
  return result;
}

/** Downloads the newest pack with the user's own npm settings, so a mirror works here too. */
async function download(tmp) {
  const win = process.platform === 'win32';
  let out;
  try {
    ({ stdout: out } = await run('npm', ['pack', `${PACK}@latest`, '--loglevel=error'], { cwd: tmp, shell: win, timeout: 300_000 }));
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error('没有找到 npm，它是跟 Node.js 一起装的');
    const why = /E404/.test(e.stderr) ? 'npm 上还没有这个包，用镜像的话可能还没同步过来' : (e.stderr || '').trim().split('\n')[0] || '太久没有回应';
    throw new Error(`上手包没有下载下来，什么都没有改：${why}。国内慢的话，可以换 npm 镜像再试，见 README 里「在国内安装」`);
  }
  return path.join(tmp, path.basename(out.trim().split('\n').at(-1)));
}

/** from: a folder or a .tgz instead of npm. */
export async function installStarter({ from = '', check = false } = {}) {
  const root = home();
  if (from && fs.existsSync(from) && fs.statSync(from).isDirectory()) return applyPack(path.resolve(from), { root, check });
  if (from && !fs.existsSync(from)) throw new Error(`没有这个文件：${from}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-starter-'));
  try {
    const file = from ? path.resolve(from) : await download(tmp);
    fs.mkdirSync(path.join(tmp, 'out'));
    // Relative names: on Windows, some tar versions read C: as a remote host
    fs.copyFileSync(file, path.join(tmp, 'out', 'pack.tgz'));
    try {
      await run('tar', ['-xzf', 'pack.tgz'], { cwd: path.join(tmp, 'out') });
    } catch (e) {
      throw new Error(e.code === 'ENOENT' ? '电脑上没有 tar，解不开上手包' : '上手包解不开，可能没有下载完整，再试一次');
    }
    return applyPack(path.join(tmp, 'out', 'package'), { root, check });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
