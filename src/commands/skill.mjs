import path from 'node:path';
import { parseArgs } from 'node:util';
import { scanSkills } from '../../studio/skills.mjs';
import { HELP, printPage, unknownMessage } from '../help.mjs';
import { CMD, needAccount, short, skillRoots } from '../workspace.mjs';

export async function runSkill(args) {
  const [sub, ...rest] = args;
  if (!sub) return printPage('skill');
  if (!Object.hasOwn(HELP.skill.subs, sub)) throw new Error(unknownMessage(['skill'], sub));
  const { values: o, positionals } = parseArgs({ args: rest, options: sub === 'list' ? { account: { type: 'string', short: 'a' } } : {}, allowPositionals: true });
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
