const REQUEST_TIMEOUT_MS = 20000;
const USER_AGENT = 'ooomni-research/0.1 (public market research; read-only)';

const REDDIT_PAIN_THEMES = [
  {
    key: 'subscription_fatigue',
    label: '订阅疲劳 / 收费墙反感',
    enLabel: 'Subscription & Paywall Fatigue',
    pattern:
      /subscri|paywall|overpriced|monthly fee|yearly|too expensive|one-time|lifetime|free alternative|收费|订阅|太贵/i,
  },
  {
    key: 'maintenance_friction',
    label: '手动维护成本高 / 坚持不下去',
    enLabel: 'High Maintenance / Drop-off Friction',
    pattern:
      /manual|tedious|maintain|maintenance|keep up|gave up|stopped using|too much work|friction|burnout|exhausting|麻烦|坚持不下去/i,
  },
  {
    key: 'trust_quality',
    label: '内容质量差 / AI 垃圾内容 / 广告干扰',
    enLabel: 'Trust, AI Slop & Ad Clutter',
    pattern:
      /\bai\b|slop|fake|ads?\b|popup|life story|seo|bloated|inaccurate|unusable|spam|广告|假/i,
  },
  {
    key: 'workflow_gap',
    label: '流程割裂 / 缺少顺手工具（被迫用土办法）',
    enLabel: 'Workflow Gap & Workarounds',
    pattern:
      /wish there was|workaround|spreadsheet|google doc|apple notes|whiteboard|black hole|organize|import|sync|lost|missing/i,
  },
  {
    key: 'decision_fatigue',
    label: '决策疲劳 / 心理门槛高',
    enLabel: 'Decision Fatigue & Overwhelm',
    pattern:
      /decision fatigue|overwhelming|overwhelmed|mental load|what to|burnout|dread|struggle|hardest part|waste/i,
  },
];

const ATTENTION_CHANNELS = [
  { key: 'tiktok', label: 'TikTok', pattern: /\btiktok\b/i },
  { key: 'instagram', label: 'Instagram / Reels', pattern: /\b(instagram|ig reels?|reels?)\b/i },
  { key: 'youtube', label: 'YouTube', pattern: /\byoutube\b/i },
  { key: 'pinterest', label: 'Pinterest', pattern: /\bpinterest\b/i },
  { key: 'google_seo', label: 'Google / 博客搜索', pattern: /\b(google|blog|blogs|website|websites)\b/i },
  { key: 'ai_tools', label: 'ChatGPT / AI 工具', pattern: /\b(chatgpt|claude|gemini|ai)\b/i },
  { key: 'notes_diy', label: '备忘录 / 表格 / 纸笔土办法', pattern: /\b(apple notes|google docs?|google keep|notion|spreadsheet|excel|pen and paper|whiteboard|binder)\b/i },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function normalizeRedditUrl(rawUrl) {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl);
    if (!u.hostname.endsWith('reddit.com')) return null;
    const match = u.pathname.match(/^(\/r\/[^/]+\/comments\/[^/]+(?:\/[^/]*)?)/i);
    if (!match) return null;
    return `https://www.reddit.com${match[1].replace(/\/$/, '')}/`;
  } catch {
    return null;
  }
}

