import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { searchAppStore, collectReviewsForApps } from '../research/appstore.mjs';
import { collectSeoKeywords } from '../research/seo.mjs';
import { collectRedditInsights } from '../research/reddit.mjs';
import { analyzeResearch } from '../research/analyze.mjs';
import { renderMarkdownReport } from '../research/render-md.mjs';
import { renderHtmlReport } from '../research/render-html.mjs';
import { printPage } from '../help.mjs';
import { CMD, mediaRoot, needAccount } from '../workspace.mjs';

function parseArgs(args) {
  const opts = {
    keywordParts: [],
    account: null,
    subreddits: [],
    recent: 'year',
    noReddit: false,
    country: 'us',
    limit: 15,
    reviews: 5,
    out: null,
    open: false,
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--open') {
      opts.open = true;
    } else if (arg === '--no-reddit') {
      opts.noReddit = true;
    } else if (arg === '-a' || arg === '--account') {
      opts.account = args[++i] || '';
    } else if (arg === '--subreddits') {
      const raw = args[++i] || '';
      opts.subreddits = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg === '--recent') {
      const val = (args[++i] || 'year').toLowerCase();
      if (!['week', 'month', 'year', 'all'].includes(val)) {
        throw new Error(`Invalid --recent value "${val}". Expected: week | month | year | all`);
      }
      opts.recent = val;
    } else if (arg === '-c' || arg === '--country') {
      opts.country = args[++i] || 'us';
    } else if (arg === '-l' || arg === '--limit') {
      opts.limit = Number(args[++i]) || 15;
    } else if (arg === '-r' || arg === '--reviews') {
      opts.reviews = Number(args[++i]) || 5;
    } else if (arg === '-o' || arg === '--out') {
      opts.out = args[++i] || null;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      opts.keywordParts.push(arg);
    }
  }

  return {
    ...opts,
    keyword: opts.keywordParts.join(' ').trim(),
  };
}

function slugify(text) {
  const slug = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'research';
}

function openInBrowser(filePath) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
  const child = spawn(cmd, [filePath], { detached: true, stdio: 'ignore' });
  child.unref();
}

export async function runResearch(args) {
  let opts;
  try {
    opts = parseArgs(args);
  } catch (err) {
    console.error(`[${CMD}] ${err.message}\n  See: ${CMD} research --help`);
    process.exitCode = 1;
    return;
  }

  if (opts.help || !opts.keyword) {
    printPage('research');
    if (!opts.help) process.exitCode = 1;
    return;
  }

  const accountDir = opts.account === null ? null : path.join(mediaRoot(), needAccount(opts.account));

  const { keyword, country, limit, reviews, subreddits, recent, noReddit } = opts;
  console.log(
    `[${CMD}] Starting research for "${keyword}" (country=${country.toUpperCase()}, limit=${limit})...`
  );

  console.log(
    `  1/4 Fetching App Store competitors, SEO keywords${noReddit ? '' : ', & Reddit pain points/mindshare'}...`
  );
  const [apps, seo, reddit] = await Promise.all([
    searchAppStore(keyword, { country, limit }),
    collectSeoKeywords(keyword, { country }),
    noReddit ? Promise.resolve(null) : collectRedditInsights(keyword, { subreddits, recent }),
  ]);

  if (apps.length === 0) {
    console.log(`  [warn] No App Store apps found for "${keyword}" in country="${country}".`);
  } else {
    console.log(`      Found ${apps.length} App Store apps and ${seo.totalUnique} unique SEO suggestions.`);
  }
  if (reddit) {
    console.log(
      `      Found ${reddit.totalUnique} Reddit threads (source=${reddit.sourceMode}, window=${reddit.recentWindow}).`
    );
    for (const w of reddit.warnings || []) {
      console.log(`      [reddit warn] ${w}`);
    }
  }

  console.log(`  2/4 Fetching recent customer reviews for top ${Math.min(reviews, apps.length)} apps...`);
  const reviewBundles = await collectReviewsForApps(apps, { country, topN: reviews });
  const totalFetched = reviewBundles.reduce((sum, b) => sum + b.reviews.length, 0);
  console.log(`      Fetched ${totalFetched} recent reviews.`);

  console.log(`  3/4 Analyzing opportunity score, pain points & user mindshare...`);
  const report = analyzeResearch({
    keyword,
    country,
    apps,
    reviewBundles,
    seo,
    reddit,
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  let outDir;
  if (opts.out) {
    outDir = path.resolve(opts.out);
  } else if (accountDir) {
    outDir = path.join(accountDir, 'research', 'raw', `${slugify(keyword)}-${country}-${dateStamp}`);
  } else {
    outDir = path.resolve(process.cwd(), 'research-reports', `${slugify(keyword)}-${dateStamp}`);
  }

  fs.mkdirSync(outDir, { recursive: true });

  const jsonPath = path.join(outDir, 'data.json');
  const mdPath = path.join(outDir, 'report.md');
  const htmlPath = path.join(outDir, 'report.html');

  const markdownContent = renderMarkdownReport(report);

  console.log(`  4/4 Rendering Markdown report & interactive HTML dashboard...`);
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');
  fs.writeFileSync(mdPath, markdownContent, 'utf8');
  fs.writeFileSync(htmlPath, renderHtmlReport(report), 'utf8');

  const topPain = report.painPoints[0];
  console.log('\n=== Research Summary ===');
  console.log(`Keyword:           ${keyword} (${report.meta.country})`);
  console.log(`Opportunity Score: ${report.score.total} / 100  ${report.score.verdict.badge}`);
  console.log(
    `Breakdown:         Demand ${report.score.demand}/35 | Gap ${report.score.gap}/35 | Pain ${report.score.pain}/30`
  );
  console.log(
    `Top 10 Snapshot:   Avg ${report.summary.avgRatingTop10}★ | Median Reviews ${report.summary.medianReviewsTop10} | Stale(>180d) ${report.summary.staleAppsTop10}`
  );
  if (topPain && topPain.count > 0) {
    console.log(`Top App Pain:      ${topPain.label} (${topPain.count} mentions, ${topPain.shareOfLow}% of 1-3★)`);
  }
  if (reddit && reddit.totalUnique > 0) {
    const topSr = reddit.subredditAttention.slice(0, 3).map((s) => `${s.subreddit}(${s.postCount})`).join(', ');
    console.log(`Reddit Attention:  ${reddit.totalUnique} threads | Top: ${topSr || '-'}`);
  }
  console.log('\nGenerated Files:');
  console.log(`  HTML Dashboard:  ${htmlPath}`);
  console.log(`  Markdown Report: ${mdPath}`);
  console.log(`  Raw Data JSON:   ${jsonPath}`);

  if (opts.open) {
    openInBrowser(htmlPath);
  }
}
