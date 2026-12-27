import { parseArgs } from 'node:util';
import { createAnalytics } from '../../studio/analytics.mjs';
import { createPostMatcher } from '../../studio/match.mjs';
import { dailyGains, lastGain, syncedPlatform } from '../data/gains.mjs';
import { PLATFORMS, publishMs } from '../forecast/forecast.mjs';
import { HELP, printPage, unknownMessage } from '../help.mjs';
import { CMD, home, mediaRoot, needAccount } from '../workspace.mjs';
import { openPage, ready, studio } from './studio.mjs';

const METRICS = { views: '播放', likes: '点赞', comments: '评论', collects: '收藏', shares: '分享' };
const OPTIONS = {
  account: { type: 'string', short: 'a' }, platform: { type: 'string', short: 'p', multiple: true }, metric: { type: 'string', short: 'm' },
  days: { type: 'string' }, limit: { type: 'string', short: 'n' }, sort: { type: 'string' }, post: { type: 'string' }, json: { type: 'boolean' },
};
export const ALLOWED = { show: ['account', 'platform', 'metric', 'days', 'json'], posts: ['account', 'platform', 'sort', 'limit', 'json'], comments: ['account', 'platform', 'post', 'json'], sync: ['account', 'platform', 'json'] };

const sum = (items, key) => {
  const known = items.map((i) => i.metrics[key]).filter((v) => typeof v === 'number');
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
};
const pick = (metrics) => Object.fromEntries(Object.keys(METRICS).map((k) => [k, metrics[k] ?? null]));
const said = (n) => (n == null ? '—' : String(n));
const signed = (n) => (n == null ? '' : `${n < 0 ? '' : '+'}${n}`);
const when = (iso) => (iso ? new Date(iso).toLocaleString('sv-SE').slice(0, 16) : '');
/** Text from the platforms goes on one line, so it cannot look like our own output. */
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function count(value, name, fallback) {
  if (value === undefined) return fallback;
  if (!/^[1-9]\d{0,3}$/.test(value)) throw new Error(`${name} 要写成正整数`);
  return Number(value);
}

export async function runData(args) {
  const [sub, ...rest] = args;
  if (!sub) return printPage('data');
  if (!Object.hasOwn(HELP.data.subs, sub)) throw new Error(unknownMessage(['data'], sub));
  const { values: o } = parseArgs({ args: rest, options: Object.fromEntries(ALLOWED[sub].map((k) => [k, OPTIONS[k]])) });
  const account = needAccount(o.account);
  for (const p of o.platform || []) if (!Object.hasOwn(PLATFORMS, p)) throw new Error(`平台只有：${Object.keys(PLATFORMS).join(' ')}`);
  const root = mediaRoot();
  const read = () => createAnalytics({ mediaRoot: root, matchPosts: createPostMatcher(root) }).read(account);
  const data = read();
  const bound = Object.keys(PLATFORMS).filter((p) => data.bindings[p]);
  const notBound = (o.platform || []).filter((p) => !bound.includes(p));
  if (notBound.length) throw new Error(`${notBound.map((p) => PLATFORMS[p]).join('、')}还没连接。让用户在 Studio 的「连接器」里连`);
  if (!bound.length) throw new Error('这个账号还没连接任何平台。让用户在 Studio 的「连接器」里连');
  const platforms = o.platform ? bound.filter((p) => o.platform.includes(p)) : bound;

  if (sub === 'sync') return sync({ account, platforms, before: data, read, json: o.json });
  const items = platforms.flatMap((p) => data.platforms[p]?.items || []);
  if (!items.length) throw new Error(`还没有数据。先同步一次：${CMD} data sync -a ${account}`);
  if (sub === 'show') return show(o, data, platforms);
  if (sub === 'posts') return posts(o, items);
  return comments(o, items);
}

