// Views forecasts: media/<account>/forecasts.json. Used by `ooomni forecast` and by Studio's calendar.
// The user and the AI each guess before a post goes out; the real number after 7 days settles it.
import fs from 'node:fs';
import path from 'node:path';
import { withLock } from '../locked.mjs';

export const PLATFORMS = { xhs: '小红书', douyin: '抖音', wechat: '公众号', bilibili: 'B站', instagram: 'Instagram', youtube: 'YouTube', x: 'X' };
export const SETTLE_DAYS = 7;
export const CLOSE = 1.5; // within 1.5x counts as a hit
const DAY = 86_400_000;

/** '300', '1,200', '1.2万', '1.2w', '3千' */
export function parseViews(value) {
  const m = String(value ?? '').trim().replaceAll(',', '').match(/^(\d+(?:\.\d+)?)\s*(万|w|千|k)?$/i);
  const n = m ? Math.round(Number(m[1]) * ({ 万: 1e4, w: 1e4, 千: 1e3, k: 1e3 }[m[2]?.toLowerCase()] || 1)) : NaN;
  if (!Number.isFinite(n) || n > 1e10) throw new Error('播放量写成数字，例如 300 或 1.2万');
  return n;
}

/** Platforms write times their own way, sometimes after words like 定时发布. 0 = could not read it. */
export function publishMs(s) {
  const text = String(s || '');
  const m = text.match(/(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})日?(?:\s+(\d{1,2}):(\d{2}))?/);
  if (m && !text.includes('T')) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime();
  return Date.parse(text) || 0;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const quantile = (sorted, q) => {
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  return sorted[lo] + ((sorted[lo + 1] ?? sorted[lo]) - sorted[lo]) * (at - lo);
};
const median = (list) => (list.length ? quantile([...list].sort((a, b) => a - b), 0.5) : null);

/** How many times off, never below 1. A handful of views either way must not look like a huge miss. */
export const timesOff = (guess, actual) => {
  const [g, a] = [Math.max(guess, 10), Math.max(actual, 10)];
  return Math.max(g / a, a / g);
};

/** What recent posts got there. Only posts older than 7 days: younger ones are still growing. */
export function referenceOf(items, now = Date.now()) {
  const old = items
    .map((i) => ({ title: i.title, at: publishMs(i.publishTime), views: num(i.metrics?.views) }))
    .filter((i) => i.at && i.views !== null && now - i.at >= SETTLE_DAYS * DAY)
    .sort((a, b) => b.at - a.at)
    .slice(0, 20);
  if (old.length < 3) return null;
  const views = old.map((i) => i.views).sort((a, b) => a - b);
  return { count: old.length, low: Math.round(quantile(views, 0.25)), median: Math.round(quantile(views, 0.5)), high: Math.round(quantile(views, 0.75)) };
}

function summarize(rows, by) {
  const scored = rows.filter((r) => r.state === 'settled' && r[by]?.views != null).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const off = scored.map((r) => r[by].off);
  const lean = median(scored.map((r) => Math.log(Math.max(r[by].views, 10) / Math.max(r.actual.views, 10))));
  return {
    count: scored.length,
    off: median(off),
    hits: off.filter((n) => n <= CLOSE).length,
    lean: lean === null ? null : Math.exp(lean), // above 1: usually guesses too high
    recent: off.length >= 10 ? median(off.slice(0, 5)) : null,
    before: off.length >= 10 ? median(off.slice(5)) : null,
  };
}

