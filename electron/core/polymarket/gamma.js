// Gamma API (pública): descubre partidos y mercados deportivos de Polymarket.
import { fetchJson, parseJsonArray } from '../util.js';

const GAMMA = 'https://gamma-api.polymarket.com';
const CLOB = 'https://clob.polymarket.com';
const TYPES = ['moneyline', 'spreads', 'totals'];

function parseTime(s) {
  if (!s) return null;
  const t = Date.parse(String(s).replace(' ', 'T').replace(/\+00$/, 'Z'));
  return Number.isFinite(t) ? t : null;
}

// "Thunder vs. Nets" / "Chisinau 2: A vs B" -> [A, B]
export function splitTitle(title) {
  const t = String(title || '').replace(/^[^:]*:\s*/, '');
  const parts = t.split(/\s+vs\.?\s+/i);
  return parts.length === 2 ? parts.map(s => s.trim()) : null;
}

export function normalizeMarket(m, league, evOverride) {
  const outcomes = parseJsonArray(m.outcomes);
  const prices = parseJsonArray(m.outcomePrices).map(Number);
  // Mercados v2 usan positionIds como identificador del activo; v1 usan clobTokenIds.
  const ids = m.version === 'v2' && Array.isArray(m.positionIds) && m.positionIds.length ? m.positionIds.map(String) : parseJsonArray(m.clobTokenIds).map(String);
  const ev = evOverride || m.events?.[0] || {};
  // Un partido puede repartirse en varios eventos ("More Markets"); se agrupan por gameId.
  const baseTitle = String(ev.title || m.question || '').replace(/\s+-\s+.*$/, '');
  const gameKey = ev.gameId ? `g${ev.gameId}` : String(ev.slug || m.conditionId).replace(/-more-markets.*$|-total-corners.*$/, '');
  return {
    id: String(m.id),
    conditionId: m.conditionId,
    question: m.question,
    slug: m.slug,
    type: m.sportsMarketType,
    line: m.line ?? null,
    groupItemTitle: m.groupItemTitle || '',
    outcomes: outcomes.map((name, i) => ({ name, tokenId: ids[i], price: prices[i] ?? null })),
    negRisk: !!m.negRisk,
    version: m.version || 'v1',
    feeRate: m.feesEnabled ? Number(m.feeSchedule?.rate ?? 0) : 0,
    feeExponent: Number(m.feeSchedule?.exponent ?? 1),
    tick: Number(m.orderPriceMinTickSize || 0.01),
    minSize: Number(m.orderMinSize || 5),
    acceptingOrders: !!m.acceptingOrders,
    closed: !!m.closed,
    secondsDelay: Number(m.secondsDelay || 0),
    clearBookOnStart: !!m.clearBookOnStart,
    liquidity: Number(m.liquidityNum ?? m.liquidity ?? 0),
    volume: Number(m.volumeNum ?? m.volume ?? 0),
    volume24h: Number(m.volume24hr ?? 0),
    bestBid: m.bestBid != null ? Number(m.bestBid) : null,
    bestAsk: m.bestAsk != null ? Number(m.bestAsk) : null,
    lastTrade: m.lastTradePrice != null ? Number(m.lastTradePrice) : null,
    gameStartTime: parseTime(m.gameStartTime) ?? parseTime(ev.startTime),
    description: m.description || ev.description || '',
    resolutionSource: m.resolutionSource || ev.resolutionSource || '',
    league: league.code,
    gameKey,
    event: { id: String(ev.id || ''), slug: String(ev.slug || '').replace(/-more-markets.*$|-total-corners.*$/, ''), title: baseTitle, startTime: parseTime(ev.startTime), live: !!ev.live, ended: !!ev.ended, image: ev.image || ev.icon || '' },
  };
}