function show(o, data, platforms) {
  const metric = o.metric || 'views';
  if (!Object.hasOwn(METRICS, metric)) throw new Error(`-m 只有：${Object.keys(METRICS).join(' ')}`);
  const days = count(o.days, '--days', 14);
  const rows = platforms.map((p) => {
    const items = data.platforms[p]?.items || [];
    return {
      platform: p,
      name: PLATFORMS[p],
      syncedAt: data.platforms[p]?.scrapedAt || null,
      followers: data.bindings[p].followers ?? null,
      posts: items.length,
      ...Object.fromEntries(Object.keys(METRICS).map((k) => [k, sum(items, k)])),
      gained: Object.fromEntries(Object.keys(METRICS).map((k) => [k, lastGain(syncedPlatform(data, p, k, publishMs))])),
      waiting: Boolean(data.pending[p]),
    };
  });
  const daily = dailyGains(platforms.map((p) => syncedPlatform(data, p, metric, publishMs)), days).map((d) => ({ day: d.name, value: d.empty ? null : d.value }));
  if (o.json) return console.log(JSON.stringify({ account: data.projectId, platforms: rows, daily: { metric, days: daily } }, null, 1));

  console.log(['平台', '粉丝', ...Object.values(METRICS), '作品', '上次同步'].join('\t'));
  for (const r of rows) {
    const cells = Object.keys(METRICS).map((k) => `${said(r[k])}${r.gained[k] == null ? '' : `（${signed(r.gained[k])}）`}`);
    console.log([r.name, said(r.followers), ...cells, r.posts, when(r.syncedAt) || '没同步过', r.waiting ? '有数据等用户在 Studio 里确认是哪个号' : ''].filter((c) => c !== '').join('\t'));
  }
  console.log(`— 是平台没给这个数字。括号里是比上次同步多了多少`);
  if (!daily.length) return console.log(`\n每天新增${METRICS[metric]}：同步过两次才算得出来`);
  console.log(`\n每天新增${METRICS[metric]}（和上次同步比，算在同步那天）`);
  for (const d of daily) console.log(`  ${d.day}\t${d.value == null ? '没有同步' : signed(d.value)}`);
}

function posts(o, items) {
  const sort = o.sort || 'new';
  if (sort !== 'new' && !Object.hasOwn(METRICS, sort)) throw new Error(`--sort 只有：new ${Object.keys(METRICS).join(' ')}`);
  const limit = count(o.limit, '-n', 20);
  const sorted = [...items].sort((a, b) => (sort === 'new' ? publishMs(b.publishTime) - publishMs(a.publishTime) : (b.metrics[sort] ?? -1) - (a.metrics[sort] ?? -1)));
  const list = sorted.slice(0, limit);
  // Everything the platform gave, e.g. completionRate; the five main ones are always there, null when unknown
  if (o.json) return console.log(JSON.stringify(list.map((i) => ({ platform: i.platform, id: i.id, post: i.postId || null, title: i.title, published: i.publishTime, url: i.url, metrics: { ...i.metrics, ...pick(i.metrics) }, comments: i.comments?.length ?? null })), null, 1));
  console.log(['平台', '发布时间', ...Object.values(METRICS), '作品', '标题'].join('\t'));
  for (const i of list) console.log([PLATFORMS[i.platform], flat(i.publishTime), ...Object.keys(METRICS).map((k) => said(i.metrics[k])), i.postId || '—', flat(i.title)].join('\t'));
  console.log(`(${list.length}${items.length > list.length ? `/${items.length}` : ''})`);
}

function comments(o, items) {
  const chosen = items.filter((i) => !o.post || i.postId === o.post || i.id === o.post);
  if (o.post && !chosen.length) throw new Error(`同步过的数据里没有 ${o.post}`);
  const read = chosen.filter((i) => i.comments);
  if (o.json) return console.log(JSON.stringify(read.map((i) => ({ platform: i.platform, id: i.id, post: i.postId || null, title: i.title, readAt: i.commentsAt, comments: i.comments })), null, 1));
  if (!read.length) return console.log('还没读过评论。让用户在 Studio 的数据页点开这条帖子，同步一次');
  for (const i of read) {
    console.log(`${PLATFORMS[i.platform]}\t${i.postId || i.id}\t${flat(i.title)}\t${i.comments.length} 条，${when(i.commentsAt)} 读的`);
    for (const c of i.comments) console.log(`  ${flat(c.author)}${c.likes ? `（${c.likes} 赞）` : ''}：${flat(c.text)}`);
  }
}

