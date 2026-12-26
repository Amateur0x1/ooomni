const PAIN_BUCKETS = [
  {
    key: 'pricing',
    label: '订阅/收费过高或诱导付费',
    enLabel: 'Pricing / Paywall',
    pattern:
      /subscri|paywall|expensive|charge|charged|cancel|refund|money|price|pricing|paid|cost|billing|free trial|scam|rip.?off|收费|订阅|扣费|太贵|会员|骗钱|付费/i,
  },
  {
    key: 'bugs',
    label: '崩溃 / 卡顿 / Bug',
    enLabel: 'Bugs / Crashes',
    pattern:
      /crash|bug|freeze|frozen|glitch|broken|error|slow|lag|won't open|doesn't work|not working|loading|stuck|崩溃|闪退|卡顿|打不开|报错|用不了/i,
  },
  {
    key: 'sync',
    label: '数据丢失 / 同步失败 / 登录问题',
    enLabel: 'Sync / Data Loss / Auth',
    pattern:
      /sync|icloud|backup|lost|deleted|disappear|account|login|log in|sign in|export|restore|丢失|同步|登录|账号|备份|导出/i,
  },
  {
    key: 'ads',
    label: '广告过多 / 弹窗打扰',
    enLabel: 'Ads / Popups',
    pattern: /\bads?\b|advert|popup|pop-up|spam|annoying|广告|弹窗/i,
  },
  {
    key: 'features',
    label: '核心功能缺失 / 定制性不足',
    enLabel: 'Missing Features',
    pattern:
      /wish|missing|need|feature|should have|can't|cannot|unable|widget|reminder|notification|dark mode|custom|support|希望|缺少|没有|不支持|功能|提醒|小组件/i,
  },
  {
    key: 'ux',
    label: '界面复杂 / 交互难用',
    enLabel: 'UX / Usability',
    pattern:
      /confusing|cluttered|complicated|hard to use|ui|ux|interface|design|ugly|update ruined|layout|难用|复杂|界面|交互|丑/i,
  },
];

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function daysSince(isoDate, nowMs) {
  if (!isoDate) return null;
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return null;
  return Math.max(0, Math.floor((nowMs - ts) / (1000 * 60 * 60 * 24)));
}