// Descarga los mercados (ganador, hándicap, totales) de una liga dentro de la ventana de tiempo.
export async function fetchLeagueMarkets(league, { hoursAhead = 36, types = TYPES } = {}) {
  const now = Date.now();
  const out = [];
  const keep = n => n.gameStartTime && n.outcomes.length === 2 && n.outcomes[0].tokenId && types.includes(n.type)
    && n.gameStartTime >= now - 4 * 3600e3 && n.gameStartTime <= now + hoursAhead * 3600e3;
  if (league.fetch === 'series') {
    const qs = new URLSearchParams({ series_id: String(league.seriesId), closed: 'false', limit: '50', order: 'endDate', ascending: 'true', end_date_min: new Date(now - 4 * 3600e3).toISOString() });
    if (league.sport !== 'tennis') qs.set('end_date_max', new Date(now + (hoursAhead + 4) * 3600e3).toISOString());
    for (let page = 0; page < 8; page++) {
      qs.set('offset', String(page * 50));
      const batch = await fetchJson(`${GAMMA}/events?${qs}`, { timeout: 20000 });
      if (!Array.isArray(batch) || !batch.length) break;
      for (const ev of batch) for (const m of ev.markets || []) {
        if (m.closed) continue;
        const n = normalizeMarket(m, league, ev);
        if (keep(n)) out.push(n);
      }
      if (batch.length < 50) break;
    }
    return out;
  }
  const qs = new URLSearchParams({ tag_id: String(league.tagId), closed: 'false', limit: '100' });
  for (const t of types) qs.append('sports_market_types', t);
  for (let page = 0; page < 12; page++) {
    qs.set('offset', String(page * 100));
    const batch = await fetchJson(`${GAMMA}/markets?${qs}`, { timeout: 20000 });
    if (!Array.isArray(batch) || !batch.length) break;
    for (const m of batch) {
      const n = normalizeMarket(m, league);
      if (keep(n)) out.push(n);
    }
    if (batch.length < 100) break;
  }
  return out;
}

// Agrupa mercados en partidos (un evento de Polymarket = un partido).
export function groupIntoGames(markets, league) {
  const games = new Map();
  for (const m of markets) {
    const key = m.gameKey;
    let g = games.get(key);
    if (!g) {
      const names = splitTitle(m.event.title) || splitTitle(m.question) || [m.outcomes[0].name, m.outcomes[1].name];
      const [home, away] = league.ordering === 'away' ? [names[1], names[0]] : [names[0], names[1]];
      g = {
        id: key,
        slug: m.event.slug,
        title: m.event.title,
        league: league.code,
        leagueName: league.name,
        sport: league.sport,
        emoji: league.emoji,
        startTime: m.gameStartTime,
        image: m.event.image,
        home,
        away,
        markets: [],
        live: false,
        score: null,
      };
      games.set(key, g);
    }
    g.markets.push(m);
  }
  for (const g of games.values()) {
    const order = { moneyline: 0, spreads: 1, totals: 2 };
    g.markets.sort((a, b) => order[a.type] - order[b.type] || (a.line ?? 0) - (b.line ?? 0));
  }
  return [...games.values()];
}

export async function fetchMarketByCondition(conditionId) {
  const r = await fetchJson(`${GAMMA}/markets?condition_ids=${encodeURIComponent(conditionId)}&limit=1`);
  return Array.isArray(r) ? r[0] : null;
}

export async function fetchPriceHistory(tokenId, interval = '1d', fidelity = 10) {
  const r = await fetchJson(`${CLOB}/prices-history?market=${encodeURIComponent(tokenId)}&interval=${interval}&fidelity=${fidelity}`);
  return (r.history || []).map(p => ({ t: p.t * 1000, p: Number(p.p) }));
}

export async function fetchBooks(tokenIds) {
  if (!tokenIds.length) return [];
  return fetchJson(`${CLOB}/books`, { method: 'POST', body: tokenIds.map(token_id => ({ token_id })) });
}

export async function fetchGeoblock() {
  return fetchJson('https://polymarket.com/api/geoblock', { timeout: 8000 });
}