const NO_PAGE = '没有 Studio 页面来接这次同步。让用户用装了 Ooomni 插件的浏览器打开';

/** Studio's page hands the job to the browser extension. Here we ask, wait, and say what came of it. */
async function sync({ account, platforms, before, read, json }) {
  const say = (s) => console.error(s); // progress only; the result goes to stdout
  const service = studio(say);
  const state = await service.health();
  if (state === 'other') throw new Error(`端口被别的程序占着，Studio 打不开：${service.url}`);
  if (state === 'down') {
    if (!ready()) throw new Error(`还没有内容文件夹。先运行：${CMD} studio`);
    await service.start();
  }
  const call = async (pathname, body) => {
    const res = await fetch(`${service.url}${pathname}`, { signal: AbortSignal.timeout(10_000), ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    if (!res.headers.get('content-type')?.includes('json')) throw new Error(`Studio 后台还是旧版，先重启：${CMD} studio restart`);
    const answer = await res.json();
    if (!res.ok) throw new Error(answer.error || `Studio 返回 ${res.status}`);
    return answer;
  };

  let { job } = await call('/api/sync-job', { projectId: account, platforms, home: home() });
  const { id, createdAt } = job;
  say(`开始同步：${platforms.map((p) => PLATFORMS[p]).join('、')}。浏览器会自己打开各平台的后台，读完就关`);
  const from = Date.now();
  let opened = false;
  let last = '';
  while (['waiting', 'claimed', 'running'].includes(job.status)) {
    await sleep(700);
    ({ job } = await call('/api/sync-job'));
    if (job?.id !== id) throw new Error('Studio 中途重启了，不知道有没有同步完。过一会儿再试');
    const waited = Date.now() - from;
    if (job.status === 'waiting' && !opened && (job.noExtension || waited > 5000)) {
      opened = true;
      say('没有能用的 Studio 页面，正在打开一个');
      openPage(service.url);
    }
    if (job.status === 'waiting' && waited > 30_000) throw new Error(job.noExtension ? `Studio 页面开着，但没有检测到 Ooomni 插件。让用户看怎么装：${service.url}/extension` : `${NO_PAGE} ${service.url}`);
    if (job.message && job.message !== last && job.status === 'running') say((last = job.message));
  }

  const data = read();
  const since = Date.parse(createdAt);
  const results = platforms.map((p) => {
    const at = data.trends[p]?.at(-1)?.at;
    if (at && Date.parse(at) >= since && at !== before.trends[p]?.at(-1)?.at) return { platform: p, ok: true, posts: data.platforms[p].items.length, gainedViews: lastGain(syncedPlatform(data, p, 'views', publishMs)) };
    if (Date.parse(data.pending[p]?.syncedAt) >= since) return { platform: p, ok: false, code: 'confirm_account', error: '读到了，但要用户在 Studio 的「连接器」里确认是哪个号' };
    const e = job.errors?.[p];
    if (e) return { platform: p, ok: false, code: e.code || 'error', error: e.error || '没读到' };
    // e.g. the browser is logged in to another account: only the message says which
    return { platform: p, ok: false, code: job.status === 'cancelled' ? 'cancelled' : 'not_saved', error: job.status === 'cancelled' ? '被取消了' : flat(job.message) || '没有存进来' };
  });
  if (results.some((r) => !r.ok)) process.exitCode = 1;
  if (json) return console.log(JSON.stringify({ account, status: job.status, platforms: results }, null, 1));
  for (const r of results) console.log(r.ok ? `好了\t${PLATFORMS[r.platform]}\t${r.posts} 条作品${r.gainedViews == null ? '' : `\t播放 ${signed(r.gainedViews)}`}` : `没成\t${PLATFORMS[r.platform]}\t${flat(r.error)}`);
  if (results.some((r) => r.code === 'login_required')) console.log('要登录的平台，让用户自己在浏览器里登录，再同步一次');
  if (results.some((r) => r.ok)) console.log(`看数据：${CMD} data show -a ${account}`);
}
