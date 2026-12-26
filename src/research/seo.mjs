const DEFAULT_TIMEOUT_MS = 8000;

async function fetchGoogleSuggestions(query, hl = 'en') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const params = new URLSearchParams({
      client: 'firefox',
      hl,
      q: query,
    });
    const url = `https://suggestqueries.google.com/complete/search?${params.toString()}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.[1]) ? data[1].filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function getLangForCountry(country) {
  const map = {
    cn: 'zh-CN',
    tw: 'zh-TW',
    hk: 'zh-TW',
    jp: 'ja',
    kr: 'ko',
    de: 'de',
    fr: 'fr',
    es: 'es',
  };
  return map[country.toLowerCase()] || 'en';
}

export async function collectSeoKeywords(keyword, { country = 'us' } = {}) {
  const hl = getLangForCountry(country);
  const isZh = hl.startsWith('zh');

  const probes = isZh
    ? [
        { intent: 'core', label: '核心词联想', query: keyword },
        { intent: 'app', label: 'App 需求词', query: `${keyword} app` },
        { intent: 'best', label: '选型对比词', query: `${keyword} 推荐` },
        { intent: 'free', label: '免费/价格敏感词', query: `免费 ${keyword}` },
        { intent: 'niche', label: '细分场景词', query: `${keyword} 适合` },
        { intent: 'alternative', label: '竞品替代词', query: `${keyword} 替代` },
      ]
    : [
        { intent: 'core', label: 'Core Suggestions', query: keyword },
        { intent: 'app', label: 'App Intent', query: `${keyword} app` },
        { intent: 'best', label: 'Comparison / Best', query: `best ${keyword} app` },
        { intent: 'free', label: 'Free / Price-Sensitive', query: `free ${keyword} app` },
        { intent: 'niche', label: 'Audience / Niche ("for ...")', query: `${keyword} for ` },
        { intent: 'alternative', label: 'Alternatives', query: `${keyword} alternative` },
      ];

  const groups = await Promise.all(
    probes.map(async (probe) => {
      const suggestions = await fetchGoogleSuggestions(probe.query, hl);
      return {
        ...probe,
        suggestions,
      };
    })
  );

  const uniqueMap = new Map();
  for (const group of groups) {
    for (const term of group.suggestions) {
      const normalized = term.trim().toLowerCase();
      if (!normalized || uniqueMap.has(normalized)) continue;
      uniqueMap.set(normalized, {
        term: term.trim(),
        intent: group.intent,
        intentLabel: group.label,
      });
    }
  }

  return {
    language: hl,
    groups,
    uniqueKeywords: Array.from(uniqueMap.values()),
    totalUnique: uniqueMap.size,
  };
}
