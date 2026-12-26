import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createAccounts } from '../../studio/account.mjs';
import { scanSkills } from '../../studio/skills.mjs';
import { PLATFORMS } from '../forecast/forecast.mjs';
import { accountIds, CMD, home, needAccount, readJson, short, skillRoots } from '../workspace.mjs';
import { readRefs } from './refs.mjs';

const files = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => !d.name.startsWith('.')).map((d) => d.name + (d.isDirectory() ? '/' : ''));
  } catch {
    return [];
  }
};

export async function runShow(args) {
  const { values: o, positionals } = parseArgs({ args, options: { account: { type: 'string', short: 'a' } }, allowPositionals: true });
  const post = positionals[0];
  if (positionals.length !== 1 || !/^[^/\\]+$/.test(post) || post.startsWith('.')) throw new Error(`Usage: ${CMD} show <作品> [-a <账号>]`);
  const root = home();
  const planOf = (id) => (readJson(path.join(root, 'media', id, 'schedule.json'))?.items || []).find((i) => i.id === post);
  const has = (id) => Boolean(planOf(id)) || fs.existsSync(path.join(root, 'media', id, 'posts', post));
  const hits = o.account ? [needAccount(o.account)].filter(has) : accountIds().filter(has);
  if (!hits.length) throw new Error(`没有找到 ${post}。运行 ${CMD} status 看有哪些`);
  if (hits.length > 1) throw new Error(`几个账号都有 ${post}，写明是哪个：-a <${hits.join(' | ')}>`);

  const id = hits[0];
  const dir = path.join(root, 'media', id, 'posts', post);
  const plan = planOf(id);
  const { name, profile } = createAccounts({ mediaRoot: path.join(root, 'media') }).read(id);
  const publish = readJson(path.join(dir, 'publish.json'));
  const line = (label, value) => value && console.log(`${label}：${value}`);

  console.log(`${post}  ${plan?.title || ''}`);
  line('账号', `${name || id}（${id}）`);
  line('定位', profile.positioning);
  line('给谁看', profile.audience);
  line('时间', plan?.date ? `${plan.date} ${plan.time || ''}` : '没定');
  line('平台', plan?.platforms?.map((p) => PLATFORMS[p] || p).join('、'));
  line('系列', plan?.kind);
  if (plan?.note) console.log(`\n想法：\n${plan.note}`);

  if (!fs.existsSync(dir)) console.log('\n还没有作品文件夹。用户在 Studio 里点「开始创作」就会建好。');
  else {
    console.log(`\n文件夹：${short(dir)}`);
    const draft = ['raw/draft.md', 'draft.md'].find((f) => fs.existsSync(path.join(dir, f)));
    line('稿子', draft ? `${draft}（先读它）` : '还没有，写在 raw/draft.md');
    for (const p of Object.keys(PLATFORMS)) {
      const found = files(path.join(dir, p));
      if (found.length) console.log(`  ${p}/  ${found.join('  ')}${publish?.[p]?.title ? `\n      发布标题：${publish[p].title}` : ''}`);
    }
    const raw = files(path.join(dir, 'raw'));
    if (raw.length) console.log(`  raw/  ${raw.slice(0, 12).join('  ')}${raw.length > 12 ? `  … 共 ${raw.length} 个` : ''}`);
  }

  const skills = scanSkills(skillRoots(root)).filter((s) => !s.account || s.account === id);
  if (skills.length) console.log(`\n能用的 Skill（${CMD} skill show <名字>）：\n${skills.map((s) => `  ${s.name}\t${s.title}`).join('\n')}`);
  const refs = readRefs(root).filter((r) => r.projects.includes(id));
  if (refs.length) console.log(`\n这个号的参考：${refs.length} 条（${CMD} refs list -a ${id}）`);
  console.log('\n发布由用户自己点。做到要用户拍板的地方，停下来问。');
}
