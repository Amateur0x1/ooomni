import { parseArgs } from 'node:util';
import { createAnalytics } from '../../studio/analytics.mjs';
import { createPostMatcher } from '../../studio/match.mjs';
import { HELP, printPage, unknownMessage } from '../help.mjs';
import { CMD, mediaRoot } from '../workspace.mjs';
import { createForecasts, PLATFORMS } from '../forecast/forecast.mjs';

const OPTIONS = { account: { type: 'string', short: 'a' }, platform: { type: 'string', short: 'p' }, why: { type: 'string' }, me: { type: 'boolean' }, json: { type: 'boolean' } };
export const ALLOWED = { brief: ['account', 'platform', 'json'], add: ['account', 'platform', 'why', 'me'], list: ['account', 'json'], lesson: ['account', 'platform'] };
/** The synced numbers are read by Studio's own code, so both always agree on them. */
function open() {
  const root = mediaRoot();
  return createForecasts(root, createAnalytics({ mediaRoot: root, matchPosts: createPostMatcher(root) }).read);
}

const said = (g) => (!g ? '没猜' : g.hidden ? '猜了（你猜完才给看）' : g.late ? '发布后才猜，不算' : `${g.views}${g.off ? `（差 ${g.off.toFixed(1)} 倍，${g.off <= 1.5 ? '准' : '不准'}）` : ''}`);
const STATE = { waiting: '还没发', live: '发了，没满 7 天', due: `满 7 天了，同步一次就有结果（${CMD} data sync）`, settled: '有结果' };
const line = (r) => [r.item, PLATFORMS[r.platform], STATE[r.state], `AI ${said(r.ai)}`, `用户 ${said(r.me)}`, r.actual ? `实际 ${r.actual.views}（第 ${r.actual.day} 天）` : r.now ? `目前 ${r.now.views}（第 ${r.now.day} 天）` : '', r.title].filter(Boolean).join('\t');
const leaning = (s) => (!s.count ? '还没有结果' : `${s.count} 条有结果，一般差 ${s.off.toFixed(1)} 倍，${s.lean > 1.15 ? `习惯猜高 ${s.lean.toFixed(1)} 倍` : s.lean < 0.87 ? `习惯猜低 ${(1 / s.lean).toFixed(1)} 倍` : '没有明显偏高偏低'}`);

export async function runForecast(args) {
  const [sub, ...rest] = args;
  if (!sub) return printPage('forecast');
  if (!Object.hasOwn(HELP.forecast.subs, sub)) throw new Error(unknownMessage(['forecast'], sub));
  const { values: o, positionals } = parseArgs({ args: rest, options: Object.fromEntries(ALLOWED[sub].map((k) => [k, OPTIONS[k]])), allowPositionals: true });
  if (positionals.length !== { brief: 1, add: 2, list: 0, lesson: 2 }[sub]) throw new Error(`参数不对，见 ${CMD} forecast ${sub} --help`);
  if (!o.account) throw new Error('要写是哪个账号：-a <账号>');
  if (['add', 'lesson'].includes(sub) && !o.platform) throw new Error(`要写是哪个平台：-p <${Object.keys(PLATFORMS).join(' | ')}>`);
  if (o.platform && !Object.hasOwn(PLATFORMS, o.platform)) throw new Error(`平台只有：${Object.keys(PLATFORMS).join(' ')}`);
  const forecasts = open();
  const [item, value] = positionals;

  if (sub === 'add') {
    const by = o.me ? 'me' : 'ai';
    if (by === 'ai' && !o.why?.trim()) throw new Error('要写为什么：--why "..."，以后才知道错在哪');
    forecasts.guess(o.account, { item, platform: o.platform, by, views: value, why: o.why });
    console.log(`记好了\t${line(forecasts.readAs('ai', o.account).rows.find((r) => r.item === item && r.platform === o.platform))}`);
  } else if (sub === 'lesson') {
    forecasts.lesson(o.account, { item, platform: o.platform, text: value });
    console.log('记好了');
  } else if (sub === 'list') {
    const data = forecasts.readAs('ai', o.account);
    if (o.json) return console.log(JSON.stringify(data, null, 1));
    for (const r of data.rows) console.log(line(r));
    console.log(`AI\t${leaning(data.summary.ai)}\n用户\t${leaning(data.summary.me)}`);
  } else {
    const plan = forecasts.schedule(o.account).find((i) => i.id === item);
    if (!plan) throw new Error(`日历和「灵感与选题」里没有 ${item}`);
    const data = forecasts.readAs('ai', o.account);
    const platforms = o.platform ? [o.platform] : plan.platforms?.length ? plan.platforms : Object.keys(data.reference);
    const recent = (p) => forecasts.recent(o.account, p);
    const past = data.rows.filter((r) => r.state === 'settled' && platforms.includes(r.platform));
    if (o.json) return console.log(JSON.stringify({ plan, summary: data.summary.ai, platforms: platforms.map((p) => ({ platform: p, reference: data.reference[p] || null, recent: recent(p) })), past }, null, 1));
    console.log(`${plan.id}  ${plan.title}\n时间：${plan.date ? `${plan.date} ${plan.time}` : '没定'}${plan.kind ? `\n系列：${plan.kind}` : ''}${plan.note ? `\n怎么做：${plan.note}` : ''}\n你以前的预测：${leaning(data.summary.ai)}`);
    for (const p of platforms) {
      const ref = data.reference[p];
      console.log(`\n${PLATFORMS[p]}（-p ${p}）\n  以往：${ref ? `最近 ${ref.count} 条，一半落在 ${ref.low}–${ref.high}，中间值 ${ref.median}` : '发得太少，没有参考'}`);
      for (const i of recent(p)) console.log(`  ${i.date}\t${i.views}\t${i.title}`);
      const now = data.rows.find((r) => r.item === item && r.platform === p);
      if (now) console.log(`  这条：AI ${said(now.ai)}，用户 ${said(now.me)}`);
    }
    if (past.length) console.log(`\n以前猜过的：`);
    for (const r of past) console.log(`  ${line(r)}${r.ai?.why ? `\n    AI 当时的理由：${r.ai.why}` : ''}${r.me?.why ? `\n    用户当时的理由：${r.me.why}` : ''}${r.lesson ? `\n    学到的：${r.lesson}` : ''}`);
    console.log(`\n记下你的预测：${CMD} forecast add ${item} <播放量> -a ${o.account} -p <平台> --why "..."`);
  }
}