export function analyzeResearch({ keyword, country, apps, reviewBundles, seo, reddit = null }) {
  const nowMs = Date.now();

  const enrichedApps = apps.map((app) => {
    const daysSinceUpdate = daysSince(app.updatedDate, nowMs);
    const isStale = daysSinceUpdate !== null && daysSinceUpdate > 180;
    const isVeryStale = daysSinceUpdate !== null && daysSinceUpdate > 365;
    let monetization = 'Free';
    if (app.price > 0) {
      monetization = 'Paid';
    } else if (app.hasInAppPurchaseSignal) {
      monetization = 'Freemium / Sub';
    }
    return {
      ...app,
      daysSinceUpdate,
      isStale,
      isVeryStale,
      monetization,
    };
  });

  const top10 = enrichedApps.slice(0, 10);
  const ratedTop10 = top10.filter((a) => a.rating > 0);
  const avgRatingTop10 = ratedTop10.length
    ? round1(ratedTop10.reduce((sum, a) => sum + a.rating, 0) / ratedTop10.length)
    : 0;
  const medianReviewsTop10 = Math.round(median(top10.map((a) => a.ratingCount)));
  const totalReviewsTop10 = top10.reduce((sum, a) => sum + a.ratingCount, 0);
  const staleAppsTop10 = top10.filter((a) => a.isStale).length;
  const lowRatedAppsTop10 = top10.filter((a) => a.rating > 0 && a.rating < 4.3).length;

  const monetizationCounts = enrichedApps.reduce((acc, app) => {
    acc[app.monetization] = (acc[app.monetization] || 0) + 1;
    return acc;
  }, {});

  const genreCounts = enrichedApps.reduce((acc, app) => {
    acc[app.primaryGenre] = (acc[app.primaryGenre] || 0) + 1;
    return acc;
  }, {});

  // Flatten and analyze reviews
  const allReviews = [];
  for (const bundle of reviewBundles) {
    for (const r of bundle.reviews) {
      allReviews.push({
        ...r,
        appId: bundle.appId,
        appName: bundle.appName,
        appRank: bundle.rank,
      });
    }
  }

  const lowReviews = allReviews.filter((r) => r.rating > 0 && r.rating <= 3);
  const lowReviewRatio = allReviews.length ? round1((lowReviews.length / allReviews.length) * 100) : 0;

  const painStats = PAIN_BUCKETS.map((bucket) => {
    const matches = lowReviews.filter((r) => bucket.pattern.test(`${r.title} ${r.content}`));
    return {
      key: bucket.key,
      label: bucket.label,
      enLabel: bucket.enLabel,
      count: matches.length,
      shareOfLow: lowReviews.length ? round1((matches.length / lowReviews.length) * 100) : 0,
      samples: matches.slice(0, 3).map((m) => ({
        appName: m.appName,
        rating: m.rating,
        title: m.title,
        content: m.content.length > 260 ? `${m.content.slice(0, 260)}...` : m.content,
        updated: m.updated,
      })),
    };
  }).sort((a, b) => b.count - a.count);

  // Transparent Opportunity Score (0 - 100)
  // 1. Demand Signal (0 - 35): SEO keyword breadth + App Store volume
  let demandScore = 0;
  demandScore += Math.min(18, Math.round((seo.totalUnique / 35) * 18));
  if (totalReviewsTop10 >= 50000) demandScore += 17;
  else if (totalReviewsTop10 >= 10000) demandScore += 14;
  else if (totalReviewsTop10 >= 2000) demandScore += 11;
  else if (totalReviewsTop10 >= 300) demandScore += 8;
  else if (totalReviewsTop10 > 0) demandScore += 4;

  // 2. Competition & Quality Gap (0 - 35): Lower barrier, stale incumbents, sub-4.4 ratings
  let gapScore = 0;
  if (medianReviewsTop10 < 500) gapScore += 14;
  else if (medianReviewsTop10 < 3000) gapScore += 11;
  else if (medianReviewsTop10 < 15000) gapScore += 7;
  else if (medianReviewsTop10 < 50000) gapScore += 4;
  else gapScore += 2;

  if (avgRatingTop10 > 0 && avgRatingTop10 < 4.0) gapScore += 12;
  else if (avgRatingTop10 > 0 && avgRatingTop10 < 4.4) gapScore += 9;
  else if (avgRatingTop10 > 0 && avgRatingTop10 < 4.6) gapScore += 5;
  else gapScore += 2;

  gapScore += Math.min(9, staleAppsTop10 * 3);

  // 3. Pain Point & Monetization Validation (0 - 30)
  let painScore = 0;
  if (lowReviewRatio >= 35) painScore += 14;
  else if (lowReviewRatio >= 20) painScore += 10;
  else if (lowReviewRatio >= 10) painScore += 6;
  else if (lowReviews.length > 0) painScore += 3;

  const pricingPain = painStats.find((p) => p.key === 'pricing');
  const featurePain = painStats.find((p) => p.key === 'features');
  const freemiumRatio = enrichedApps.length
    ? ((monetizationCounts['Freemium / Sub'] || 0) + (monetizationCounts.Paid || 0)) /
      enrichedApps.length
    : 0;

  if (freemiumRatio >= 0.4) painScore += 8;
  else if (freemiumRatio >= 0.2) painScore += 5;
  else painScore += 2;

  if ((pricingPain?.count || 0) + (featurePain?.count || 0) >= 5) painScore += 8;
  else if ((pricingPain?.count || 0) + (featurePain?.count || 0) >= 2) painScore += 5;
  else painScore += 2;

  const opportunityScore = Math.min(100, demandScore + gapScore + painScore);

  let verdict = {
    level: 'watch',
    badge: '🟡 需细分切入',
    summary: '市场存在一定需求，但头部已有较强壁垒，建议切入长尾细分场景或围绕高频差评做差异化。',
  };
  if (opportunityScore >= 72) {
    verdict = {
      level: 'go',
      badge: '🟢 强烈建议切入',
      summary: '需求信号明确且现有供给存在明显短板（低评分/断更/高频痛点），具备较好的蓝海切入窗口。',
    };
  } else if (opportunityScore < 48) {
    verdict = {
      level: 'caution',
      badge: '🔴 红海或需求偏弱',
      summary: '当前词下竞争壁垒高或搜索/评论热度不足，建议换更垂直的场景词再次调研。',
    };
  }

  // Actionable recommendations
  const recommendations = [];
  if (staleAppsTop10 >= 2) {
    recommendations.push(
      `Top 10 中有 ${staleAppsTop10} 款应用超过半年未更新，存在明显产品代差，可用现代 UI + 稳定体验承接存量搜索流量。`
    );
  }
  if (lowRatedAppsTop10 >= 2) {
    recommendations.push(
      `Top 10 中有 ${lowRatedAppsTop10} 款应用评分低于 4.3，建议重点拆解其 1–3 星差评作为 MVP 核心差异点。`
    );
  }
  const topPain = painStats[0];
  if (topPain && topPain.count > 0) {
    recommendations.push(
      `近期差评中最高频痛点为「${topPain.label}」（占比 ${topPain.shareOfLow}%），建议在 App 落地页和首屏体验中正面解决该痛点。`
    );
  }
  const nicheTerms = seo.groups.find((g) => g.intent === 'niche')?.suggestions || [];
  if (nicheTerms.length > 0) {
    recommendations.push(
      `SEO 细分受众词可优先切入：${nicheTerms.slice(0, 4).join(' / ')}。`
    );
  }
  if (reddit && reddit.totalUnique > 0) {
    const topSr = reddit.subredditAttention.slice(0, 3).map((s) => s.subreddit);
    if (topSr.length > 0) {
      recommendations.push(
        `用户真实讨论与注意力高频聚集在 ${topSr.join('、')}，建议围绕这些社区的典型吐槽验证 MVP 切入点。`
      );
    }
    const topRedditPain = reddit.painThemes.find((t) => t.count > 0);
    if (topRedditPain) {
      recommendations.push(
        `Reddit 近期讨论中最高频的痛点主题为「${topRedditPain.label}」（命中 ${topRedditPain.count}/${reddit.totalUnique} 帖），建议作为产品差异化核心卖点。`
      );
    }
  }
  if (recommendations.length === 0) {
    recommendations.push('建议结合更具体的受众词或场景词（如 "... for ADHD / students / seniors"）做二次细分调研。');
  }

  return {
    meta: {
      keyword,
      country: country.toUpperCase(),
      generatedAt: new Date(nowMs).toISOString(),
    },
    score: {
      total: opportunityScore,
      demand: demandScore,
      gap: gapScore,
      pain: painScore,
      verdict,
    },
    summary: {
      appCount: enrichedApps.length,
      avgRatingTop10,
      medianReviewsTop10,
      totalReviewsTop10,
      staleAppsTop10,
      lowRatedAppsTop10,
      totalReviewsFetched: allReviews.length,
      lowReviewsCount: lowReviews.length,
      lowReviewRatio,
      seoKeywordCount: seo.totalUnique,
      redditPostCount: reddit?.totalUnique || 0,
      monetizationCounts,
      genreCounts,
    },
    apps: enrichedApps,
    seo,
    reddit,
    painPoints: painStats,
    recentLowReviews: lowReviews.slice(0, 40),
    recommendations,
  };
}
