import { test, afterAll, beforeEach } from 'vitest'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyPack as apply } from '../src/starter.mjs';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-starter-test-')));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
let root = '', n = 0;
beforeEach(() => { root = path.join(tmp, `home${n++}`); fs.mkdirSync(root); });

const LOG = 'skills/score/log.md';
const applyPack = (dir: string, o: object) => apply(dir, { yours: [LOG], ...o });
function pack(files: Record<string, string>) {
  const dir = path.join(tmp, `pack${n++}`);
  const put = (k: string, v: string) => { fs.mkdirSync(path.dirname(path.join(dir, k)), { recursive: true }); fs.writeFileSync(path.join(dir, k), v); };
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
  const p = pack(V1);
  assert.equal(applyPack(p, { root, check: true }).added.length, 4);
  assert.deepEqual(fs.readdirSync(root), []);
  assert.equal(applyPack(p, { root }).added.length, 4);
  assert.deepEqual(tagged(), ['audio/sfx/a.mp3', 'audio/sfx/b.mp3']);
  assert.equal(applyPack(p, { root }).same.length, 4);
});

test('更新：没改过的换新，用户写的记录留着，旧文件拿走', () => {
  applyPack(pack(V1), { root });
  write(LOG, 'my notes');
  const r = applyPack(pack(V2), { root });
  assert.equal(r.updated.length, 4);
  assert.equal(read('skills/film/SKILL.md'), 's2');
  assert.ok(has('skills/film/new.js') && !has('skills/film/old.js'));
  assert.equal(read('skills/score/SKILL.md'), 'k2');
  assert.equal(read(LOG), 'my notes');
});

test('改过的不动，删掉的不放回来', () => {
  applyPack(pack(V1), { root });
  write('skills/film/SKILL.md', 'mine');
  fs.rmSync(path.join(root, 'audio/sfx/a.mp3'));
  const r = applyPack(pack(V2), { root });
  assert.deepEqual([r.kept, r.deleted], [['skills/film'], ['audio/sfx/a.mp3']]);
  assert.equal(read('skills/film/SKILL.md'), 'mine');
  assert.ok(!has('skills/film/new.js') && has('skills/film/old.js') && !has('audio/sfx/a.mp3'));
  assert.equal(applyPack(pack({ ...V2, 'skills/film/SKILL.md': 's3' }), { root }).kept[0], 'skills/film');
});

test('原来就有同名的文件和标签，都不动', () => {
  write('skills/film/SKILL.md', 'mine');
  write('catalog.json', JSON.stringify({ version: 1, assets: { 'audio/sfx/a.mp3': { title: '我的' }, 'images/x.png': {} } }));
  const r = applyPack(pack(V1), { root });
  assert.deepEqual(r.kept, ['skills/film']);
  assert.ok(!has('skills/film/old.js'));
  assert.equal(JSON.parse(read('catalog.json')).assets['audio/sfx/a.mp3'].title, '我的');
  assert.deepEqual(tagged(), ['audio/sfx/a.mp3', 'audio/sfx/b.mp3', 'images/x.png']);
});

test('catalog.json 坏了：不覆盖它', () => {
  write('catalog.json', '{ broken');
  assert.throws(() => applyPack(pack(V1), { root }), /catalog\.json 读不出来/);
  assert.equal(read('catalog.json'), '{ broken');
});

test('文件夹是指到外面的链接：不往外面写', () => {
  const out = path.join(tmp, 'outside');
  fs.mkdirSync(out);
  fs.symlinkSync(out, path.join(root, 'skills'));
  assert.deepEqual(applyPack(pack(V1), { root }).kept, ['skills/film', 'skills/score']);
  assert.deepEqual(fs.readdirSync(out), []);
});

test('命令：从 GitHub 下载、解开、放好；下载不到就什么都不改', () => {
  const from = pack(V1), bin = path.join(tmp, 'bin'), tgz = path.join(tmp, 'made.tgz');
  fs.mkdirSync(path.join(tmp, 'ooomni-main'));
  fs.renameSync(from, path.join(tmp, 'ooomni-main/starter'));
  assert.equal(spawnSync('tar', ['-czf', tgz, '-C', tmp, 'ooomni-main']).status, 0);
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'curl'), `#!${process.execPath}
if (process.env.BROKEN) process.exit(7)
require('node:fs').copyFileSync(${JSON.stringify(tgz)}, process.argv[process.argv.indexOf('-o') + 1])
`, { mode: 0o755 });
  const cli = (extra: Record<string, string>, ...args: string[]) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/ooomni.mjs', import.meta.url)), 'starter', ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, OOOMNI_HOME: root, OOOMNI_COMMAND: '', ...extra } });
  const bad = cli({ BROKEN: '1' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /什么都没有改：连不上 GitHub/);
  assert.deepEqual(fs.readdirSync(root), []);
  assert.match(cli({}, '--check').stdout, /会放进来：2 个声音，Skill：film、score/);
  assert.match(cli({}).stdout, /放好了：2 个声音/);
  assert.ok(has('skills/film/SKILL.md'));
});

test('仓库里的上手包：声音都有标签、出处和 CC0 许可，Skill 写对了名字', () => {
  const dir = fileURLToPath(new URL('../starter/', import.meta.url)), at = (k: string) => path.join(dir, k);
  const { assets } = JSON.parse(fs.readFileSync(at('catalog.json'), 'utf8')), list = fs.readFileSync(at('SOUNDS.md'), 'utf8');
  for (const [k, v] of Object.entries<any>(assets)) {
    assert.equal(createHash('sha1').update(fs.readFileSync(at(k))).digest('hex'), v.sha1, k);
    assert.ok(v.license === 'CC0 1.0' && v.source?.url && v.title && v.tags.length && !v.used_in.length && list.includes(k), k);
  }
  const sounds = ['sfx', 'bgm'].flatMap((d) => fs.readdirSync(at(`audio/${d}`)).map((f) => `audio/${d}/${f}`));
  assert.deepEqual(sounds.sort(), Object.keys(assets).sort());
  for (const d of fs.readdirSync(at('skills'))) assert.ok(fs.readFileSync(at(`skills/${d}/SKILL.md`), 'utf8').startsWith(`---\nname: ${d}\n`), d);
  assert.ok(fs.existsSync(at('skills/hit-check/references/记录.md')));
});
