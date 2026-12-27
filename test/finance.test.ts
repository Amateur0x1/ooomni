import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createLedger, parseAmount, summarize } from '../src/finance/ledger.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-finance-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
const media = path.join(tmp, 'media');
for (const id of ['a', 'b', 'c', 'd']) fs.mkdirSync(path.join(media, id), { recursive: true });
const bin = fileURLToPath(new URL('../bin/ooomni.mjs', import.meta.url));
const env = { ...process.env, OOOMNI_HOME: tmp };
const omni = (...args) => spawnSync('node', [bin, 'finance', ...args], { env, encoding: 'utf8' });

test('金额和日期写错就不收', () => {
  assert.deepEqual(['128', '¥1,280.50', '19.9元'].map(parseAmount), [128, 1280.5, 19.9]);
  for (const bad of ['', '0', '-5', '1.234', '1,2', '12abc', 'NaN', '1e3', null]) assert.throws(() => parseAmount(bad), undefined, String(bad));
  const ledger = createLedger(media);
  assert.throws(() => ledger.add('a', { amount: 1, title: 'x', type: 'expense', date: '2026-02-30' }));
  assert.throws(() => ledger.add('../a', { amount: 1, title: 'x', type: 'expense' }));
  assert.throws(() => ledger.add('nope', { amount: 1, title: 'x', type: 'expense' }));
  assert.equal(fs.existsSync(path.join(media, 'a/finance.json')), false);
});

test('合计不会有小数误差', () => {
  const e = (amount, type = 'expense') => ({ date: '2026-01-02', type, amount, category: '其他', title: 'x' });
  const s = summarize([e(0.1), e(0.2), e(1, 'income'), { ...e(9), date: '2025-12-31' }], '2026-01');
  assert.deepEqual([s.expense, s.income, s.balance, s.count], [0.3, 1, 0.7, 3]);
});

test('命令行：记、查、改、删', () => {
  const added = omni('add', '128', '剪映会员', '-a', 'b', '-c', '软件订阅', '-d', '2026-01-05', '--json');
  assert.equal(added.status, 0, added.stderr);
  const { id } = JSON.parse(added.stdout);
  const dup = omni('add', '128', '剪映会员', '-a', 'b', '-d', '2026-01-05');
  assert.equal(dup.status, 1);
  assert.match(dup.stderr, /--again/);
  assert.equal(omni('add', '500', '品牌合作', '-a', 'b', '--income', '-d', '2026-02-01').status, 0);
  assert.match(omni('add', '5', 'x').stderr, /a \| b/);
  assert.match(omni('summary', '-a', 'b', '-p', '2026').stdout, /支出 ¥128\.00\t收入 ¥500\.00\t结余 ¥372\.00/);
  assert.equal(omni('edit', id, '-a', 'b', '--amount', '99.5').status, 0);
  const rows = JSON.parse(omni('list', '-a', 'b', '-p', '2026-01', '--json').stdout);
  assert.deepEqual(rows.map((r) => [r.amount, r.category, r.title]), [[99.5, '软件订阅', '剪映会员']]);
  assert.equal(omni('remove', id, '-a', 'b').status, 0);
  assert.equal(createLedger(media).list('b').length, 1);
  assert.equal(omni('remove', id, '-a', 'b').status, 1);
});

test('同时记很多笔，一笔都不丢', async () => {
  const codes = await Promise.all(Array.from({ length: 8 }, (_, i) => new Promise((done) => spawn('node', [bin, 'finance', 'add', String(i + 1), `第 ${i} 笔`, '-a', 'c'], { env }).on('close', done))));
  assert.deepEqual(codes, Array(8).fill(0));
  assert.equal(createLedger(media).list('c').length, 8);
  assert.deepEqual(fs.readdirSync(path.join(media, 'c')), ['finance.json']);
});

test('账本文件坏了就报错，不覆盖', () => {
  const file = path.join(media, 'd/finance.json');
  fs.writeFileSync(file, '{坏了');
  assert.throws(() => createLedger(media).add('d', { amount: 1, title: 'x', type: 'expense' }), /格式有误/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{坏了');
});
