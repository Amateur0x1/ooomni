import { test, afterAll, beforeEach } from 'vitest'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyPack } from '../src/starter.mjs';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-starter-test-')));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
let root = '', n = 0;
beforeEach(() => { root = path.join(tmp, `home${n++}`); fs.mkdirSync(root); });

const LOG = 'skills/score/log.md';
function pack(version: string, files: Record<string, string>) {
  const dir = path.join(tmp, `pack${n++}`);
  const put = (k: string, v: string) => { fs.mkdirSync(path.dirname(path.join(dir, k)), { recursive: true }); fs.writeFileSync(path.join(dir, k), v); };
  put('package.json', JSON.stringify({ name: 'ooomni-starter', version, ooomni: { yours: [LOG] } }));
  put('catalog.json', JSON.stringify({ version: 1, assets: Object.fromEntries(Object.keys(files).filter((k) => k.startsWith('audio/')).map((k) => [k, { title: k, tags: [] }])) }));
  for (const [k, v] of Object.entries(files)) put(k, v);
  return dir;
}
const V1 = { 'audio/sfx/a.mp3': 'a', 'audio/sfx/b.mp3': 'b', 'skills/film/SKILL.md': 's1', 'skills/film/old.js': 'o', 'skills/score/SKILL.md': 'k1', [LOG]: 'empty' };
const V2 = { 'audio/sfx/a.mp3': 'a2', 'audio/sfx/b.mp3': 'b2', 'skills/film/SKILL.md': 's2', 'skills/film/new.js': 'n', 'skills/score/SKILL.md': 'k2', [LOG]: 'empty2' };
const read = (k: string) => fs.readFileSync(path.join(root, k), 'utf8');
const write = (k: string, v: string) => { fs.mkdirSync(path.dirname(path.join(root, k)), { recursive: true }); fs.writeFileSync(path.join(root, k), v); };
const has = (k: string) => fs.existsSync(path.join(root, k));
const tagged = () => Object.keys(JSON.parse(read('catalog.json')).assets);

test('空文件夹：全部放好，标签也在；再来一次什么都不变', () => {
  const p = pack('1.0.0', V1);
  assert.equal(applyPack(p, { root, check: true }).added.length, 4);
  assert.deepEqual(fs.readdirSync(root), []);
  assert.equal(applyPack(p, { root }).added.length, 4);
  assert.deepEqual(tagged(), ['audio/sfx/a.mp3', 'audio/sfx/b.mp3']);
  const again = applyPack(p, { root });
  assert.equal(again.same.length, 4);
  assert.equal(again.from, '1.0.0');
});

test('更新：没改过的换新，用户写的记录留着，旧文件拿走', () => {
  applyPack(pack('1.0.0', V1), { root });
  write(LOG, 'my notes');
  const r = applyPack(pack('2.0.0', V2), { root });
  assert.equal(r.updated.length, 4);
  assert.equal(read('skills/film/SKILL.md'), 's2');
  assert.ok(has('skills/film/new.js') && !has('skills/film/old.js'));
  assert.equal(read('skills/score/SKILL.md'), 'k2');
  assert.equal(read(LOG), 'my notes');
});

test('改过的不动，删掉的不放回来', () => {
  applyPack(pack('1.0.0', V1), { root });
  write('skills/film/SKILL.md', 'mine');
  fs.rmSync(path.join(root, 'audio/sfx/a.mp3'));
  const r = applyPack(pack('2.0.0', V2), { root });
  assert.deepEqual([r.kept, r.deleted], [['skills/film'], ['audio/sfx/a.mp3']]);
  assert.equal(read('skills/film/SKILL.md'), 'mine');
  assert.ok(!has('skills/film/new.js') && has('skills/film/old.js') && !has('audio/sfx/a.mp3'));
  assert.equal(applyPack(pack('3.0.0', { ...V2, 'skills/film/SKILL.md': 's3' }), { root }).kept[0], 'skills/film');
});

test('原来就有同名的文件和标签，都不动', () => {
  write('skills/film/SKILL.md', 'mine');
  write('catalog.json', JSON.stringify({ version: 1, assets: { 'audio/sfx/a.mp3': { title: '我的' }, 'images/x.png': {} } }));
  const r = applyPack(pack('1.0.0', V1), { root });
  assert.deepEqual(r.kept, ['skills/film']);
  assert.ok(!has('skills/film/old.js'));
  assert.equal(JSON.parse(read('catalog.json')).assets['audio/sfx/a.mp3'].title, '我的');
  assert.deepEqual(tagged(), ['audio/sfx/a.mp3', 'audio/sfx/b.mp3', 'images/x.png']);
});

test('catalog.json 坏了：不覆盖它', () => {
  write('catalog.json', '{ broken');
  assert.throws(() => applyPack(pack('1.0.0', V1), { root }), /catalog\.json 读不出来/);
  assert.equal(read('catalog.json'), '{ broken');
});

test('文件夹是指到外面的链接：不往外面写', () => {
  const out = path.join(tmp, 'outside');
  fs.mkdirSync(out);
  fs.symlinkSync(out, path.join(root, 'skills'));
  assert.deepEqual(applyPack(pack('1.0.0', V1), { root }).kept, ['skills/film', 'skills/score']);
  assert.deepEqual(fs.readdirSync(out), []);
});

test('命令：从 npm 下载、解开、放好；下载不到就什么都不改', () => {
  const from = pack('1.2.0', V1), bin = path.join(tmp, 'bin'), tgz = path.join(tmp, 'made.tgz');
  fs.renameSync(from, path.join(tmp, 'package'));
  assert.equal(spawnSync('tar', ['-czf', tgz, '-C', tmp, 'package']).status, 0);
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'npm'), `#!${process.execPath}
if (process.env.BROKEN) { console.error('npm error code E404'); process.exit(1) }
require('node:fs').copyFileSync(${JSON.stringify(tgz)}, 'ooomni-starter-1.2.0.tgz'); console.log('ooomni-starter-1.2.0.tgz')
`, { mode: 0o755 });
  const cli = (extra: Record<string, string>, ...args: string[]) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/ooomni.mjs', import.meta.url)), 'starter', ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, OOOMNI_HOME: root, OOOMNI_COMMAND: '', ...extra } });
  const bad = cli({ BROKEN: '1' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /什么都没有改/);
  assert.deepEqual(fs.readdirSync(root), []);
  assert.match(cli({}, '--check').stdout, /会放进来：2 个声音，Skill：film、score/);
  assert.match(cli({}).stdout, /上手包 1\.2\.0[\s\S]*放好了：2 个声音/);
  assert.ok(has('skills/film/SKILL.md'));
});
