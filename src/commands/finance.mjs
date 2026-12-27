import { parseArgs } from 'node:util';
import { HELP, printPage, unknownMessage } from '../help.mjs';
import { CMD, mediaRoot } from '../workspace.mjs';
import { createLedger, summarize } from '../finance/ledger.mjs';

const text = { type: 'string' };
const OPTIONS = {
  account: { ...text, short: 'a' }, category: { ...text, short: 'c' }, date: { ...text, short: 'd' }, period: { ...text, short: 'p' },
  amount: text, title: text, post: text, note: text,
  income: { type: 'boolean' }, expense: { type: 'boolean' }, again: { type: 'boolean' }, json: { type: 'boolean' },
};
export const ALLOWED = {
  add: ['account', 'category', 'date', 'post', 'note', 'income', 'expense', 'again', 'json'],
  list: ['account', 'period', 'category', 'income', 'expense', 'json'],
  summary: ['account', 'period', 'json'],
  edit: ['account', 'amount', 'title', 'category', 'date', 'post', 'note', 'income', 'expense', 'json'],
  remove: ['account', 'json'],
};

const money = (n) => `${n < 0 ? '-' : ''}¥${Math.abs(n).toFixed(2)}`;
const line = (e) => [e.id, e.date, e.type === 'income' ? '收入' : '支出', money(e.amount), e.category, e.title, e.post || '', e.note || ''].join('\t').trimEnd();

export async function runFinance(args) {
  const [sub, ...rest] = args;
  if (!sub) return printPage('finance');
  if (!Object.hasOwn(HELP.finance.subs, sub)) throw new Error(unknownMessage(['finance'], sub));
  const { values: o, positionals } = parseArgs({ args: rest, options: Object.fromEntries(ALLOWED[sub].map((k) => [k, OPTIONS[k]])), allowPositionals: true });
  const expected = { add: 2, edit: 1, remove: 1, list: 0, summary: 0 }[sub];
  if (positionals.length !== expected) throw new Error(`参数不对，见 ${CMD} finance ${sub} --help`);
  if (o.income && o.expense) throw new Error('--income 和 --expense 只能选一个');
  if (o.period && !/^\d{4}(-\d{2})?$/.test(o.period)) throw new Error('--period 写成 2026 或 2026-01');
  const type = o.income ? 'income' : o.expense ? 'expense' : undefined;
  const ledger = createLedger(mediaRoot());
  if (!o.account && ['add', 'edit', 'remove'].includes(sub)) throw new Error(`要写是哪个账号：-a <${ledger.accounts().join(' | ')}>`);
  const print = (e, word) => console.log(o.json ? JSON.stringify(e, null, 1) : `${word}\t${line(e)}`);

  if (sub === 'add') {
    const [amount, title] = positionals;
    try {
      print(ledger.add(o.account, { amount, title, type: type || 'expense', category: o.category, date: o.date, post: o.post, note: o.note }, { again: o.again }), '记好了');
    } catch (e) {
      if (e.duplicate) e.message += '。真的是另外一笔就加 --again';
      throw e;
    }
  } else if (sub === 'edit') {
    const patch = Object.fromEntries(['amount', 'title', 'category', 'date', 'post', 'note'].filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
    if (type) patch.type = type;
    if (!Object.keys(patch).length) throw new Error(`没写要改什么，见 ${CMD} finance edit --help`);
    print(ledger.update(o.account, positionals[0], patch), '改好了');
  } else if (sub === 'remove') {
    print(ledger.remove(o.account, positionals[0]), '删掉了');
  } else {
    const accounts = o.account ? [o.account] : ledger.accounts();
    if (sub === 'list') {
      const rows = accounts.flatMap((account) => ledger.list(account).filter((e) => e.date.startsWith(o.period || '') && (!type || e.type === type) && (!o.category || e.category === o.category)).map((e) => ({ account, ...e })));
      if (o.json) console.log(JSON.stringify(rows, null, 1));
      else {
        for (const e of rows) console.log(o.account ? line(e) : `${e.account}\t${line(e)}`);
        console.log(`(${rows.length})`);
      }
    } else {
      const all = accounts.map((account) => ({ account, ...summarize(ledger.list(account), o.period || '') }));
      if (o.json) console.log(JSON.stringify(all, null, 1));
      else
        for (const s of all) {
          console.log(`${s.account}\t支出 ${money(s.expense)}\t收入 ${money(s.income)}\t结余 ${money(s.balance)}\t${s.count} 笔`);
          for (const t of ['expense', 'income']) for (const c of s.categories[t]) console.log(`  ${t === 'income' ? '收入' : '支出'}\t${c.category}\t${money(c.amount)}`);
        }
    }
  }
}
