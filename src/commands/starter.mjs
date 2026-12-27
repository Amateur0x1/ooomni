import { parseArgs } from 'node:util';
import { installStarter } from '../starter.mjs';
import { CMD, home, short } from '../workspace.mjs';

const count = (units) => {
  const skills = units.filter((u) => u.startsWith('skills/')).map((u) => u.slice(7));
  const sounds = units.length - skills.length;
  return [sounds && `${sounds} 个声音`, skills.length && `Skill：${skills.join('、')}`].filter(Boolean).join('，');
};

export function report(r, check) {
  const lines = [];
  if (r.added.length) lines.push(`${check ? '会放进来' : '放好了'}：${count(r.added)}`);
  if (r.updated.length) lines.push(`${check ? '会更新' : '更新了'}：${count(r.updated)}`);
  if (!lines.length) lines.push('都是最新的，没有要放的');
  if (r.kept.length) lines.push(`你那边已经有、或者改过，没有动：${count(r.kept)}`);
  if (r.deleted.length) lines.push(`你删掉过，没有再放：${count(r.deleted)}`);
  return lines;
}

export async function runStarter(args) {
  const { values: o } = parseArgs({ args, options: { check: { type: 'boolean' }, from: { type: 'string' } } });
  const root = home();
  if (!o.from) console.log('正在从 GitHub 下载…');
  const r = await installStarter({ from: o.from, check: o.check });
  console.log(`上手包，放在 ${short(root)}`);
  report(r, o.check).forEach((l) => console.log(`- ${l}`));
  if (o.check) console.log(`\n现在什么都没有改。要放进来：${CMD} starter`);
  else if (r.added.some((u) => u === 'skills/quick-film')) console.log('\n试一下：跟 AI 说「用 quick-film 帮我做一条短片，讲……」');
}
