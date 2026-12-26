const DEFAULT_TIMEOUT_MS = 12000;

async function fetchJson(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'ooomni-research/0.1 (+local)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function searchAppStore(keyword, { country = 'us', limit = 15 } = {}) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 15));
  const params = new URLSearchParams({
    term: keyword,
    country: country.toLowerCase(),
    entity: 'software',
    limit: String(safeLimit),
  });
  const url = `https://itunes.apple.com/search?${params.toString()}`;
  const data = await fetchJson(url);
  const results = Array.isArray(data?.results) ? data.results : [];

  return results.map((item, idx) => ({
    rank: idx + 1,
    id: item.trackId,
    name: item.trackName || 'Unknown',
    developer: item.sellerName || item.artistName || 'Unknown',
    bundleId: item.bundleId || '',
    rating: Number(item.averageUserRating || 0),
    ratingCount: Number(item.userRatingCount || 0),
    price: Number(item.price || 0),
    formattedPrice: item.formattedPrice || (item.price ? `$${item.price}` : 'Free'),
    currency: item.currency || 'USD',
    primaryGenre: item.primaryGenreName || 'Unknown',
    genres: Array.isArray(item.genres) ? item.genres : [],
    releaseDate: item.releaseDate || null,
    updatedDate: item.currentVersionReleaseDate || item.releaseDate || null,
    version: item.version || '',
    description: item.description || '',
    iconUrl: item.artworkUrl100 || item.artworkUrl60 || '',
    storeUrl: item.trackViewUrl || '',
    hasInAppPurchaseSignal: /subscription|in-app|premium|pro plan|unlock|monthly|yearly|trial/i.test(
      item.description || ''
    ),
  }));
}

export async function fetchAppReviews(appId, { country = 'us', maxPages = 1 } = {}) {
  const reviews = [];
  const cc = country.toLowerCase();

  for (let page = 1; page <= maxPages; page++) {
    const url = `https://itunes.apple.com/${cc}/rss/customerreviews/page=${page}/id=${appId}/sortby=mostrecent/json`;
    try {
      const data = await fetchJson(url, 10000);
      const entries = data?.feed?.entry;
      if (!Array.isArray(entries) || entries.length === 0) break;

      for (const entry of entries) {
        // First entry can sometimes be app metadata rather than a review
        if (!entry['im:rating']) continue;
        reviews.push({
          id: entry.id?.label || '',
          rating: Number(entry['im:rating']?.label || 0),
          title: entry.title?.label || '',
          content: entry.content?.label || '',
          author: entry.author?.name?.label || 'Anonymous',
          version: entry['im:version']?.label || '',
          updated: entry.updated?.label || '',
        });
      }
    } catch {
      break;
    }
  }

  return reviews;
}

export async function collectReviewsForApps(apps, { country = 'us', topN = 5 } = {}) {
  const targets = apps.slice(0, Math.max(0, Number(topN) || 5));
  const results = await Promise.all(
    targets.map(async (app) => {
      const reviews = await fetchAppReviews(app.id, { country, maxPages: 1 });
      return {
        appId: app.id,
        appName: app.name,
        rank: app.rank,
        reviews,
      };
    })
  );
  return results;
}
