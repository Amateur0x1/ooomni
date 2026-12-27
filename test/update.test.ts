import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-update-')));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
const source = fileURLToPath(new URL('..', import.meta.url));
const online = path.join(tmp, 'online');
const mine = path.join(tmp, 'mine');
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (cwd, ...args) => {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};
const update = (...args) => {
  const r = spawnSync('node', ['bin/ooomni.mjs', 'update', ...args], { cwd: mine, encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const publish = (message: string, files: Record<string, string>) => {
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(online, name), text);
  git(online, 'add', '-A');
  git(online, 'commit', '-qm', message);
};
const page = () => fs.readFileSync(path.join(mine, 'studio/dist/index.html'), 'utf8');
// Stands in for vite: puts the page's words into the folder it is told
const build = `import fs from 'node:fs'
const out = 'studio/' + process.argv[process.argv.indexOf('--outDir') + 1]
const text = fs.readFileSync('page.txt', 'utf8')
if (text === 'broken') process.exit(1)
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(out + '/index.html', text)`;

fs.mkdirSync(path.join(online, 'studio'), { recursive: true });
for (const d of ['bin', 'src']) fs.cpSync(path.join(source, d), path.join(online, d), { recursive: true });
fs.copyFileSync(path.join(source, '.gitignore'), path.join(online, '.gitignore'));
git(online, 'init', '-qb', 'main');
publish('第一版', {
  'package.json': JSON.stringify({ name: 'x', version: '1.0.0', type: 'module', scripts: { build: 'node build.mjs' } }),
  'package-lock.json': JSON.stringify({ name: 'x', version: '1.0.0', lockfileVersion: 3, packages: { '': { name: 'x', version: '1.0.0' } } }),
  'build.mjs': build,
  'page.txt': 'one',
});
git(tmp, 'clone', '-q', online, mine);
fs.mkdirSync(path.join(mine, 'studio/dist'), { recursive: true });
fs.writeFileSync(path.join(mine, 'studio/dist/index.html'), 'one');

test('没有新版就直说；--check 只看不动', () => {
  assert.match(update().out, /已经是最新/);
  publish('加了日历', { 'page.txt': 'two', 'src/new.mjs': '' });
  const before = git(mine, 'rev-parse', 'HEAD');
  assert.match(update('--check').out, /加了日历/);
  assert.equal(git(mine, 'rev-parse', 'HEAD'), before);
});

test('改过程序文件就停下，不丢改动', () => {
  fs.writeFileSync(path.join(mine, 'page.txt'), 'my edit');
  const r = update();
  assert.equal(r.code, 1);
  assert.match(r.err, /没提交/);
  assert.equal(fs.readFileSync(path.join(mine, 'page.txt'), 'utf8'), 'my edit');
  git(mine, 'checkout', '-q', 'page.txt');
});

test('更新成功：网页换成新的，提醒重启', () => {
  const r = update();
  assert.equal(r.code, 0, r.err);
  assert.equal(page(), 'two');
  assert.match(r.out, /停掉再运行/);
  assert.ok(!fs.existsSync(path.join(mine, 'studio/dist-next')));
});

test('新版打包失败：退回旧版，旧网页还在', () => {
  const before = git(mine, 'rev-parse', 'HEAD');
  publish('坏的一版', { 'page.txt': 'broken' });
  const r = update();
  assert.equal(r.code, 1);
  assert.match(r.err, /退回原来的版本/);
  assert.equal(git(mine, 'rev-parse', 'HEAD'), before);
  assert.equal(page(), 'two');
  publish('修好了', { 'page.txt': 'three' });
  assert.equal(update().code, 0);
  assert.equal(page(), 'three');
});
