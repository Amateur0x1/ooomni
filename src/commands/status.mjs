import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createAccounts } from '../../studio/account.mjs';
import { accountIds, CMD, home, needAccount, readJson, short } from '../workspace.mjs';
import { needsNotes, readRefs } from './refs.mjs';

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

export async function runStatus(args) {
  const { values: o } = parseArgs({ args, options: { account: { type: 'string', short: 'a' }, json: { type: 'boolean' } } });
  const root = home();
  const media = path.join(root, 'media');
  const profiles = createAccounts({ mediaRoot: media });
  const refs = readRefs(root);
  const catalog = Object.values(readJson(path.join(root, 'catalog.json'))?.assets || {});
  const accounts = (o.account ? [needAccount(o.account)] : accountIds()).map((id) => {
    const items = (readJson(path.join(media, id, 'schedule.json'))?.items || []).filter((i) => i.status !== 'published');
    const list = (i) => ({ id: i.id, title: i.title, date: i.date || '', time: i.time || '', status: i.status || '', platforms: i.platforms || [] });
    let posts = [];
    try {
      posts = fs.readdirSync(path.join(media, id, 'posts'), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name);
    } catch {
      // no posts yet
    }
    const at = (i) => `${i.date} ${i.time}`;
    return {
      id,
      name: profiles.read(id).name || id,
      posts: posts.length,
      late: items.filter((i) => i.date && i.date < today()).map(list).sort((a, b) => at(a).localeCompare(at(b))),
      planned: items.filter((i) => i.date && i.date >= today()).map(list).sort((a, b) => at(a).localeCompare(at(b))),
      making: items.filter((i) => !i.date && posts.includes(i.id)).map(list),
      ideas: items.filter((i) => !i.date && !posts.includes(i.id)).map(list),
    };
  });
  const data = { home: root, accounts, refsToStudy: refs.filter(needsNotes).length, refs: refs.length, assets: catalog.length, assetsToTag: catalog.filter((a) => !a.missing && !a.tags?.length).length };
  if (o.json) return console.log(JSON.stringify(data, null, 1));

  console.log(`内容文件夹：${short(root)}\n今天：${today()}`);
  if (!accounts.length) return console.log(`\n还没有账号。先建一个：${CMD} account add <id> "<名字>"`);
  const row = (i) => `    ${[i.id, i.date && `${i.date} ${i.time}`, i.title, i.platforms.join(' ')].filter(Boolean).join('\t')}`;
  for (const a of accounts) {
    console.log(`\n${a.name}（-a ${a.id}）  ${a.posts} 条作品`);
    for (const [label, rows] of [['到日子了，还没标成已发布', a.late], ['排好了', a.planned], ['在做，没定日子', a.making], ['灵感', a.ideas]]) {
      if (!rows.length) continue;
      console.log(`  ${label}：${rows.length}`);
      for (const i of rows.slice(0, 5)) console.log(row(i));
      if (rows.length > 5) console.log(`    还有 ${rows.length - 5} 条，加 --json 看全部`);
    }
  }
  console.log(`\n参考：${data.refs} 条${data.refsToStudy ? `，${data.refsToStudy} 条还没拆解（${CMD} refs list --todo）` : ''}`);
  console.log(`素材：${data.assets} 个${data.assetsToTag ? `，${data.assetsToTag} 个没有标签（${CMD} assets todo）` : ''}`);
  console.log(`\n下一步：${CMD} show <作品> -a <账号>，看一条作品的全部资料`);
}
