function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

export function renderHtmlReport(report) {
  const { meta, score, summary } = report;
  const scoreColor =
    score.verdict.level === 'go'
      ? '#22c55e'
      : score.verdict.level === 'watch'
        ? '#f59e0b'
        : '#ef4444';

  const circumference = 2 * Math.PI * 52;
  const dashOffset = circumference * (1 - score.total / 100);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>App Research · ${escapeHtml(meta.keyword)}</title>
  <style>
    :root {
      --bg: #0b1020;
      --panel: #121931;
      --panel-2: #182240;
      --border: rgba(148, 163, 184, 0.16);
      --text: #e2e8f0;
      --muted: #94a3b8;
      --accent: #60a5fa;
      --green: #22c55e;
      --amber: #f59e0b;
      --red: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
      background: radial-gradient(circle at top right, #172554 0%, var(--bg) 45%);
      color: var(--text);
      line-height: 1.55;
    }
    .container { max-width: 1240px; margin: 0 auto; padding: 28px 20px 64px; }
    .header {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start;
      gap: 20px; margin-bottom: 24px;
    }
    .title { font-size: 28px; font-weight: 700; margin: 0 0 6px; letter-spacing: -0.02em; }
    .subtitle { color: var(--muted); font-size: 13px; }
    .badge {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 6px 12px; border-radius: 999px; font-size: 13px; font-weight: 600;
      background: rgba(255,255,255,0.06); border: 1px solid var(--border);
    }
    .grid { display: grid; gap: 16px; }
    .grid-hero { grid-template-columns: 320px 1fr; margin-bottom: 16px; }
    .grid-kpi { grid-template-columns: repeat(5, 1fr); margin-bottom: 16px; }
    .grid-2 { grid-template-columns: 1.25fr 1fr; margin-bottom: 16px; }
    @media (max-width: 960px) {
      .grid-hero, .grid-2 { grid-template-columns: 1fr; }
      .grid-kpi { grid-template-columns: repeat(2, 1fr); }
    }
    .card {
      background: rgba(18, 25, 49, 0.88);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 18px 20px;
      backdrop-filter: blur(8px);
    }
    .card h2 {
      font-size: 15px; font-weight: 600; margin: 0 0 14px; color: #f8fafc;
      display: flex; align-items: center; justify-content: space-between;
    }
    .card h2 span.hint { font-size: 12px; font-weight: 400; color: var(--muted); }
    .score-wrap { display: flex; align-items: center; gap: 18px; }
    .score-ring { position: relative; width: 124px; height: 124px; flex-shrink: 0; }
    .score-ring svg { transform: rotate(-90deg); }
    .score-num {
      position: absolute; inset: 0; display: flex; flex-direction: column;
      align-items: center; justify-content: center;
    }
    .score-num strong { font-size: 32px; line-height: 1; color: ${scoreColor}; }
    .score-num small { font-size: 11px; color: var(--muted); margin-top: 4px; }
    .pillar { margin-bottom: 10px; }
    .pillar-head { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 4px; }
    .bar-track { height: 7px; border-radius: 99px; background: rgba(148,163,184,0.16); overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 99px; background: var(--accent); }
    .kpi-label { font-size: 12px; color: var(--muted); }
    .kpi-val { font-size: 24px; font-weight: 700; margin-top: 4px; }
    .kpi-sub { font-size: 11px; color: var(--muted); margin-top: 2px; }
    .rec-list { margin: 8px 0 0; padding-left: 18px; font-size: 13.5px; color: #cbd5e1; }
    .rec-list li { margin-bottom: 6px; }
    .chart-box { position: relative; width: 100%; }
    .tooltip {
      position: fixed; pointer-events: none; z-index: 50;
      background: #0f172a; border: 1px solid rgba(96,165,250,0.45);
      border-radius: 10px; padding: 10px 12px; font-size: 12px;
      box-shadow: 0 12px 28px rgba(0,0,0,0.45); display: none; max-width: 260px;
    }
    .legend { display: flex; gap: 14px; font-size: 12px; color: var(--muted); margin-top: 8px; flex-wrap: wrap; }
    .dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 5px; }
    .pain-row { margin-bottom: 12px; }
    .pain-meta { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 4px; }
    .controls { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    input.search, select.filter {
      background: var(--panel-2); border: 1px solid var(--border); color: var(--text);
      border-radius: 8px; padding: 7px 11px; font-size: 13px; outline: none;
    }
    input.search:focus, select.filter:focus { border-color: var(--accent); }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); }
    th { color: var(--muted); font-weight: 600; cursor: pointer; user-select: none; white-space: nowrap; }
    th:hover { color: #fff; }
    tr:hover td { background: rgba(255,255,255,0.025); }
    .app-cell { display: flex; align-items: center; gap: 10px; }
    .app-icon { width: 32px; height: 32px; border-radius: 8px; background: var(--panel-2); object-fit: cover; flex-shrink: 0; }
    a { color: #93c5fd; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .pill {
      display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600;
    }
    .pill-green { background: rgba(34,197,94,0.15); color: #86efac; }
    .pill-amber { background: rgba(245,158,11,0.16); color: #fcd34d; }
    .pill-red { background: rgba(239,68,68,0.16); color: #fca5a5; }
    .pill-blue { background: rgba(96,165,250,0.16); color: #93c5fd; }
    .kw-group { margin-bottom: 14px; }
    .kw-title { font-size: 12px; color: var(--muted); margin-bottom: 6px; font-weight: 600; }
    .chips { display: flex; flex-wrap: wrap; gap: 7px; }
    .chip {
      background: var(--panel-2); border: 1px solid var(--border); border-radius: 999px;
      padding: 4px 10px; font-size: 12px; color: #e2e8f0; cursor: pointer; transition: 0.15s;
    }
    .chip:hover { border-color: var(--accent); color: #fff; }
    .review-list { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
    @media (max-width: 820px) { .review-list { grid-template-columns: 1fr; } }
    .review-card {
      background: var(--panel-2); border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px;
    }
    .review-head { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); margin-bottom: 6px; }
    .review-title { font-weight: 600; font-size: 13px; margin-bottom: 4px; color: #f8fafc; }
    .review-body { font-size: 12.5px; color: #cbd5e1; white-space: pre-wrap; }
    .toast {
      position: fixed; bottom: 20px; right: 20px; background: #1e293b; color: #fff;
      border: 1px solid var(--accent); padding: 8px 14px; border-radius: 8px; font-size: 12px;
      opacity: 0; transform: translateY(8px); transition: 0.2s; pointer-events: none;
    }
    .toast.show { opacity: 1; transform: translateY(0); }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <h1 class="title">App 赛道调研看板：${escapeHtml(meta.keyword)}</h1>
        <div class="subtitle">区服：${escapeHtml(meta.country)} · 生成时间：${escapeHtml(meta.generatedAt.replace('T', ' ').slice(0, 19))} UTC · Generated by <code>omni research</code></div>
      </div>
      <div class="badge">${escapeHtml(score.verdict.badge)}</div>
    </div>

    <div class="grid grid-hero">
      <div class="card">
        <h2>综合机会评分 <span class="hint">0–100</span></h2>
        <div class="score-wrap">
          <div class="score-ring">
            <svg width="124" height="124" viewBox="0 0 124 124">
              <circle cx="62" cy="62" r="52" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="10" />
              <circle cx="62" cy="62" r="52" fill="none" stroke="${scoreColor}" stroke-width="10"
                stroke-linecap="round" stroke-dasharray="${circumference.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}" />
            </svg>
            <div class="score-num">
              <strong>${score.total}</strong>
              <small>OPPORTUNITY</small>
            </div>
          </div>
          <div style="flex:1">
            <div class="pillar">
              <div class="pillar-head"><span>需求信号</span><span>${score.demand} / 35</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${(score.demand / 35) * 100}%;background:#60a5fa"></div></div>
            </div>
            <div class="pillar">
              <div class="pillar-head"><span>竞争代差</span><span>${score.gap} / 35</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${(score.gap / 35) * 100}%;background:#22c55e"></div></div>
            </div>
            <div class="pillar" style="margin-bottom:0">
              <div class="pillar-head"><span>痛点/变现</span><span>${score.pain} / 30</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${(score.pain / 30) * 100}%;background:#f59e0b"></div></div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <h2>核心判断与切入建议</h2>
        <div style="font-size:14px;color:#f8fafc;margin-bottom:10px;">${escapeHtml(score.verdict.summary)}</div>
        <ul class="rec-list" id="recList"></ul>
      </div>
    </div>

    <div class="grid grid-kpi">
      <div class="card"><div class="kpi-label">Top 10 平均评分</div><div class="kpi-val">${summary.avgRatingTop10 || '-'} ★</div><div class="kpi-sub">低于 4.3★ 共 ${summary.lowRatedAppsTop10} 款</div></div>
      <div class="card"><div class="kpi-label">Top 10 评论中位数</div><div class="kpi-val" id="kpiMedian">-</div><div class="kpi-sub">衡量冷启动竞争门槛</div></div>
      <div class="card"><div class="kpi-label">半年未更新竞品</div><div class="kpi-val">${summary.staleAppsTop10} / ${Math.min(10, summary.appCount)}</div><div class="kpi-sub">断更越多越容易切入</div></div>
      <div class="card"><div class="kpi-label">近期 1–3 星差评占比</div><div class="kpi-val">${summary.lowReviewRatio}%</div><div class="kpi-sub">${summary.lowReviewsCount} / ${summary.totalReviewsFetched} 条评论</div></div>
      <div class="card"><div class="kpi-label">SEO 长尾联想词</div><div class="kpi-val">${summary.seoKeywordCount}</div><div class="kpi-sub">覆盖 6 类搜索意图</div></div>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <h2>机会四象限散点图 <span class="hint">X: 竞争门槛(评分数对数) · Y: 产品评分 · 悬停查看详情</span></h2>
        <div class="chart-box" id="scatterWrap"></div>
        <div class="legend">
          <span><i class="dot" style="background:#ef4444"></i>低评分 (&lt;4.3★) 软柿子</span>
          <span><i class="dot" style="background:#f59e0b"></i>超半年未更新</span>
          <span><i class="dot" style="background:#60a5fa"></i>正常活跃竞品</span>
        </div>
      </div>

      <div class="card">
        <h2>1–3 星差评痛点归因 <span class="hint">基于近期差评关键词聚类</span></h2>
        <div id="painBars"></div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <h2>App Store 竞品全景表 <span class="hint">点击表头可排序</span></h2>
      <div class="controls">
        <input id="appSearch" class="search" type="text" placeholder="搜索竞品名称或开发者..." />
        <select id="appFilter" class="filter">
          <option value="all">全部竞品</option>
          <option value="stale">仅看半年未更新</option>
          <option value="low">仅看评分 &lt; 4.3★</option>
          <option value="sub">仅看订阅/付费</option>
        </select>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th data-sort="rank">#</th>
              <th data-sort="name">App</th>
              <th data-sort="rating">评分</th>
              <th data-sort="ratingCount">评分数</th>
              <th data-sort="monetization">变现</th>
              <th data-sort="daysSinceUpdate">距上次更新</th>
              <th data-sort="primaryGenre">分类</th>
            </tr>
          </thead>
          <tbody id="appTableBody"></tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <h2>SEO 长尾词库 <span class="hint">点击任意关键词可复制</span></h2>
      <div id="seoGroups"></div>
    </div>

    <div class="card">
      <h2>近期 1–3 星真实差评浏览器 <span class="hint">用于提炼 MVP 核心卖点</span></h2>
      <div class="controls">
        <select id="reviewAppFilter" class="filter"><option value="all">全部竞品</option></select>
        <input id="reviewSearch" class="search" type="text" placeholder="筛选差评关键词（如 subscription / crash）..." />
      </div>
      <div class="review-list" id="reviewList"></div>
    </div>
  </div>

  <div class="tooltip" id="tooltip"></div>
  <div class="toast" id="toast">已复制到剪贴板</div>

  <script>
    const DATA = ${safeJsonForScript(report)};

    function fmtNum(n) {
      if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
      if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
      return String(n ?? 0);
    }

    function esc(s) {
      return String(s ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[c]));
    }

    function showToast(msg) {
      const t = document.getElementById('toast');
      t.textContent = msg;
      t.classList.add('show');
      clearTimeout(window.__toastTimer);
      window.__toastTimer = setTimeout(() => t.classList.remove('show'), 1400);
    }

    document.getElementById('kpiMedian').textContent = fmtNum(DATA.summary.medianReviewsTop10);
    document.getElementById('recList').innerHTML = DATA.recommendations.map(r => '<li>' + esc(r) + '</li>').join('');

    // 1. Render Scatter SVG
    (function renderScatter() {
      const apps = DATA.apps.filter(a => a.rating > 0);
      const wrap = document.getElementById('scatterWrap');
      if (!apps.length) {
        wrap.innerHTML = '<div style="color:#94a3b8;font-size:13px;padding:30px 0;">暂无足够评分数据绘制散点图</div>';
        return;
      }
      const W = 620, H = 310, pad = { l: 46, r: 22, t: 18, b: 38 };
      const plotW = W - pad.l - pad.r;
      const plotH = H - pad.t - pad.b;

      const logs = apps.map(a => Math.log10((a.ratingCount || 0) + 1));
      const maxLog = Math.max(4, Math.ceil(Math.max(...logs)));
      const minY = 2.5, maxY = 5.0;

      const xPos = (cnt) => pad.l + (Math.log10((cnt || 0) + 1) / maxLog) * plotW;
      const yPos = (r) => pad.t + (1 - (Math.max(minY, Math.min(maxY, r)) - minY) / (maxY - minY)) * plotH;

      let grid = '';
      for (let y = 3.0; y <= 5.0; y += 0.5) {
        const py = yPos(y);
        grid += '<line x1="' + pad.l + '" y1="' + py + '" x2="' + (W - pad.r) + '" y2="' + py + '" stroke="rgba(148,163,184,0.14)" stroke-dasharray="3,3" />';
        grid += '<text x="' + (pad.l - 8) + '" y="' + (py + 4) + '" text-anchor="end" fill="#94a3b8" font-size="11">' + y.toFixed(1) + '</text>';
      }
      for (let e = 0; e <= maxLog; e++) {
        const px = pad.l + (e / maxLog) * plotW;
        const label = e === 0 ? '0' : fmtNum(Math.pow(10, e));
        grid += '<line x1="' + px + '" y1="' + pad.t + '" x2="' + px + '" y2="' + (H - pad.b) + '" stroke="rgba(148,163,184,0.12)" />';
        grid += '<text x="' + px + '" y="' + (H - pad.b + 16) + '" text-anchor="middle" fill="#94a3b8" font-size="11">' + label + '</text>';
      }

      // Highlight opportunity zone (rating < 4.3)
      const y43 = yPos(4.3);
      const zone = '<rect x="' + pad.l + '" y="' + y43 + '" width="' + plotW + '" height="' + (H - pad.b - y43) + '" fill="rgba(239,68,68,0.06)" />'
        + '<text x="' + (pad.l + 8) + '" y="' + (H - pad.b - 8) + '" fill="rgba(252,165,165,0.65)" font-size="11">低分机会区 (&lt;4.3★)</text>';

      const circles = apps.map((a, i) => {
        const cx = xPos(a.ratingCount);
        const cy = yPos(a.rating);
        const color = a.rating < 4.3 ? '#ef4444' : a.isStale ? '#f59e0b' : '#60a5fa';
        const r = a.rank <= 5 ? 9 : 6.5;
        return '<circle class="pt" data-idx="' + i + '" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + r + '" fill="' + color + '" fill-opacity="0.82" stroke="#0f172a" stroke-width="1.5" style="cursor:pointer" />';
      }).join('');

      wrap.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block">'
        + zone + grid
        + '<text x="' + (pad.l + plotW / 2) + '" y="' + (H - 4) + '" text-anchor="middle" fill="#64748b" font-size="11">App Store 评分数（对数刻度）</text>'
        + circles + '</svg>';

      const tip = document.getElementById('tooltip');
      wrap.querySelectorAll('.pt').forEach((el) => {
        el.addEventListener('mouseenter', (e) => {
          const a = apps[Number(el.dataset.idx)];
          tip.innerHTML = '<strong>#' + a.rank + ' ' + esc(a.name) + '</strong><br/>'
            + '评分：' + a.rating.toFixed(2) + ' ★ (' + fmtNum(a.ratingCount) + ' 评论)<br/>'
            + '变现：' + esc(a.monetization) + ' (' + esc(a.formattedPrice) + ')<br/>'
            + '距上次更新：' + (a.daysSinceUpdate ?? '-') + ' 天';
          tip.style.display = 'block';
        });
        el.addEventListener('mousemove', (e) => {
          tip.style.left = Math.min(window.innerWidth - 270, e.clientX + 14) + 'px';
          tip.style.top = Math.min(window.innerHeight - 110, e.clientY + 14) + 'px';
        });
        el.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
      });
    })();

    // 2. Pain point bars
    (function renderPainBars() {
      const container = document.getElementById('painBars');
      const maxCount = Math.max(1, ...DATA.painPoints.map(p => p.count));
      container.innerHTML = DATA.painPoints.map(p => {
        const w = (p.count / maxCount) * 100;
        return '<div class="pain-row">'
          + '<div class="pain-meta"><span>' + esc(p.label) + '</span><span style="color:#94a3b8">' + p.count + ' 条 (' + p.shareOfLow + '%)</span></div>'
          + '<div class="bar-track" style="height:10px"><div class="bar-fill" style="width:' + w.toFixed(1) + '%;background:linear-gradient(90deg,#f59e0b,#ef4444)"></div></div>'
          + '</div>';
      }).join('');
    })();

    // 3. Competitor Table
    let sortKey = 'rank', sortAsc = true;
    function renderTable() {
      const q = document.getElementById('appSearch').value.trim().toLowerCase();
      const f = document.getElementById('appFilter').value;
      let list = DATA.apps.filter(a => {
        if (q && !(a.name.toLowerCase().includes(q) || a.developer.toLowerCase().includes(q))) return false;
        if (f === 'stale' && !a.isStale) return false;
        if (f === 'low' && !(a.rating > 0 && a.rating < 4.3)) return false;
        if (f === 'sub' && a.monetization === 'Free') return false;
        return true;
      });
      list.sort((a, b) => {
        const av = a[sortKey] ?? -1, bv = b[sortKey] ?? -1;
        if (typeof av === 'string') return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        return sortAsc ? av - bv : bv - av;
      });

      document.getElementById('appTableBody').innerHTML = list.map(a => {
        const freshPill = a.daysSinceUpdate == null
          ? '-'
          : a.isVeryStale
            ? '<span class="pill pill-red">' + a.daysSinceUpdate + '天未更</span>'
            : a.isStale
              ? '<span class="pill pill-amber">' + a.daysSinceUpdate + '天未更</span>'
              : '<span class="pill pill-green">' + a.daysSinceUpdate + '天</span>';
        const ratingPill = a.rating
          ? '<span class="pill ' + (a.rating < 4.3 ? 'pill-red' : 'pill-blue') + '">' + a.rating.toFixed(1) + ' ★</span>'
          : '-';
        return '<tr>'
          + '<td>#' + a.rank + '</td>'
          + '<td><div class="app-cell">'
          + (a.iconUrl ? '<img class="app-icon" src="' + esc(a.iconUrl) + '" loading="lazy" />' : '')
          + '<div><div><a href="' + esc(a.storeUrl) + '" target="_blank" rel="noreferrer">' + esc(a.name) + '</a></div>'
          + '<div style="font-size:11px;color:#94a3b8">' + esc(a.developer) + '</div></div></div></td>'
          + '<td>' + ratingPill + '</td>'
          + '<td>' + fmtNum(a.ratingCount) + '</td>'
          + '<td>' + esc(a.monetization) + '</td>'
          + '<td>' + freshPill + '</td>'
          + '<td>' + esc(a.primaryGenre) + '</td>'
          + '</tr>';
      }).join('');
    }
    document.querySelectorAll('th[data-sort]').forEach(th => {
      th.addEventListener('click', () => {
        const k = th.dataset.sort;
        if (sortKey === k) sortAsc = !sortAsc;
        else { sortKey = k; sortAsc = k === 'rank' || k === 'name'; }
        renderTable();
      });
    });
    document.getElementById('appSearch').addEventListener('input', renderTable);
    document.getElementById('appFilter').addEventListener('change', renderTable);
    renderTable();

    // 4. SEO Keywords
    document.getElementById('seoGroups').innerHTML = DATA.seo.groups.map(g => {
      const chips = g.suggestions.length
        ? g.suggestions.map(s => '<button class="chip" data-kw="' + esc(s) + '">' + esc(s) + '</button>').join('')
        : '<span style="color:#64748b;font-size:12px">暂无数据</span>';
      return '<div class="kw-group"><div class="kw-title">' + esc(g.label) + ' <code>' + esc(g.query) + '</code></div><div class="chips">' + chips + '</div></div>';
    }).join('');
    document.querySelectorAll('.chip').forEach(btn => {
      btn.addEventListener('click', () => {
        navigator.clipboard?.writeText(btn.dataset.kw);
        showToast('已复制：' + btn.dataset.kw);
      });
    });

    // 5. Reviews Explorer
    const reviewAppSel = document.getElementById('reviewAppFilter');
    const appNames = [...new Set(DATA.recentLowReviews.map(r => r.appName))];
    appNames.forEach(name => {
      const opt = document.createElement('option');
      opt.value = name; opt.textContent = name;
      reviewAppSel.appendChild(opt);
    });
    function renderReviews() {
      const appF = reviewAppSel.value;
      const q = document.getElementById('reviewSearch').value.trim().toLowerCase();
      const filtered = DATA.recentLowReviews.filter(r => {
        if (appF !== 'all' && r.appName !== appF) return false;
        if (q && !(r.title + ' ' + r.content).toLowerCase().includes(q)) return false;
        return true;
      });
      const el = document.getElementById('reviewList');
      if (!filtered.length) {
        el.innerHTML = '<div style="color:#94a3b8;font-size:13px">暂无匹配的 1–3 星差评</div>';
        return;
      }
      el.innerHTML = filtered.map(r => '<div class="review-card">'
        + '<div class="review-head"><span>' + esc(r.appName) + ' · ' + r.rating + '★</span><span>' + esc((r.updated || '').slice(0, 10)) + '</span></div>'
        + '<div class="review-title">' + esc(r.title) + '</div>'
        + '<div class="review-body">' + esc(r.content) + '</div>'
        + '</div>').join('');
    }
    reviewAppSel.addEventListener('change', renderReviews);
    document.getElementById('reviewSearch').addEventListener('input', renderReviews);
    renderReviews();
  </script>
</body>
</html>`;
}
