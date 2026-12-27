import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createForecasts, parseViews, publishMs, referenceOf, timesOff } from '../src/forecast/forecast.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-forecast-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
const media = path.join(tmp, 'media');
const DAY = 86_400_000;
const T0 = new Date(2026, 0, 1, 12, 0).getTime();
const at = (days) => T0 + days * DAY;
const clock = (ms) => {
  const d = new Date(ms);
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
};
let n = 0;
/** One account with M1 planned for day 2; live(...) puts it on the platform. */
function setup(plan = {}) {
  const id = `acc${n++}`;
  fs.mkdirSync(path.join(media, id), { recursive: true });
  const [date, time] = clock(at(2)).split(' ');
  fs.writeFileSync(path.join(media, id, 'schedule.json'), JSON.stringify({ items: [{ id: 'M1', title: '番茄炒蛋怎么做', date, time, status: 'ready', platforms: ['xhs'], ...plan }] }));
  const analytics = { platforms: { xhs: { scrapedAt: new Date(at(0)).toISOString(), items: [] } }, itemTrends: {} };
  const live = (publishTime, points, extra = {}) => {
    const p = points.map(([day, views]) => ({ at: new Date(at(day)).toISOString(), views }));
    analytics.platforms.xhs = { scrapedAt: p.at(-1).at, items: [{ id: 'n1', title: '番茄炒蛋，怎么做？', publishTime, metrics: { views: p.at(-1).views }, postId: null, ...extra }] };
    analytics.itemTrends['xhs:n1'] = p;
  };
  return { id, live, analytics, f: createForecasts(media, () => analytics) };
}
const say = (by, views, extra = {}) => ({ item: 'M1', platform: 'xhs', by, views, ...extra });

test('播放量和时间的各种写法', () => {
  assert.deepEqual(['300', '1,200', '1.2万', '1.5w', '3千', 0].map(parseViews), [300, 1200, 12000, 15000, 3000, 0]);
  for (const bad of ['', '-1', '很多', '1e5', null, 'NaN']) assert.throws(() => parseViews(bad), undefined, String(bad));
  assert.equal(publishMs('定时发布2026-01-02 19:00'), new Date(2026, 0, 2, 19).getTime());
  assert.equal(publishMs('昨天 23:42'), 0);
  assert.equal(timesOff(300, 100), 3);
  assert.equal(timesOff(100, 300), 3);
  assert.equal(timesOff(8, 2), 1);
});

test('参考只看满 7 天的，没有数字的不当成 0', () => {
  const item = (day, views) => ({ title: 'x', publishTime: clock(at(day)), metrics: { views } });
  const items = [item(0, 100), item(1, 200), item(2, 300), item(3, null), item(19, 9999)];
  assert.deepEqual(referenceOf(items, at(20)), { count: 3, low: 150, median: 200, high: 250 });
  assert.equal(referenceOf(items.slice(0, 2), at(20)), null);
});

test('各猜各的：自己猜完才看得到对方的', () => {
  const { id, f } = setup();
  f.guess(id, say('ai', 200, { why: '底子一百' }), at(0));
  assert.deepEqual(f.readAs('me', id, at(0)).rows[0].ai, { hidden: true });
  assert.equal(f.readAs('ai', id, at(0)).rows[0].ai.views, 200);
  f.guess(id, say('me', '1千'), at(1));
  assert.equal(f.readAs('me', id, at(1)).rows[0].ai.views, 200);
  assert.equal(f.readAs('ai', id, at(1)).rows[0].me.views, 1000);
  f.rename(id, 'M1', 'M8');
  assert.equal(f.read(id, at(1)).rows[0].item, 'M8');
  f.rename(id, 'M8', 'M1');
  f.guess(id, say('me', ''), at(1));
  assert.equal(f.readAs('me', id, at(1)).rows[0].me, null);
});

