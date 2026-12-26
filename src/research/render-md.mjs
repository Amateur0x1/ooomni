function formatNumber(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n ?? 0);
}

function escapeCell(text) {
  return String(text ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .trim();
}

export function renderMarkdownReport(report) {
  const { meta, score, summary, apps, seo, reddit, painPoints, recommendations } = report;
  const dateStr = meta.generatedAt.slice(0, 10);

  const lines = [
    `# 【市场调研报告】${meta.keyword}`,
    '',
    `> 调研日期：${dateStr} | 目标区服：\`${meta.country}\` | 综合机会评分：**${score.total} / 100** | 建议结论：**${score.verdict.badge}**`,
    '',
    '---',
    '',
    '## 1. 一句话结论与评分拆解 (Executive Summary)',
    '',
    `- **综合判断**：${score.verdict.summary}`,
    `- **需求信号得分**：\`${score.demand} / 35\`（SEO 长尾词 ${summary.seoKeywordCount} 个，Top 10 总评分数 ${formatNumber(summary.totalReviewsTop10)}）`,
    `- **竞争与产品代差得分**：\`${score.gap} / 35\`（Top 10 均分 ${summary.avgRatingTop10}★，评论中位数 ${formatNumber(summary.medianReviewsTop10)}，超过半年未更新 ${summary.staleAppsTop10} 款）`,
    `- **痛点与变现验证得分**：\`${score.pain} / 30\`（近期 1–3 星差评占比 ${summary.lowReviewRatio}%，共抓取 ${summary.totalReviewsFetched} 条近期评论）`,
    '',
    '### 核心切入建议',
    ...recommendations.map((rec, i) => `${i + 1}. ${rec}`),
    '',
    '---',
    '',
    '## 2. 需求侧：SEO 长尾词与搜索意图',
    '',
    `共挖掘 **${seo.totalUnique}** 个去重长尾搜索词（语言：\`${seo.language}\`）：`,
    '',
  ];

  for (const group of seo.groups) {
    lines.push(`### ${group.label} (\`${group.query}\`)`);
    if (group.suggestions.length === 0) {
      lines.push('- （暂无联想词）');
    } else {
      lines.push(group.suggestions.map((s) => `- ${s}`).join('\n'));
    }
    lines.push('');
  }

  lines.push(
    '---',
    '',
    '## 3. 供给侧：App Store 竞品全景表',
    '',
    '| 排名 | App 名称 | 评分 | 评分数 | 变现模式 | 价格 | 距上次更新 | 分类 |',
    '| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |'
  );

  for (const app of apps) {
    const freshness =
      app.daysSinceUpdate === null
        ? '-'
        : app.isVeryStale
          ? `🔴 ${app.daysSinceUpdate}天`
          : app.isStale
            ? `🟡 ${app.daysSinceUpdate}天`
            : `${app.daysSinceUpdate}天`;
    const nameLink = app.storeUrl
      ? `[${escapeCell(app.name)}](${app.storeUrl})`
      : escapeCell(app.name);
    lines.push(
      `| #${app.rank} | ${nameLink} | ${app.rating ? app.rating.toFixed(1) : '-'} | ${formatNumber(app.ratingCount)} | ${app.monetization} | ${escapeCell(app.formattedPrice)} | ${freshness} | ${escapeCell(app.primaryGenre)} |`
    );
  }

  lines.push(
    '',
    '---',
    '',
    `## 4. 用户差评痛点挖掘（1–3 星共 ${summary.lowReviewsCount} / ${summary.totalReviewsFetched} 条）`,
    '',
    '| 痛点分类 | 提及次数 | 占差评比例 |',
    '| :--- | :---: | :---: |'
  );

  for (const p of painPoints) {
    lines.push(`| ${p.label} (${p.enLabel}) | ${p.count} | ${p.shareOfLow}% |`);
  }

  lines.push('');

  const topPainsWithSamples = painPoints.filter((p) => p.samples.length > 0).slice(0, 4);
  if (topPainsWithSamples.length > 0) {
    lines.push('### 典型差评原话摘录', '');
    for (const p of topPainsWithSamples) {
      lines.push(`#### ${p.label}（${p.count} 条）`);
      for (const s of p.samples) {
        const cleanBody = escapeCell(s.content);
        lines.push(`- **[${escapeCell(s.appName)} · ${s.rating}★]** ${escapeCell(s.title)} — "${cleanBody}"`);
      }
      lines.push('');
    }
  }

  if (reddit) {
    lines.push(
      '---',
      '',
      `## 5. Reddit 真实痛点与用户心智/注意力（共 ${reddit.totalUnique} 帖 · 时间窗：\`${reddit.recentWindow}\` · 来源：\`${reddit.sourceMode}\`）`,
      ''
    );

    if (reddit.warnings && reddit.warnings.length > 0) {
      for (const w of reddit.warnings) {
        lines.push(`> ⚠️ ${w}`);
      }
      lines.push('');
    }

    if (reddit.subredditAttention && reddit.subredditAttention.length > 0) {
      lines.push(
        '### 5.1 用户注意力聚集地（Top Subreddits）',
        '',
        '| Subreddit | 相关帖数 | 占比 | 累计赞数 | 累计评论数 |',
        '| :--- | :---: | :---: | :---: | :---: |'
      );
      for (const s of reddit.subredditAttention) {
        lines.push(`| ${s.subreddit} | ${s.postCount} | ${s.share}% | ${s.totalScore || '-'} | ${s.totalComments || '-'} |`);
      }
      lines.push('');
    }

    if (reddit.attentionChannels && reddit.attentionChannels.length > 0) {
      lines.push(
        '### 5.2 用户心智与注意力外溢渠道（讨论中高频提及的平台 / 土办法）',
        '',
        ...reddit.attentionChannels.map((c) => `- **${c.label}**：提及 ${c.count} 帖（${c.share}%）`),
        ''
      );
    }

    const activeThemes = (reddit.painThemes || []).filter((t) => t.count > 0);
    if (activeThemes.length > 0) {
      lines.push(
        '### 5.3 Reddit 高频痛点主题与原帖索引',
        ''
      );
      for (const t of activeThemes) {
        lines.push(`#### ${t.label}（${t.count} 帖 · ${t.share}%）`);
        for (const s of t.samples) {
          const dateTag = s.createdAt ? ` · ${s.createdAt.slice(0, 10)}` : '';
          const engTag =
            s.score !== null || s.numComments !== null
              ? ` · 👍${s.score ?? 0} / 💬${s.numComments ?? 0}`
              : '';
          lines.push(`- [${s.subreddit}: ${escapeCell(s.title)}](${s.url})${dateTag}${engTag}`);
        }
        lines.push('');
      }
    } else if (reddit.posts && reddit.posts.length > 0) {
      lines.push('### 5.3 Reddit 原帖索引', '');
      for (const p of reddit.posts.slice(0, 12)) {
        const dateTag = p.createdAt ? ` · ${p.createdAt.slice(0, 10)}` : '';
        lines.push(`- [${p.subreddit}: ${escapeCell(p.title)}](${p.url})${dateTag}`);
      }
      lines.push('');
    }
  }

  lines.push(
    '---',
    '',
    `## ${reddit ? '6' : '5'}. 下一步最小验证清单`,
    '',
    '- [ ] 打开同目录下的 `report.html`，在机会四象限散点图中筛选出“低评分 / 断更”竞品并逐个体验其核心流程',
    '- [ ] 从第 2 节细分受众词中挑出 1–2 个具体人群，写一份 MVP 核心功能清单（只做 3 个最痛功能）',
    '- [ ] 在小红书 / Reddit / X 测试需求帖或落地页，验证真实点击与付费意愿',
    ''
  );

  return lines.join('\n');
}
