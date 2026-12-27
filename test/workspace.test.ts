// 从一个空文件夹开始，把第一次使用走一遍
import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-ws-')));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
const program = fileURLToPath(new URL('..', import.meta.url));
const bin = path.join(program, 'bin/ooomni.mjs');
const { OOOMNI_HOME, OOOMNI_COMMAND, OOOMNI_SKILLS, ...env } = process.env;
const run = (args: string[], { cwd = tmp, ...extra }: Record<string, string> = {}) => {
  const r = spawnSync('node', [bin, ...args], { cwd, encoding: 'utf8', env: { ...env, XDG_CONFIG_HOME: path.join(tmp, 'config'), ...extra } });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const home = path.join(tmp, 'my content');

test('没绑定时说清楚该做什么，也不建任何东西', () => {
  const r = run(['status']);
  assert.equal(r.code, 1);
  assert.match(r.err, /ooomni init/);
  assert.deepEqual(fs.readdirSync(tmp), []);
});

test('init 只补缺的，不动已有的', () => {
  fs.mkdirSync(home);
  fs.writeFileSync(path.join(home, 'CLAUDE.md'), '我自己写的');
  const r = run(['init', home]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /已经有 CLAUDE\.md/);
  assert.equal(fs.readFileSync(path.join(home, 'CLAUDE.md'), 'utf8'), '我自己写的');
  assert.ok(fs.existsSync(path.join(home, 'references/market')));
  assert.match(fs.readFileSync(path.join(home, 'AGENTS.md'), 'utf8'), /ooomni status/);
  assert.match(run(['init', home]).out, /没有新建东西/);
});

test('内容不能放进程序文件夹，换个链接指过去也不行', () => {
  const link = path.join(tmp, 'link');
  fs.symlinkSync(program, link);
  for (const dir of [path.join(program, 'content'), path.join(link, 'content')]) {
    assert.match(run(['init', dir]).err, /分开放/);
    assert.ok(!fs.existsSync(dir));
  }
});

test('文件夹里的标记优先于默认绑定，环境变量最优先', () => {
  const other = path.join(tmp, 'other');
  run(['init', other]);
  run(['init', home]);
  fs.mkdirSync(path.join(other, 'media/deep'), { recursive: true });
  assert.match(run(['status']).out, /my content/);
  assert.match(run(['status'], { cwd: path.join(other, 'media/deep') }).out, /other\n/);
  assert.match(run(['status'], { cwd: other, OOOMNI_HOME: home }).out, /my content/);
});

test('账号、状态、作品', () => {
  assert.equal(run(['account', 'add', 'kitchen', '周末厨房']).code, 0);
  for (const bad of [['kitchen', 'x'], ['Kitchen', 'x'], ['../x', 'x'], ['-x', 'x'], ['ok', ' ']]) assert.equal(run(['account', 'add', '--', ...bad].filter((a) => a !== '--' || bad[0] === '-x')).code, 1, bad[0]);
  fs.mkdirSync(path.join(home, 'media/kitchen/posts/M01/raw'), { recursive: true });
  fs.writeFileSync(path.join(home, 'media/kitchen/posts/M01/raw/draft.md'), '# M01');
  fs.writeFileSync(path.join(home, 'media/kitchen/schedule.json'), JSON.stringify({ items: [
    { id: 'M01', title: '番茄炒蛋', date: '2999-01-01', time: '18:00', platforms: ['xhs'], note: '先放蛋' },
    { id: 'idea-1', title: '红烧肉', date: '', time: '18:00' },
    { id: 'M00', title: '旧的', date: '2000-01-01', time: '18:00', status: 'published' },
  ] }));
  const s = JSON.parse(run(['status', '--json']).out).accounts.find((a) => a.id === 'kitchen');
  assert.deepEqual([s.planned.map((i) => i.id), s.ideas.map((i) => i.id), s.late], [['M01'], ['idea-1'], []]);
  const show = run(['show', 'M01']).out;
  for (const t of ['番茄炒蛋', '周末厨房', '小红书', '先放蛋', 'raw/draft.md']) assert.ok(show.includes(t), t);
  assert.equal(run(['show', '../kitchen']).code, 1);
  assert.equal(run(['show', 'M99']).code, 1);
});

test('参考：找出没拆解的，写完就不在里面了，别的字段照旧', () => {
  const dir = path.join(home, 'references/market/ref-a');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ title: '好封面', url: 'https://example.com', tags: ['封面', '待拆解'], takeaways: [], projects: ['kitchen'] }));
  assert.match(run(['refs', 'list', '--todo']).out, /ref-a/);
  assert.equal(run(['refs', 'note', 'ref-a']).code, 1);
  assert.equal(run(['refs', 'note', '好封面', '-t', '大字', '-t', '对比色']).code, 0);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  assert.deepEqual([meta.takeaways, meta.tags, meta.url], [['大字', '对比色'], ['封面'], 'https://example.com']);
  assert.match(run(['refs', 'list', '--todo']).out, /\(0\)/);
});

test('Skill：公共的、账号自己的，还有另外指定的文件夹', () => {
  const add = (dir, name) => {
    fs.mkdirSync(path.join(dir, name), { recursive: true });
    fs.writeFileSync(path.join(dir, name, 'SKILL.md'), `---\nname: ${name}\ndescription: d\n---\n正文 ${name}`);
  };
  add(path.join(home, 'skills'), 'shared');
  add(path.join(home, 'media/kitchen/skills'), 'own');
  add(path.join(tmp, 'extra'), 'more');
  assert.match(run(['skill', 'list']).out, /\(2\)/);
  assert.match(run(['skill', 'list'], { OOOMNI_SKILLS: path.join(tmp, 'extra') }).out, /\(3\)/);
  assert.match(run(['skill', 'show', 'own']).out, /正文 own/);
});
