import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { refreshSkill } from '../agents.mjs';
import { studio } from './studio.mjs';
import { CMD, PROGRAM, short } from '../workspace.mjs';

const git = (...args) => {
  const r = spawnSync('git', ['-C', PROGRAM, ...args], { encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  if (r.error) throw new Error('没有找到 git，先装好它');
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() };
};
const npm = (...args) => spawnSync('npm', args, { cwd: PROGRAM, stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;

/** Only the program is updated. The content folder is never touched. */
export async function runUpdate(args) {
  const { values: o } = parseArgs({ args, options: { check: { type: 'boolean' } } });
  const at = git('rev-parse', '--show-toplevel');
  if (!at.ok || fs.realpathSync(at.out) !== PROGRAM) throw new Error(`${short(PROGRAM)} 不是用 git clone 下载的，没法自动更新。重新 clone 一份就行，内容文件夹不受影响`);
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
  for (const p of refreshSkill()) console.log(`- 给 ${p.name} 的说明也更新了`);
  if (changed.some((f) => f.startsWith('src/') || /^studio\/[^/]+\.mjs$/.test(f))) {
    if (!studio().running()) console.log(`- Studio 要是开在某个终端里，停掉再运行一次 ${CMD} studio`);
    // A new process, so that it runs the new code
    else if (spawnSync(process.execPath, [path.join(PROGRAM, 'bin', 'ooomni.mjs'), 'studio', 'restart'], { stdio: 'inherit' }).status !== 0) console.log(`- Studio 没能重新打开，运行 ${CMD} studio 看看`);
  }
  if (changed.some((f) => f.startsWith('extension/'))) console.log('- 插件也更新了：在 chrome://extensions 里点一下 Ooomni 的刷新按钮');
}
