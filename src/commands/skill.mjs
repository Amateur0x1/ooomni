import path from 'node:path';
import { parseArgs } from 'node:util';
import { installTo, listPlaces, PLACES } from '../agents.mjs';
import { scanSkills } from '../../studio/skills.mjs';
import { HELP, printPage, unknownMessage } from '../help.mjs';
import { CMD, needAccount, short, skillRoots } from '../workspace.mjs';

/** Puts Ooomni's own SKILL.md where the AI tools on this computer look. */
export function installSkill(ids = []) {
  const wrong = ids.find((id) => !PLACES.some((p) => p.id === id));
  if (wrong) throw new Error(`不认识「${wrong}」，可以写：${PLACES.map((p) => p.id).join('、')}`);
  const places = listPlaces().filter((p) => (ids.length ? ids.includes(p.id) : p.used));
  if (!places.length) throw new Error(`没找到这台电脑上的 AI 工具。写明给谁装：${CMD} skill install <${PLACES.map((p) => p.id).join(' | ')}>`);
  for (const p of places) {
    const where = `${p.name}：${short(p.file)}`;
    if (p.state === 'same') console.log(`已经是最新的  ${where}`);
    else if (p.state === 'linked') console.log(`是个链接，没有改动  ${where}`);
    else if (p.state === 'other') {
      console.log(`那里有别的同名内容，没有改动  ${where}`);
      process.exitCode = 1;
    } else {
      installTo(p);
      console.log(`${p.state === 'old' ? '更新了' : '装好了'}  ${where}`);
    }
  }
  console.log('重新打开 AI 工具，或者新开一个对话，就能用了');
}

export async function runSkill(args) {
  const [sub, ...rest] = args;
  if (!sub) return printPage('skill');
  if (!Object.hasOwn(HELP.skill.subs, sub)) throw new Error(unknownMessage(['skill'], sub));
  const { values: o, positionals } = parseArgs({ args: rest, options: sub === 'list' ? { account: { type: 'string', short: 'a' } } : {}, allowPositionals: true });
  if (sub === 'install') return installSkill(positionals);
  const skills = scanSkills(skillRoots());
  if (sub === 'list') {
    if (o.account) needAccount(o.account);
    const hits = skills.filter((s) => !o.account || !s.account || s.account === o.account);
    for (const s of hits) console.log([s.name, s.title, s.type, s.platforms.join(' '), s.account ? `只给 ${s.account}` : ''].join('\t').trimEnd());
    console.log(`(${hits.length})`);
    return;
  }
  const skill = positionals.length === 1 && skills.find((s) => s.name === positionals[0]);
  if (!skill) throw new Error(`没有这个 Skill。运行 ${CMD} skill list 看有哪些`);
  console.log(`${short(path.join(skill.path, 'SKILL.md'))}\n${skill.description}\n\n${skill.body}`);
}