function extractSubredditFromUrl(url) {
  const match = String(url || '').match(/reddit\.com\/r\/([^/]+)\//i);
  return match ? `r/${match[1]}` : 'r/unknown';
}

function buildQueries(keyword, subreddits = []) {
  const srFilter =
    subreddits.length > 0
      ? ` (${subreddits.map((s) => `subreddit:${s.replace(/^r\//i, '')}`).join(' OR ')})`
      : '';

  const siteFilter =
    subreddits.length > 0
      ? `(${subreddits.map((s) => `site:reddit.com/r/${s.replace(/^r\//i, '')}`).join(' OR ')})`
      : 'site:reddit.com';

  return [
    {
      intent: 'pain',
      keyword,
      label: '痛点与吐槽',
      redditQuery: `${keyword} (frustrating OR hate OR struggle OR annoying OR "biggest problem")${srFilter}`,
      searchQuery: `${siteFilter} "${keyword}" (frustrating OR hate OR struggle OR annoying OR "biggest problem")`,
    },
    {
      intent: 'workaround',
      keyword,
      label: '现有土办法与替代需求',
      redditQuery: `${keyword} ("wish there was" OR workaround OR alternative OR "gave up" OR "stopped using")${srFilter}`,
      searchQuery: `${siteFilter} "${keyword}" ("wish there was" OR workaround OR alternative OR "gave up")`,
    },
    {
      intent: 'monetization',
      keyword,
      label: '工具口碑与付费态度',
      redditQuery: `${keyword} (app OR tool) (subscription OR paywall OR "worth it" OR overpriced)${srFilter}`,
      searchQuery: `${siteFilter} "${keyword}" (app OR tool) (subscription OR paywall OR "worth it")`,
    },
  ];
}

function mapSerperTbs(recent) {
  if (recent === 'week') return 'qdr:w';
  if (recent === 'month') return 'qdr:m';
  if (recent === 'year') return 'qdr:y';
  return undefined;
}

function mapBraveFreshness(recent) {
  if (recent === 'week') return 'pw';
  if (recent === 'month') return 'pm';
  if (recent === 'year') return 'py';
  return undefined;
}

function mapRedditTime(recent) {
  if (recent === 'week') return 'week';
  if (recent === 'month') return 'month';
  if (recent === 'all') return 'all';
  return 'year';
}

async function searchViaSerper(queries, { recent, apiKey }) {
  const posts = [];
  const tbs = mapSerperTbs(recent);

  for (const q of queries) {
    const body = { q: q.searchQuery, num: 12 };
    if (tbs) body.tbs = tbs;

    const res = await fetchWithTimeout('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'X-API-KEY': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`Serper API error (${res.status})`);
    }
    const data = await res.json();
    for (const item of data.organic || []) {
      const url = normalizeRedditUrl(item.link);
      if (!url) continue;
      posts.push({
        title: String(item.title || '').replace(/\s*:\s*r\/\w+$/i, '').trim(),
        subreddit: extractSubredditFromUrl(url),
        url,
        snippet: String(item.snippet || '').trim(),
        createdAt: item.date ? parseLooseDate(item.date) : null,
        score: null,
        numComments: null,
        intent: q.intent,
      });
    }
  }
  return posts;
}

async function searchViaBrave(queries, { recent, apiKey }) {
  const posts = [];
  const freshness = mapBraveFreshness(recent);

  for (const q of queries) {
    const params = new URLSearchParams({ q: q.searchQuery, count: '12' });
    if (freshness) params.set('freshness', freshness);

    const res = await fetchWithTimeout(`https://api.search.brave.com/res/v1/web/search?${params.toString()}`, {
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': apiKey,
      },
    });
    if (!res.ok) {
      throw new Error(`Brave Search API error (${res.status})`);
    }
    const data = await res.json();
    for (const item of data?.web?.results || []) {
      const url = normalizeRedditUrl(item.url);
      if (!url) continue;
      posts.push({
        title: String(item.title || '').replace(/\s*:\s*r\/\w+$/i, '').trim(),
        subreddit: extractSubredditFromUrl(url),
        url,
        snippet: String(item.description || '').trim(),
        createdAt: item.page_age || null,
        score: null,
        numComments: null,
        intent: q.intent,
      });
    }
  }
  return posts;
}

function mapPullPushAfterEpoch(recent) {
  const nowSec = Math.floor(Date.now() / 1000);
  if (recent === 'week') return nowSec - 7 * 86400;
  if (recent === 'month') return nowSec - 30 * 86400;
  if (recent === 'year') return nowSec - 365 * 86400;
  return null;
}

async function searchViaPullPush(queries, { recent, subreddits = [] }) {
  const posts = [];
  const after = mapPullPushAfterEpoch(recent);
  const keyword = queries[0]?.keyword || '';
  const srList = subreddits
    .map((s) => s.replace(/^r\//i, '').trim())
    .filter(Boolean)
    .slice(0, 3);

  const tasks = [];
  if (srList.length > 0) {
    for (const sr of srList) {
      tasks.push({ intent: 'pain', q: keyword, subreddit: sr });
      tasks.push({ intent: 'monetization', q: `${keyword} subscription`, subreddit: sr });
    }
  } else {
    tasks.push({ intent: 'pain', q: `${keyword} frustrating`, subreddit: null });
    tasks.push({ intent: 'workaround', q: `${keyword} alternative`, subreddit: null });
    tasks.push({ intent: 'monetization', q: `${keyword} subscription`, subreddit: null });
  }

  const results = await Promise.allSettled(
    tasks.map(async (item) => {
      const params = new URLSearchParams({
        q: item.q,
        size: '15',
      });
      if (item.subreddit) params.set('subreddit', item.subreddit);
      if (after) params.set('after', String(after));

      const res = await fetchWithTimeout(
        `https://api.pullpush.io/reddit/search/submission/?${params.toString()}`,
        {
          headers: {
            'User-Agent': USER_AGENT,
            Accept: 'application/json',
          },
        }
      );
      if (!res.ok) {
        throw new Error(`PullPush API returned HTTP ${res.status}`);
      }
      const data = await res.json();
      return (data?.data || []).map((d) => {
        const permalink = d.permalink || (d.subreddit && d.id ? `/r/${d.subreddit}/comments/${d.id}/` : null);
        const url = permalink ? normalizeRedditUrl(`https://www.reddit.com${permalink}`) : null;
        const createdIso = d.created_utc ? new Date(d.created_utc * 1000).toISOString() : null;
        const snippet = String(d.selftext || '')
          .replace(/\[removed\]|\[deleted\]/gi, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 260);
        return {
          title: String(d.title || '').trim(),
          subreddit: d.subreddit ? `r/${d.subreddit}` : extractSubredditFromUrl(url),
          url,
          snippet,
          createdAt: createdIso,
          score: typeof d.score === 'number' ? d.score : null,
          numComments: typeof d.num_comments === 'number' ? d.num_comments : null,
          intent: item.intent,
        };
      });
    })
  );

  for (const r of results) {
    if (r.status === 'fulfilled') {
      for (const p of r.value) {
        if (p.url && p.title) posts.push(p);
      }
    }
  }
  return posts;
}

async function searchViaRedditPublicJson(queries, { recent }) {
  const posts = [];
  const t = mapRedditTime(recent);

  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    if (i > 0) await sleep(650);
    const params = new URLSearchParams({
      q: q.redditQuery,
      sort: 'relevance',
      t,
      limit: '15',
      raw_json: '1',
      type: 'link',
    });
    const url = `https://www.reddit.com/search.json?${params.toString()}`;
    const res = await fetchWithTimeout(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`Reddit public JSON returned HTTP ${res.status}`);
    }
    const data = await res.json();
    const children = data?.data?.children || [];
    for (const child of children) {
      const d = child?.data;
      if (!d?.permalink) continue;
      const postUrl = normalizeRedditUrl(`https://www.reddit.com${d.permalink}`);
      if (!postUrl) continue;
      const createdIso = d.created_utc ? new Date(d.created_utc * 1000).toISOString() : null;
      const bodySnippet = String(d.selftext || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 260);
      posts.push({
        title: String(d.title || '').trim(),
        subreddit: d.subreddit_name_prefixed || extractSubredditFromUrl(postUrl),
        url: postUrl,
        snippet: bodySnippet,
        createdAt: createdIso,
        score: typeof d.score === 'number' ? d.score : null,
        numComments: typeof d.num_comments === 'number' ? d.num_comments : null,
        intent: q.intent,
      });
    }
  }
  return posts;
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function searchViaDuckDuckGoHtml(queries) {
  const posts = [];
  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    if (i > 0) await sleep(650);
    const params = new URLSearchParams({ q: q.searchQuery });
    const res = await fetchWithTimeout(`https://html.duckduckgo.com/html/?${params.toString()}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        Accept: 'text/html',
      },
    });
    if (!res.ok) {
      throw new Error(`DuckDuckGo HTML returned HTTP ${res.status}`);
    }
    const html = await res.text();
    const linkRe = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let match;
    while ((match = linkRe.exec(html)) !== null) {
      let href = decodeHtmlEntities(match[1]);
      if (href.includes('uddg=')) {
        try {
          const parsed = new URL(href.startsWith('//') ? `https:${href}` : href);
          href = decodeURIComponent(parsed.searchParams.get('uddg') || href);
        } catch {
          // keep original href
        }
      }
      const url = normalizeRedditUrl(href);
      if (!url) continue;
      const title = decodeHtmlEntities(match[2]).replace(/\s*:\s*r\/\w+$/i, '').trim();
      posts.push({
        title,
        subreddit: extractSubredditFromUrl(url),
        url,
        snippet: '',
        createdAt: null,
        score: null,
        numComments: null,
        intent: q.intent,
      });
    }
  }
  return posts;
}

function parseLooseDate(dateStr) {
  const ts = Date.parse(dateStr);
  if (!Number.isNaN(ts)) return new Date(ts).toISOString();
  return null;
}

function summarizeRedditPosts(rawPosts, { sourceMode, recent, warnings }) {
  const nowMs = Date.now();
  const byUrl = new Map();

  for (const item of rawPosts) {
    if (!item.url) continue;
    const existing = byUrl.get(item.url);
    if (existing) {
      if (!existing.intents.includes(item.intent)) {
        existing.intents.push(item.intent);
      }
      if (!existing.snippet && item.snippet) existing.snippet = item.snippet;
      if (existing.score === null && item.score !== null) existing.score = item.score;
      if (existing.numComments === null && item.numComments !== null) existing.numComments = item.numComments;
      continue;
    }

    const ageDays =
      item.createdAt && !Number.isNaN(Date.parse(item.createdAt))
        ? Math.max(0, Math.floor((nowMs - Date.parse(item.createdAt)) / (1000 * 60 * 60 * 24)))
        : null;

    byUrl.set(item.url, {
      title: item.title,
      subreddit: item.subreddit,
      url: item.url,
      snippet: item.snippet || '',
      createdAt: item.createdAt,
      ageDays,
      score: item.score,
      numComments: item.numComments,
      intents: [item.intent],
    });
  }

  const posts = [...byUrl.values()].sort((a, b) => {
    const engA = (a.score || 0) + (a.numComments || 0) * 2 + a.intents.length * 10;
    const engB = (b.score || 0) + (b.numComments || 0) * 2 + b.intents.length * 10;
    return engB - engA;
  });

  // 1. Subreddit Attention Map (where user attention actually lives)
  const srMap = new Map();
  for (const p of posts) {
    const key = p.subreddit || 'r/unknown';
    const entry = srMap.get(key) || { subreddit: key, postCount: 0, totalScore: 0, totalComments: 0 };
    entry.postCount += 1;
    entry.totalScore += p.score || 0;
    entry.totalComments += p.numComments || 0;
    srMap.set(key, entry);
  }
  const subredditAttention = [...srMap.values()]
    .sort((a, b) => b.postCount - a.postCount || b.totalComments - a.totalComments)
    .slice(0, 10)
    .map((s) => ({
      ...s,
      share: posts.length ? Math.round((s.postCount / posts.length) * 1000) / 10 : 0,
    }));

  // 2. Pain-Point Theme Clustering
  const painThemes = REDDIT_PAIN_THEMES.map((theme) => {
    const matches = posts.filter((p) => theme.pattern.test(`${p.title} ${p.snippet}`));
    return {
      key: theme.key,
      label: theme.label,
      enLabel: theme.enLabel,
      count: matches.length,
      share: posts.length ? Math.round((matches.length / posts.length) * 1000) / 10 : 0,
      samples: matches.slice(0, 4).map((m) => ({
        title: m.title,
        subreddit: m.subreddit,
        url: m.url,
        createdAt: m.createdAt,
        score: m.score,
        numComments: m.numComments,
      })),
    };
  }).sort((a, b) => b.count - a.count);

  // 3. Attention Channels / Mindshare Anchors
  const attentionChannels = ATTENTION_CHANNELS.map((ch) => {
    const matches = posts.filter((p) => ch.pattern.test(`${p.title} ${p.snippet}`));
    return {
      key: ch.key,
      label: ch.label,
      count: matches.length,
      share: posts.length ? Math.round((matches.length / posts.length) * 1000) / 10 : 0,
    };
  })
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count);

  return {
    sourceMode,
    recentWindow: recent,
    totalUnique: posts.length,
    subredditAttention,
    painThemes,
    attentionChannels,
    posts: posts.slice(0, 30),
    warnings,
  };
}

export async function collectRedditInsights(keyword, { subreddits = [], recent = 'year' } = {}) {
  const queries = buildQueries(keyword, subreddits);
  const warnings = [];

  const serperKey = process.env.SERPER_API_KEY;
  const braveKey = process.env.BRAVE_SEARCH_API_KEY;

  // Track A: High-precision Search API if configured
  if (serperKey) {
    try {
      const raw = await searchViaSerper(queries, { recent, apiKey: serperKey });
      return summarizeRedditPosts(raw, { sourceMode: 'serper', recent, warnings });
    } catch (err) {
      warnings.push(`Serper search failed (${err.message}); falling back to zero-key mode.`);
    }
  } else if (braveKey) {
    try {
      const raw = await searchViaBrave(queries, { recent, apiKey: braveKey });
      return summarizeRedditPosts(raw, { sourceMode: 'brave', recent, warnings });
    } catch (err) {
      warnings.push(`Brave search failed (${err.message}); falling back to zero-key mode.`);
    }
  }

  // Track B: Zero-key safe public read-only search (no Chrome, no personal login)
  try {
    const raw = await searchViaPullPush(queries, { recent, subreddits });
    if (raw.length > 0) {
      return summarizeRedditPosts(raw, { sourceMode: 'pullpush-public', recent, warnings });
    }
    warnings.push('PullPush public archive returned 0 results; trying Reddit public JSON fallback.');
  } catch (err) {
    warnings.push(`PullPush public archive unavailable (${err.message}); trying fallback.`);
  }

  try {
    const raw = await searchViaRedditPublicJson(queries, { recent });
    if (raw.length > 0) {
      return summarizeRedditPosts(raw, { sourceMode: 'reddit-public-json', recent, warnings });
    }
    warnings.push('Reddit public JSON returned 0 results; trying public search fallback.');
  } catch (err) {
    warnings.push(`Reddit public JSON unavailable (${err.message}); trying public search fallback.`);
  }

  try {
    const raw = await searchViaDuckDuckGoHtml(queries);
    if (raw.length > 0) {
      return summarizeRedditPosts(raw, { sourceMode: 'ddg-search', recent, warnings });
    }
    warnings.push(
      'Zero-key public search returned 0 Reddit threads (Reddit blocks unauthenticated direct JSON on some networks). Set SERPER_API_KEY (Google index) or BRAVE_SEARCH_API_KEY for reliable, zero-ban-risk Reddit pain-point collection.'
    );
  } catch (err) {
    warnings.push(
      `DuckDuckGo fallback unavailable (${err.message}). Set SERPER_API_KEY or BRAVE_SEARCH_API_KEY for reliable Reddit collection.`
    );
  }

  return summarizeRedditPosts([], { sourceMode: 'none', recent, warnings });
}
