// The starter pack: sounds and skills for a new content folder. It is the starter/ folder of this
// repository, downloaded from GitHub, so it grows without a new version of the program. Used by `ooomni starter`, `ooomni init` and Studio.
// What the user changed is never overwritten, and what they deleted does not come back.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { CMD, home, readJson } from './workspace.mjs';

const RECORD = '.ooomni-starter.json';
/** Files the user writes in: put there once, never updated. */
const YOURS = ['skills/hit-check/references/记录.md'];
const run = promisify(execFile);
const sha1 = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
const writeJson = (file, data, indent) => {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, indent));
  fs.renameSync(`${file}.tmp`, file);
};
export const installed = (root = home()) => fs.existsSync(path.join(root, RECORD));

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
export function applyPack(pack, { root = home(), check = false, yours: own = YOURS } = {}) {
  if (!fs.existsSync(path.join(pack, 'catalog.json')) || !listFiles(pack).length) throw new Error('下载到的文件里没有上手包');
  const old = readJson(path.join(root, RECORD))?.files || {};
  const yours = new Set(own);
  const units = new Map();
  for (const key of listFiles(pack)) units.set(unitOf(key), [...(units.get(unitOf(key)) || []), key]);

  const result = { added: [], updated: [], same: [], kept: [], deleted: [] };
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
  writeJson(path.join(root, RECORD), { files: record }, 1);
  return result;
}

/** GitHub makes this archive by itself from what is on main. curl, because it follows the user's proxy settings. */
const ARCHIVE = `https://codeload.github.com/Amateur0x1/ooomni/tar.gz/refs/heads/main`;
async function download(tmp) {
  const file = path.join(tmp, 'download.tgz');
  try {
    await run('curl', ['-fsSL', '--retry', '2', '--connect-timeout', '15', '--max-time', '600', '-o', file, ARCHIVE]);
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error('电脑上没有 curl，下载不了上手包');
    const why = { 6: '找不到 GitHub，看看有没有联网', 7: '连不上 GitHub', 22: 'GitHub 上没有找到上手包', 28: '等太久了，GitHub 没有回应' }[e.code] || (e.stderr || e.message).trim().split('\n')[0];
    throw new Error(`上手包没有下载下来，什么都没有改：${why}。再试一次；一直不行，就在浏览器里下载 ${ARCHIVE} ，再运行 ${CMD} starter --from <下载的文件>`);
  }
  return file;
}

/** from: a folder or a .tgz instead of GitHub. */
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
    const [dir] = fs.readdirSync(path.join(tmp, 'out'), { withFileTypes: true }).filter((d) => d.isDirectory());
    return applyPack(path.join(tmp, 'out', dir?.name || '', 'starter'), { root, check });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
