import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { refreshSkill } from '../agents.mjs';
import { studio } from './studio.mjs';
import { CMD, PROGRAM, readJson, short } from '../workspace.mjs';

const git = (...args) => {
  const r = spawnSync('git', ['-C', PROGRAM, ...args], { encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  if (r.error) throw new Error('没有找到 git，先装好它');
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() };
};
const npm = (...args) => spawnSync('npm', args, { cwd: PROGRAM, stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;

const fromNpm = path.basename(path.dirname(PROGRAM)) === 'node_modules';
const version = () => readJson(path.join(PROGRAM, 'package.json'))?.version || '';
const newer = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
};
const hashOf = (dir) => {
  const hash = crypto.createHash('sha1');
  for (const name of fs.readdirSync(dir, { recursive: true }).sort()) {
    const file = path.join(dir, name);
    if (fs.statSync(file).isFile()) hash.update(name).update(fs.readFileSync(file));
  }
  return hash.digest('hex');
};

function restartStudio() {
  if (!studio().running()) return console.log(`- Studio 要是开在某个终端里，停掉再运行一次 ${CMD} studio`);
  // A new process, so that it runs the new code
  if (spawnSync(process.execPath, [path.join(PROGRAM, 'bin', 'ooomni.mjs'), 'studio', 'restart'], { stdio: 'inherit' }).status !== 0) console.log(`- Studio 没能重新打开，运行 ${CMD} studio 看看`);
}
const refreshCopies = () => refreshSkill().forEach((p) => console.log(`- 给 ${p.name} 的说明也更新了`));
const extensionChanged = () => console.log('- 插件也更新了：在 chrome://extensions 里点一下 Ooomni 的刷新按钮');

/** Installed with npm: the package comes ready to run, npm swaps the whole folder. */
function updateFromNpm(check) {
  const ask = (...args) => {
    const r = spawnSync('npm', args, { cwd: os.homedir(), encoding: 'utf8', shell: process.platform === 'win32' });
    if (r.error) throw new Error('没有找到 npm，它是跟 Node.js 一起装的');
    if (r.status !== 0) throw new Error(`npm 没有回应，什么都没有改：${r.stderr.trim().split('\n')[0]}`);
    return r.stdout.trim();
  };
  const now = version();
  const latest = ask('view', 'ooomni', 'version');
  if (!/^\d+\.\d+\.\d+$/.test(latest)) throw new Error(`看不懂 npm 给的版本号：${latest}`);
  if (!newer(latest, now)) return console.log(`已经是最新的（${now}）`);
  console.log(`有新版本：${now} → ${latest}\n改了什么：https://github.com/Amateur0x1/ooomni/commits/main`);
  if (check) return console.log(`\n更新：${CMD} update`);
  const root = ask('root', '-g');
  if (!fs.existsSync(root) || fs.realpathSync(root) !== path.dirname(PROGRAM)) throw new Error(`现在的 npm 管的是另一个文件夹（${root}），更新不到 ${short(PROGRAM)}。可能换过 Node.js 版本，重新运行一次：npm install -g ooomni`);

  const extension = path.join(PROGRAM, 'extension');
  const before = hashOf(extension);
  const done = spawnSync('npm', ['install', '-g', `ooomni@${latest}`, '--no-audit', '--no-fund'], { cwd: os.homedir(), stdio: 'inherit', shell: process.platform === 'win32' });
  if (done.status !== 0 || version() !== latest) throw new Error(`没有更新成功，现在是 ${version() || '读不出来的版本'}。看一下上面 npm 说的原因`);
  console.log('\n更新好了。');
  refreshCopies();
  restartStudio();
  if (hashOf(extension) !== before) extensionChanged();
}

/** Only the program is updated. The content folder is never touched. */
export async function runUpdate(args) {
  const { values: o } = parseArgs({ args, options: { check: { type: 'boolean' } } });
  if (fromNpm) return updateFromNpm(o.check);
  const at = git('rev-parse', '--show-toplevel');
  if (!at.ok || fs.realpathSync(at.out) !== PROGRAM) throw new Error(`${short(PROGRAM)} 不是用 npm 装的，也不是用 git clone 下载的，没法自动更新。重新装一次就行：npm install -g ooomni。内容文件夹不受影响`);
  const upstream = git('rev-parse', '--abbrev-ref', '@{u}');
  if (!upstream.ok) throw new Error('现在的分支没有对应的线上分支。先切回 main：git switch main');

  const fetched = git('fetch', '--quiet');
  if (!fetched.ok) throw new Error(`连不上线上仓库，什么都没有改：${fetched.err}`);
  const news = git('log', '--no-merges', '--format=- %s', 'HEAD..@{u}').out;
  if (git('rev-list', '--count', 'HEAD..@{u}').out === '0') return console.log('已经是最新的');
  console.log(`有新版本：\n${news}`);
  if (o.check) return console.log(`\n更新：${CMD} update`);

  if (git('status', '--porcelain', '--untracked-files=no').out) throw new Error(`程序文件夹里有改过、没提交的文件，先处理好再更新，免得丢掉：git -C "${PROGRAM}" status`);
  const before = git('rev-parse', 'HEAD').out;
  const merged = git('merge', '--ff-only', '--quiet', '@{u}');
  if (!merged.ok) throw new Error(`本地和线上的提交对不上，没有更新：${merged.err}`);

  const changed = git('diff', '--name-only', before, 'HEAD').out.split('\n');
  const next = path.join(PROGRAM, 'studio', 'dist-next');
  const dist = path.join(PROGRAM, 'studio', 'dist');
  try {
    // The page is built beside the old one and swapped in only when it is complete.
    fs.rmSync(next, { recursive: true, force: true });
    const install = changed.includes('package-lock.json') || !fs.existsSync(path.join(PROGRAM, 'node_modules'));
    if (install && !npm('ci', '--no-audit', '--no-fund')) throw new Error('依赖没装上');
    if (!npm('run', 'build', '--', '--outDir', 'dist-next') || !fs.existsSync(path.join(next, 'index.html'))) throw new Error('Studio 没打包成功');
  } catch (e) {
    fs.rmSync(next, { recursive: true, force: true });
    const back = git('reset', '--keep', before);
    throw new Error(back.ok ? `${e.message}，已经退回原来的版本，可以照常用` : `${e.message}，退回也没成功：${back.err}`);
  }
  fs.rmSync(dist, { recursive: true, force: true });
  fs.renameSync(next, dist);

  console.log('\n更新好了。');
  refreshCopies();
  if (changed.some((f) => f.startsWith('src/') || /^studio\/[^/]+\.mjs$/.test(f))) restartStudio();
  if (changed.some((f) => f.startsWith('extension/'))) extensionChanged();
}
