import { test, afterAll, beforeEach } from 'vitest'
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMMANDS } from '../src/cli.mjs';
import { HELP } from '../src/help.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-skill-')));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
const source = fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8');
let home;
let n = 0;
beforeEach(() => {
  home = path.join(tmp, String(n++));
  fs.mkdirSync(home);
});
const run = (args, env = {}) => {
  const r = spawnSync(process.execPath, [path.join(root, 'bin/ooomni.mjs'), ...args], { cwd: home, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, ...env } });
  return { code: r.status, out: r.stdout + r.stderr };
};
const copy = (dir) => path.join(home, dir, 'skills/ooomni/SKILL.md');
const use = (...dirs) => dirs.forEach((d) => fs.mkdirSync(path.join(home, d)));

test('只给用着的工具装；Codex 和 Antigravity 共用一份', () => {
  use('.claude', '.gemini');
  assert.equal(run(['skill', 'install']).code, 0);
  assert.equal(fs.readFileSync(copy('.claude'), 'utf8'), source);
  assert.equal(fs.readFileSync(copy('.agents'), 'utf8'), source);
  assert.ok(!fs.existsSync(path.join(home, '.workbuddy')));
  assert.match(run(['skill', 'install']).out, /已经是最新的/);
});

test('一个工具都没有就说清楚；也可以指名装', () => {
  assert.equal(run(['skill', 'install']).code, 1);
  assert.match(run(['skill', 'install', 'cursor']).out, /不认识/);
  run(['skill', 'install', 'workbuddy']);
  assert.ok(fs.existsSync(copy('.workbuddy')));
});

test('旧的会更新，别人的同名 Skill 和链接不动', () => {
  use('.claude', '.agents', '.workbuddy');
  const put = (dir, text) => {
    fs.mkdirSync(path.dirname(copy(dir)), { recursive: true });
    fs.writeFileSync(copy(dir), text);
  };
  put('.claude', source.replace('## 常见的事', '## 旧的'));
  put('.agents', '---\nname: ooomni\n---\n别人写的\n');
  fs.mkdirSync(path.join(home, '.workbuddy/skills'));
  const mine = path.join(home, 'mine');
  fs.mkdirSync(mine);
  fs.writeFileSync(path.join(mine, 'SKILL.md'), '我的');
  fs.symlinkSync(mine, path.dirname(copy('.workbuddy')));
  assert.equal(run(['skill', 'install']).code, 1);
  assert.equal(fs.readFileSync(copy('.claude'), 'utf8'), source);
  assert.match(fs.readFileSync(copy('.agents'), 'utf8'), /别人写的/);
  assert.equal(fs.readFileSync(path.join(mine, 'SKILL.md'), 'utf8'), '我的');
});

test('init 只说会放在哪，没有人回答就不放', () => {
  use('.claude');
  const r = run(['init', path.join(home, 'content')]);
  assert.equal(r.code, 0);
  assert.match(r.out, /\.claude\/skills\/ooomni[\s\S]*skill install/);
  assert.ok(!fs.existsSync(path.join(home, '.claude/skills')));
});

test('套在别的命令里时，说明里写的是真能运行的命令', () => {
  use('.claude');
  run(['skill', 'install'], { OOOMNI_COMMAND: 'omni market' });
  const text = fs.readFileSync(copy('.claude'), 'utf8');
  assert.match(text, /`omni market status`/);
  assert.doesNotMatch(text, /`ooomni/);
});

test('SKILL.md 符合通用格式，提到的命令都存在', () => {
  const [, head] = source.match(/^---\n([\s\S]*?)\n---\n/);
  assert.match(head, /^name: ooomni$/m);
  assert.ok(head.match(/^description: (.+)$/m)[1].length <= 1024);
  for (const [, cmd, sub] of source.matchAll(/`ooomni ([a-z]+)(?: ([a-z]+))?/g)) {
    assert.ok(COMMANDS[cmd], cmd);
    if (sub && HELP[cmd].subs) assert.ok(HELP[cmd].subs[sub], `${cmd} ${sub}`);
  }
});