test('满 7 天才对答案，用第一次同步到的满 7 天的数', () => {
  const { id, live, f } = setup();
  f.guess(id, say('me', 300), at(0));
  f.guess(id, say('ai', 100), at(1));
  live(clock(at(2)), [[3, 40]]);
  let [r] = f.read(id, at(4)).rows;
  assert.deepEqual([r.state, r.actual, r.now], ['live', null, { views: 40, day: 1 }]);
  assert.equal(f.read(id, at(10)).rows[0].state, 'due');
  live(clock(at(2)), [[3, 40], [10, 100], [40, 900]]);
  const data = f.read(id, at(41));
  [r] = data.rows;
  assert.deepEqual([r.state, r.actual, r.me.off, r.ai.off], ['settled', { views: 100, day: 8 }, 3, 1]);
  assert.deepEqual([data.summary.me.count, data.summary.me.hits, data.summary.ai.hits, Math.round(data.summary.me.lean)], [1, 0, 1, 3]);
});

test('发出去以后猜的不算，已经同步到就直接不收', () => {
  const { id, live, f } = setup();
  f.guess(id, say('me', 300), at(0));
  f.guess(id, say('me', 50), at(3)); // 发了，但还没同步，当时不知道
  f.guess(id, say('ai', 50), at(3));
  live(clock(at(2)), [[4, 40], [10, 50]]);
  const [r] = f.read(id, at(11)).rows;
  assert.equal(r.me.views, 300);
  assert.deepEqual(r.ai, { views: null, late: true });
  assert.throws(() => f.guess(id, say('me', 50), at(11)), /已经发出去/);
  const done = setup({ status: 'published' });
  assert.throws(() => done.f.guess(done.id, say('me', 50), at(0)), /已经发出去/);
});

test('同一个作品以前发过一次，这次再发仍然能猜，也不会对错', () => {
  const { id, live, analytics, f } = setup();
  live(clock(at(-30)), [[-20, 5000]]);
  f.guess(id, say('me', 300), at(0));
  assert.equal(f.read(id, at(1)).rows[0].state, 'waiting');
  analytics.platforms.xhs.items.push({ id: 'n2', title: '换了标题', publishTime: clock(at(2)), metrics: { views: 100 }, postId: 'M1' });
  analytics.platforms.xhs.scrapedAt = new Date(at(10)).toISOString();
  assert.equal(f.read(id, at(11)).rows[0].actual.views, 100);
});

test('写错的不收，坏文件不覆盖', () => {
  const { id, f } = setup();
  assert.throws(() => f.guess(id, { ...say('me', 1), item: 'M9' }), /没有 M9/);
  assert.throws(() => f.guess(id, { ...say('me', 1), platform: 'weibo' }));
  assert.throws(() => f.guess('../x', say('me', 1)));
  assert.throws(() => f.lesson(id, { item: 'M1', platform: 'xhs', text: 'x' }));
  const file = path.join(media, id, 'forecasts.json');
  fs.writeFileSync(file, '{坏');
  assert.throws(() => f.guess(id, say('me', 1), at(0)), /格式有误/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{坏');
  assert.deepEqual(fs.readdirSync(path.dirname(file)).sort(), ['forecasts.json', 'schedule.json']);
});

test('命令行：看资料、猜、写学到的', () => {
  const { id, f } = setup({ date: '2099-01-01' });
  const bin = fileURLToPath(new URL('../bin/ooomni.mjs', import.meta.url));
  const omni = (...args) => spawnSync('node', [bin, 'forecast', ...args], { env: { ...process.env, OOOMNI_HOME: tmp }, encoding: 'utf8' });
  f.guess(id, say('me', 777));
  const brief = omni('brief', 'M1', '-a', id);
  assert.equal(brief.status, 0, brief.stderr);
  assert.match(brief.stdout, /番茄炒蛋怎么做/);
  assert.doesNotMatch(brief.stdout + omni('list', '-a', id, '--json').stdout, /777/);
  assert.match(omni('add', 'M1', '260', '-a', id, '-p', 'xhs').stderr, /--why/);
  const add = omni('add', 'M1', '260', '-a', id, '-p', 'xhs', '--why', '底子一百');
  assert.match(add.stdout, /AI 260\t用户 777/, add.stderr);
  assert.equal(omni('lesson', 'M1', '估高了', '-a', id, '-p', 'xhs').status, 0);
  assert.equal(f.read(id).rows[0].lesson, '估高了');
});