/** readAnalytics(account) gives what Studio's analytics.read gives; without it there is no history to compare with. */
export function createForecasts(mediaRoot, readAnalytics = () => null) {
  const fileOf = (account) => {
    const dir = path.join(mediaRoot, String(account));
    if (!/^[\w-]+$/.test(String(account ?? '')) || !fs.existsSync(dir)) throw new Error(`没有这个账号：${account || '（没写）'}`);
    return path.join(dir, 'forecasts.json');
  };
  const scheduleOf = (account) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(path.dirname(fileOf(account)), 'schedule.json'), 'utf8')).items || [];
    } catch {
      return [];
    }
  };
  function load(account) {
    const file = fileOf(account);
    if (!fs.existsSync(file)) return [];
    let saved;
    try {
      saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      saved = null;
    }
    if (!Array.isArray(saved?.forecasts)) throw new Error(`${file} 格式有误，先修好再预测`);
    return saved.forecasts;
  }
  function change(account, edit) {
    const file = fileOf(account);
    return withLock(file, () => {
      const list = load(account);
      edit(list);
      fs.writeFileSync(`${file}.tmp`, `${JSON.stringify({ version: 1, forecasts: list }, null, 2)}\n`);
      fs.renameSync(`${file}.tmp`, file);
    });
  }
  const check = (platform) => {
    if (!Object.hasOwn(PLATFORMS, platform)) throw new Error(`平台只有：${Object.keys(PLATFORMS).join(' ')}`);
    return platform;
  };

  /** The published post on the platform that this forecast is about, if it is out. */
  function findLive(forecast, plan, items, now) {
    const titles = [forecast.title, plan?.title].map(norm).filter((t) => t.length >= 4);
    const out = items
      .filter((i) => i.postId === forecast.item || titles.includes(norm(i.title)))
      .map((i) => ({ item: i, at: publishMs(i.publishTime) }))
      .filter((i) => i.at <= now)
      .sort((a, b) => a.at - b.at);
    const planned = plan?.date ? publishMs(`${plan.date} ${plan.time || '00:00'}`) : 0;
    // 公众号 writes 昨天: use the planned time
    for (const o of out) o.at ||= planned && planned <= now ? planned : 0;
    const first = Date.parse(forecast.guesses[0]?.at) || now;
    // An older run of the same post is not the one being guessed, unless its time has already come
    const due = plan?.status === 'published' || (planned && planned <= now);
    return out.find((o) => o.at && o.at >= first) || (due && out.filter((o) => o.at).at(-1)) || null;
  }

  function rowOf(forecast, plan, analytics, now) {
    const { item, platform } = forecast;
    const live = findLive(forecast, plan, analytics?.platforms?.[platform]?.items || [], now);
    const side = (by) => {
      const mine = forecast.guesses.filter((g) => g.by === by);
      // Only what was said before it went out counts
      const last = mine.filter((g) => !live || Date.parse(g.at) <= live.at + 60_000).at(-1);
      if (last && last.views !== null) return { views: last.views, why: last.why || '', at: last.at };
      return live && mine.some((g) => g.views !== null) ? { views: null, late: true } : null;
    };
    const row = { item, platform, title: plan?.title || forecast.title, me: side('me'), ai: side('ai'), lesson: forecast.lesson || '', publishedAt: null, state: 'waiting', actual: null, now: null };
    if (!live) return row;

    row.publishedAt = new Date(live.at).toISOString();
    const seen = [
      ...(analytics.itemTrends?.[`${platform}:${live.item.id}`] || []),
      { at: analytics.platforms[platform].scrapedAt, views: live.item.metrics?.views },
    ].filter((p) => num(p.views) !== null && Date.parse(p.at)).map((p) => ({ views: p.views, day: Math.floor((Date.parse(p.at) - live.at) / DAY) })).sort((a, b) => a.day - b.day);
    row.now = seen.at(-1) || null;
    row.actual = seen.find((p) => p.day >= SETTLE_DAYS) || null;
    row.state = row.actual ? 'settled' : now - live.at >= SETTLE_DAYS * DAY ? 'due' : 'live';
    if (row.actual) for (const by of ['me', 'ai']) if (row[by]?.views != null) row[by].off = timesOff(row[by].views, row.actual.views);
    return row;
  }

  function read(account, now = Date.now()) {
    const analytics = readAnalytics(account);
    const plans = new Map(scheduleOf(account).map((i) => [i.id, i]));
    const rows = load(account).map((f) => rowOf(f, plans.get(f.item), analytics, now));
    const reference = {};
    for (const [p, data] of Object.entries(analytics?.platforms || {})) reference[p] = referenceOf(data.items, now);
    return { rows, reference, summary: { me: summarize(rows, 'me'), ai: summarize(rows, 'ai') } };
  }

  /** Neither side sees the other's number before giving its own, or both end up with the same guess. */
  function readAs(viewer, account, now) {
    const other = viewer === 'me' ? 'ai' : 'me';
    const data = read(account, now);
    for (const r of data.rows) if (r.state === 'waiting' && r[other] && !r[viewer]) r[other] = { hidden: true };
    return data;
  }

  function guess(account, { item, platform, by, views, why = '' }, now = Date.now()) {
    check(platform);
    if (!['me', 'ai'].includes(by)) throw new Error('by 只有 me 和 ai');
    const plan = scheduleOf(account).find((i) => i.id === item);
    if (!plan) throw new Error(`日历和选题池里没有 ${item || '这一条'}，先把它加进去`);
    const next = { by, views: views === null || String(views).trim() === '' ? null : parseViews(views), why: String(why).trim().slice(0, 500), at: new Date(now).toISOString() };
    const analytics = readAnalytics(account);
    change(account, (list) => {
      let f = list.find((x) => x.item === item && x.platform === platform);
      const live = findLive(f || { item, title: plan.title, guesses: [] }, plan, analytics?.platforms?.[platform]?.items || [], now);
      if (live || plan.status === 'published') throw new Error(`《${plan.title}》已经发出去了，现在猜不算数`);
      if (!f) {
        if (next.views === null) return;
        list.push((f = { item, platform, title: plan.title, guesses: [] }));
      }
      f.title = plan.title;
      f.guesses.push(next);
    });
  }

  function lesson(account, { item, platform, text }) {
    check(platform);
    change(account, (list) => {
      const f = list.find((x) => x.item === item && x.platform === platform);
      if (!f) throw new Error(`没有预测过 ${item} 在${PLATFORMS[platform]}的播放量`);
      f.lesson = String(text ?? '').trim().slice(0, 1000);
    });
  }

  /** An idea got its post number: its guesses go with it. */
  function rename(account, from, to) {
    if (!load(account).some((f) => f.item === from)) return;
    change(account, (list) => {
      for (const f of list) if (f.item === from) f.item = to;
    });
  }

  /** Newest posts on a platform with their views, for judging what this one may get. */
  const recent = (account, platform) =>
    (readAnalytics(account)?.platforms?.[platform]?.items || [])
      .map((i) => ({ at: publishMs(i.publishTime), views: num(i.metrics?.views), title: i.title }))
      .filter((i) => i.at && i.at <= Date.now() && i.views !== null)
      .sort((a, b) => b.at - a.at)
      .slice(0, 12)
      .map(({ at, ...i }) => ({ date: new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 10), ...i }));

  return { read, readAs, guess, lesson, rename, recent, schedule: scheduleOf };
}
