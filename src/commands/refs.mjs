import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { HELP, printPage, unknownMessage } from '../help.mjs';
import { CMD, home, needAccount, readJson, short } from '../workspace.mjs';

const TODO = '待拆解';
const strings = (v) => (Array.isArray(v) ? v.map(String) : []);
export const needsNotes = (r) => r.tags.includes(TODO);

export function readRefs(root) {
  const base = path.join(root, 'references', 'market');
  let names = [];
  try {
    names = fs.readdirSync(base).filter((n) => !n.startsWith('.'));
  } catch {
    return [];
  }
  return names.flatMap((id) => {
    const dir = path.join(base, id);
    const meta = readJson(path.join(dir, 'meta.json'));
    if (!meta || typeof meta !== 'object') return [];
    return [{ ...meta, id, dir, title: String(meta.title || id), tags: strings(meta.tags), takeaways: strings(meta.takeaways), projects: strings(meta.projects) }];
  }).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

export async function runRefs(args) {
  const [sub, ...rest] = args;
  if (!sub) return printPage('refs');
  if (!Object.hasOwn(HELP.refs.subs, sub)) throw new Error(unknownMessage(['refs'], sub));
  const options = {
    list: { account: { type: 'string', short: 'a' }, tag: { type: 'string', multiple: true }, todo: { type: 'boolean' }, json: { type: 'boolean' } },
    show: {},
    note: { takeaway: { type: 'string', short: 't', multiple: true }, notes: { type: 'string' } },
  }[sub];
  const { values: o, positionals } = parseArgs({ args: rest, options, allowPositionals: true });
  const refs = readRefs(home());

  if (sub === 'list') {
    if (o.account) needAccount(o.account);
    const words = positionals.map((w) => w.toLowerCase());
    const hits = refs.filter((r) => {
      const text = [r.id, r.title, r.category, r.source, r.notes, r.post?.author, r.post?.text, ...r.tags, ...r.takeaways].join(' ').toLowerCase();
      return words.every((w) => text.includes(w)) && (o.tag || []).every((t) => r.tags.includes(t)) && (!o.todo || needsNotes(r)) && (!o.account || !r.projects.length || r.projects.includes(o.account));
    });
    if (o.json) return console.log(JSON.stringify(hits, null, 1));
    for (const r of hits) console.log([r.id, r.title, r.tags.join(' ')].join('\t'));
    console.log(`(${hits.length})`);
    return;
  }

  if (positionals.length !== 1) throw new Error(`Usage: ${CMD} refs ${sub} <参考>${sub === 'note' ? ' -t "<好在哪>"' : ''}`);
  const exact = refs.filter((r) => r.id === positionals[0]);
  const hits = exact.length ? exact : refs.filter((r) => `${r.id} ${r.title}`.toLowerCase().includes(positionals[0].toLowerCase()));
  if (hits.length !== 1) throw new Error(hits.length ? `有 ${hits.length} 条都对得上，写完整一点：\n  ${hits.slice(0, 8).map((r) => r.id).join('\n  ')}` : `没有找到「${positionals[0]}」`);
  const ref = hits[0];
  const file = path.join(ref.dir, 'meta.json');
  if (sub === 'show') {
    console.log(`${short(ref.dir)}\n${fs.readdirSync(ref.dir).filter((f) => !f.startsWith('.')).join('  ')}\n`);
    console.log(JSON.stringify(readJson(file), null, 2));
    return;
  }
  const takeaways = (o.takeaway || []).map((t) => t.trim()).filter(Boolean);
  if (!takeaways.length) throw new Error('要写好在哪：-t "..."，可以写几条');
  const meta = readJson(file);
  const next = { ...meta, takeaways, tags: ref.tags.filter((t) => t !== TODO), ...(o.notes === undefined ? {} : { notes: o.notes }) };
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(next, null, 2)}\n`);
  fs.renameSync(`${file}.tmp`, file);
  console.log(`记好了：${ref.title}`);
  if (ref.takeaways.length) console.log(`换掉了原来的 ${ref.takeaways.length} 条：\n  ${ref.takeaways.join('\n  ')}`);
}
