import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 装在 node_modules 里的一份，和一个假的 npm：不连网，也不碰真的全局文件夹
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-npm-')));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
const source = fileURLToPath(new URL('..', import.meta.url));
const root = path.join(tmp, 'lib/node_modules');
const mine = path.join(root, 'ooomni');
const pkg = path.join(mine, 'package.json');
for (const d of ['bin', 'src', 'extension', 'SKILL.md']) fs.cpSync(path.join(source, d), path.join(mine, d), { recursive: true });
const setVersion = (version) => fs.writeFileSync(pkg, JSON.stringify({ name: 'ooomni', version, type: 'module' }));
setVersion('0.9.0');
fs.mkdirSync(path.join(tmp, 'bin'));
fs.writeFileSync(path.join(tmp, 'bin/npm'), `#!${process.execPath}
const fs = require('node:fs')
const [cmd, ...rest] = process.argv.slice(2)
if (cmd === 'view') console.log(process.env.LATEST)
else if (cmd === 'root') console.log(process.env.ROOT)
else if (cmd === 'install' && process.env.BROKEN) process.exit(1)
else if (cmd === 'install') {
  fs.writeFileSync(${JSON.stringify(pkg)}, JSON.stringify({ name: 'ooomni', version: rest[1].split('@')[1], type: 'module' }))
  fs.appendFileSync(${JSON.stringify(path.join(mine, 'extension/background.js'))}, '// new')
}
`, { mode: 0o755 });
const update = (extra, ...args) => {
  const env = { ...process.env, PATH: `${tmp}/bin${path.delimiter}${process.env.PATH}`, HOME: tmp, XDG_CONFIG_HOME: '', PORT: '24971', OOOMNI_COMMAND: '', LATEST: '0.10.0', ROOT: root, ...extra };
  const r = spawnSync(process.execPath, [path.join(mine, 'bin/ooomni.mjs'), 'update', ...args], { encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const version = () => JSON.parse(fs.readFileSync(pkg, 'utf8')).version;

test('同样的或更旧的版本都不动', () => {
  assert.match(update({ LATEST: '0.9.0' }).out, /已经是最新/);
  assert.match(update({ LATEST: '0.8.9' }).out, /已经是最新/);
});

test('--check 只看不动', () => {
  assert.match(update({}, '--check').out, /0\.9\.0 → 0\.10\.0/);
  assert.equal(version(), '0.9.0');
});

test('npm 管着另一个文件夹，或者没装上：说清楚，不当成功', () => {
  assert.match(update({ ROOT: tmp }).err, /另一个文件夹/);
  assert.match(update({ BROKEN: '1' }).err, /没有更新成功/);
  assert.match(update({ LATEST: 'latest; rm' }).err, /看不懂/);
  assert.equal(version(), '0.9.0');
});

test('更新成功，插件变了就提醒刷新', () => {
  const r = update({});
  assert.equal(r.code, 0, r.err);
  assert.equal(version(), '0.10.0');
  assert.match(r.out, /更新好了/);
  assert.match(r.out, /chrome:\/\/extensions/);
});
