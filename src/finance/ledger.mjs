// One account's money in and out: media/<account>/finance.json. Used by `ooomni finance` and by Studio.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { withLock } from '../locked.mjs';

export const TYPES = ['expense', 'income'];
export const CATEGORIES = {
  expense: ['设备', '软件订阅', '推广投放', '素材版权', '道具食材', '外包', '其他'],
  income: ['广告合作', '平台收益', '带货佣金', '产品收入', '其他'],
};

const pad = (n) => String(n).padStart(2, '0');
export const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const cents = (n) => Math.round(n * 100);

export function parseAmount(value) {
  const s = String(value ?? '').trim().replace(/^[¥￥]\s*/, '').replace(/元$/, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(s)) throw new Error('金额要写成大于 0 的数字，最多两位小数，例如 128 或 19.9');
  const n = Number(s.replaceAll(',', ''));
  if (n <= 0 || n > 1e9) throw new Error('金额要大于 0');
  return n;
}

function parseDate(value) {
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m || today(new Date(m[1], m[2] - 1, m[3])) !== value) throw new Error('日期要写成 2026-01-31 这样');
  return value;
}

function clean(e) {
  const title = String(e.title ?? '').replace(/\s+/g, ' ').trim();
  if (!title) throw new Error('要写清楚是什么钱');
  if (!TYPES.includes(e.type)) throw new Error('类型只有 expense（支出）和 income（收入）');
  const note = String(e.note ?? '').trim();
  const post = String(e.post ?? '').trim();
  return {
    id: e.id,
    date: parseDate(e.date || today()),
    type: e.type,
    amount: parseAmount(e.amount),
    category: String(e.category ?? '').trim() || '其他',
    title,
    ...(post && { post }),
    ...(note && { note }),
  };
}

export function createLedger(mediaRoot) {
  const dirOf = (account) => {
    const dir = path.join(mediaRoot, String(account));
    if (!/^[\w-]+$/.test(String(account ?? '')) || !fs.existsSync(dir)) throw new Error(`没有这个账号：${account || '（没写）'}`);
    return dir;
  };
  const fileOf = (account) => path.join(dirOf(account), 'finance.json');

  function read(account) {
    const file = fileOf(account);
    if (!fs.existsSync(file)) return [];
    let saved;
    try {
      saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      saved = null;
    }
    if (!Array.isArray(saved?.entries)) throw new Error(`${file} 格式有误，先修好再记账`);
    return saved.entries;
  }

  function change(account, edit) {
    const file = fileOf(account);
    return withLock(file, () => {
      const entries = read(account);
      const result = edit(entries);
      entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      fs.writeFileSync(`${file}.tmp`, `${JSON.stringify({ version: 1, currency: 'CNY', entries }, null, 2)}\n`);
      fs.renameSync(`${file}.tmp`, file);
      return result;
    });
  }

  const indexOf = (entries, id) => {
    const at = entries.findIndex((e) => e.id === id);
    if (at < 0) throw new Error(`没有这一笔：${id}`);
    return at;
  };

  return {
    list: read,
    accounts: () => fs.readdirSync(mediaRoot, { withFileTypes: true }).filter((d) => d.isDirectory() && /^[\w-]+$/.test(d.name)).map((d) => d.name),
    add: (account, entry, { again = false } = {}) =>
      change(account, (entries) => {
        const next = clean({ ...entry, id: `f-${randomBytes(4).toString('hex')}` });
        const same = entries.find((e) => ['date', 'type', 'amount', 'title'].every((k) => e[k] === next[k]));
        if (same && !again) {
          const err = new Error(`已经有一笔一样的了：${same.id}`);
          err.duplicate = true;
          throw err;
        }
        entries.unshift(next);
        return next;
      }),
    update: (account, id, patch) =>
      change(account, (entries) => {
        const at = indexOf(entries, id);
        entries[at] = clean({ ...entries[at], ...patch, id });
        return entries[at];
      }),
    remove: (account, id) => change(account, (entries) => entries.splice(indexOf(entries, id), 1)[0]),
  };
}

/** Totals for entries whose date starts with `period` ('' = all, '2026', '2026-01'). */
export function summarize(entries, period = '') {
  const sum = { expense: 0, income: 0 };
  const byCategory = { expense: {}, income: {} };
  let count = 0;
  for (const e of entries) {
    if (!e.date.startsWith(period)) continue;
    count++;
    sum[e.type] += cents(e.amount);
    byCategory[e.type][e.category] = (byCategory[e.type][e.category] || 0) + cents(e.amount);
  }
  const yuan = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([category, c]) => ({ category, amount: c / 100 }));
  return { count, expense: sum.expense / 100, income: sum.income / 100, balance: (sum.income - sum.expense) / 100, categories: { expense: yuan(byCategory.expense), income: yuan(byCategory.income) } };
}
