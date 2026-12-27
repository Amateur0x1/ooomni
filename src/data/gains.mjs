// What was gained between syncs. Used by `ooomni data` and by Studio's dashboard, so both show the same numbers.

export function startOf(ms, unit) {
  const d = new Date(ms);
  if (unit === 'month') return new Date(d.getFullYear(), d.getMonth(), 1);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (unit === 'week' ? (d.getDay() + 6) % 7 : 0));
}
export const step = (d, unit, n = 1) =>
  unit === 'month' ? new Date(d.getFullYear(), d.getMonth() + n, 1) : new Date(d.getFullYear(), d.getMonth(), d.getDate() + n * (unit === 'week' ? 7 : 1));
export const shortDay = (d) => `${d.getMonth() + 1}/${d.getDate()}`;

const dayOf = (at) => startOf(Date.parse(at), 'day').getTime();

/** One platform of what analytics.read gives, in the shape the functions below take. publishMs reads a platform's own way of writing time. */
export function syncedPlatform(data, platform, metric, publishMs) {
  const published = new Map((data.platforms[platform]?.items || []).map((i) => [`${platform}:${i.id}`, publishMs(i.publishTime)]));
  return {
    syncs: (data.trends[platform] || []).map((t) => t.at),
    items: Object.entries(data.itemTrends)
      .filter(([id]) => id.startsWith(`${platform}:`))
      .map(([id, trend]) => ({ published: published.get(id) || 0, points: trend.flatMap((p) => (p[metric] == null ? [] : [{ at: p.at, value: p[metric] }])) })),
  };
}

/**
 * 逐条作品和上一次比，得到每次同步新增了多少。
 * 不能直接拿合计相减：合计只含最近 40 条，旧作品被挤出去会变成负数。
 */
function itemGains({ syncs, items }) {
  const order = [...syncs].sort();
  return items.flatMap(({ published, points }) =>
    points.flatMap((p, i) => {
      const before = order[order.indexOf(p.at) - 1];
      if (!before) return [];
      if (i > 0) return [{ at: p.at, value: p.value - points[i - 1].value }];
      // 上次同步之后才发的，全部算新增；早就发了只是这次才读到的，不算
      return published >= dayOf(before) ? [{ at: p.at, value: p.value }] : [];
    }),
  );
}

/** 最近一次同步比上一次多了多少；比不出来是 null */
export function lastGain(platform) {
  const last = [...platform.syncs].sort().pop();
  const gains = itemGains(platform).filter((g) => g.at === last);
  return gains.length ? gains.reduce((a, g) => a + g.value, 0) : null;
}

/** 每天新增，最多最近 limit 天：每次同步新增的数字，算到同步那天 */
export function dailyGains(platforms, limit = 30) {
  const days = new Map();
  for (const { syncs } of platforms) {
    const order = [...syncs].sort();
    order.slice(1).forEach((at, i) => {
      const day = dayOf(at);
      days.set(day, { value: 0, since: Math.min(days.get(day)?.since ?? Infinity, dayOf(order[i])) });
    });
  }
  for (const g of platforms.flatMap(itemGains)) days.get(dayOf(g.at)).value += g.value;
  if (!days.size) return [];
  const end = new Date(Math.max(...days.keys()));
  const earliest = Math.max(Math.min(...days.keys()), step(end, 'day', 1 - limit).getTime());
  const out = [];
  for (let d = new Date(earliest); d <= end; d = step(d, 'day')) {
    const day = days.get(d.getTime());
    const next = day && step(new Date(day.since), 'day');
    out.push({
      key: d.toISOString(),
      label: shortDay(d),
      // 中间几天没同步，分不出每天各多少，就写明是合计
      name: next && next < d ? `${shortDay(next)} 到 ${shortDay(d)} 的合计` : shortDay(d),
      value: day?.value ?? 0,
      ...(day ? {} : { empty: '这天没有同步' }),
    });
  }
  return out;
}
