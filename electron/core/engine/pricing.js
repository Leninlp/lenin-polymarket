// Motor de probabilidad justa: empareja cada partido de Polymarket con fuentes externas
// (The Odds API, DraftKings vía ESPN, modelo por récord) y calcula la probabilidad de cada resultado.
import { nameSimilarity, clamp } from '../util.js';
import { combine, coverProb, overProb, marginFromWinProb, normInv, recordStrength, log5 } from '../models/prob.js';

// ---------- Emparejamiento ----------
function teamSim(polyName, t) {
  if (!t) return 0;
  const cands = typeof t === 'string' ? [t] : [t.name, t.short, t.nick, t.abbr];
  return Math.max(...cands.filter(Boolean).map(c => (String(c).toLowerCase() === String(polyName).toLowerCase() ? 1 : nameSimilarity(polyName, c))));
}

export function matchExternal(game, list, maxHours = 8) {
  let best = null, bestScore = 0;
  for (const x of list) {
    if (Math.abs((x.start || 0) - game.startTime) > maxHours * 3600e3) continue;
    const straight = (teamSim(game.home, x.home) + teamSim(game.away, x.away)) / 2;
    const swapped = (teamSim(game.home, x.away) + teamSim(game.away, x.home)) / 2;
    const s = Math.max(straight, swapped);
    if (s > bestScore) { bestScore = s; best = { ext: x, swapped: swapped > straight }; }
  }
  return bestScore >= 0.5 ? best : null;
}

// ---------- Fuentes a nivel de partido (perspectiva del equipo local) ----------
function gameSources(game, league, espnMatch, oddsMatch) {
  const books = [];
  if (oddsMatch) {
    for (const b of oddsMatch.ext.books) books.push({ ...b, name: b.name, weight: b.weight, swapped: oddsMatch.swapped });
  }
  // DraftKings vía ESPN solo si The Odds API no trae ya DraftKings (para no contarlo dos veces).
  if (espnMatch?.ext.book && !books.some(b => b.key === 'draftkings')) {
    books.push({ key: 'espn_dk', name: `${espnMatch.ext.book.provider} (ESPN)`, weight: 1, ts: espnMatch.ext.book.ts, ...espnMatch.ext.book, swapped: espnMatch.swapped });
  }
  // Normaliza a la perspectiva "home" de Polymarket (si la fuente tiene local/visitante invertido).
  const norm = books.map(b => {
    const o = { key: b.key, name: b.name, weight: b.weight, ts: b.ts };
    if (b.ml) o.ml = b.swapped ? { home: b.ml.away, away: b.ml.home, draw: b.ml.draw } : { ...b.ml };
    if (b.spread) o.spread = b.swapped ? { homeLine: -b.spread.homeLine, homeCover: 1 - b.spread.homeCover } : { ...b.spread };
    if (b.total) o.total = { ...b.total };
    return o;
  });
  // Modelo por récord (débil, peso bajo) solo en deportes sin empate.
  let record = null;
  if (espnMatch && league.sport !== 'soccer') {
    const e = espnMatch.ext;
    const [h, a] = espnMatch.swapped ? [e.away, e.home] : [e.home, e.away];
    const sh = recordStrength(h.record), sa = recordStrength(a.record);
    if (sh && sa) {
      const adv = espnMatch.ext.neutral ? 0 : (espnMatch.swapped ? -1 : 1) * (league.homeAdv || 0);
      record = { home: clamp(log5(sh.pct, sa.pct) + adv, 0.03, 0.97), detail: `${h.record} vs ${a.record}` };
    }
  }
  return { books: norm, record };
}

const CONF_ORDER = { baja: 0, media: 1, alta: 2 };
function confidenceFrom(sources, offLine = 0) {
  const ext = sources.filter(s => s.kind === 'book');
  const sharp = ext.filter(s => s.w >= 3);
  const c = combine(sources);
  let level = 'baja';
  if (sharp.length && (ext.length >= 2 ? (c?.disagreement ?? 0) <= 0.04 : true)) level = 'alta';
  else if (ext.length) level = 'media';
  if (offLine > 1 && level !== 'baja') level = level === 'alta' ? 'media' : 'baja';
  if (c?.disagreement > 0.08 && level === 'alta') level = 'media';
  return level;
}

// Calcula la probabilidad justa para cada resultado de cada mercado del partido.
export function priceGame(game, league, espnGames, oddsGames) {
  const espnMatch = matchExternal(game, espnGames);
  const oddsMatch = matchExternal(game, oddsGames);
  if (espnMatch) {
    const e = espnMatch.ext;
    game.espn = { id: e.id, state: e.state, detail: e.detail, home: espnMatch.swapped ? e.away : e.home, away: espnMatch.swapped ? e.home : e.away };
  }
  const { books, record } = gameSources(game, league, espnMatch, oddsMatch);
  game.sourceNames = [...books.map(b => b.name), ...(record ? ['Modelo récord'] : [])];
  const sdM = league.sdMargin, sdT = league.sdTotal;

  // Margen esperado (local) por fuente y total esperado.
  const marginBy = b => {
    const ests = [];
    if (b.spread && sdM) ests.push({ mu: sdM * normInv(b.spread.homeCover) - b.spread.homeLine, w: 2 });
    if (b.ml && sdM && b.ml.draw == null) ests.push({ mu: marginFromWinProb(b.ml.home, sdM), w: 1 });
    if (!ests.length) return null;
    return { mu: ests.reduce((a, x) => a + x.mu * x.w, 0) / ests.reduce((a, x) => a + x.w, 0), line: b.spread?.homeLine ?? null };
  };
  const totalBy = b => (b.total && sdT ? { mu: b.total.line + sdT * normInv(b.total.over), line: b.total.line } : null);

  for (const m of game.markets) {
    m.fair = null;
    let sources = []; // probabilidad del outcome[0]
    let offLine = 0;
    if (m.type === 'moneyline') {
      if (league.sport === 'soccer') {
        // Mercados neg-risk: "¿Ganará X?" / "¿Empate?" con resultados Yes/No.
        const title = (m.groupItemTitle || m.question || '').toLowerCase();
        const pick = /draw|empate/.test(title) ? 'draw' : teamSim(m.groupItemTitle || m.question, game.home) >= teamSim(m.groupItemTitle || m.question, game.away) ? 'home' : 'away';
        m.pick = pick;
        for (const b of books) if (b.ml?.[pick] != null && b.ml.draw != null) sources.push({ p: b.ml[pick], w: b.weight, name: b.name, kind: 'book' });
      } else {
        const firstIsHome = teamSim(m.outcomes[0].name, game.home) >= teamSim(m.outcomes[0].name, game.away);
        for (const b of books) if (b.ml) sources.push({ p: firstIsHome ? b.ml.home : b.ml.away, w: b.weight, name: b.name, kind: 'book' });
        // El modelo por récord es débil: solo se usa cuando no hay ninguna casa de apuestas (confianza baja).
        if (record && !sources.length) sources.push({ p: firstIsHome ? record.home : 1 - record.home, w: 1, name: `Modelo récord (${record.detail})`, kind: 'model' });
      }
    } else if (m.type === 'spreads' && sdM) {
      const firstIsHome = teamSim(m.outcomes[0].name, game.home) >= teamSim(m.outcomes[0].name, game.away);
      const line = Number(m.line);
      for (const b of books) {
        const est = marginBy(b);
        if (!est) continue;
        const bookTeamLine = est.line != null ? (firstIsHome ? est.line : -est.line) : null;
        // NFL: los márgenes se concentran en 3 y 7, la aproximación normal no sirve para mover la línea.
        // Solo se valora la misma línea que la casa (usando su probabilidad sin margen directamente).
        if (league.sport === 'football') {
          if (bookTeamLine == null || Math.abs(bookTeamLine - line) > 0.01 || !b.spread) continue;
          sources.push({ p: firstIsHome ? b.spread.homeCover : 1 - b.spread.homeCover, w: b.weight, name: b.name, kind: 'book' });
          continue;
        }
        const mu = firstIsHome ? est.mu : -est.mu;
        sources.push({ p: coverProb(mu, line, sdM), w: b.weight, name: b.name, kind: 'book' });
        if (bookTeamLine != null) offLine = Math.max(offLine, Math.abs(bookTeamLine - line) / (sdM * 0.25));
      }
    } else if (m.type === 'totals' && sdT) {
      const firstIsOver = /over|más/i.test(m.outcomes[0].name);
      for (const b of books) {
        const est = totalBy(b);
        if (!est) continue;
        if (league.sport === 'football' && Math.abs(est.line - Number(m.line)) > 0.01) continue; // NFL: solo la misma línea
        const p = overProb(est.mu, Number(m.line), sdT);
        sources.push({ p: firstIsOver ? p : 1 - p, w: b.weight, name: b.name, kind: 'book' });
        offLine = Math.max(offLine, Math.abs(Number(m.line) - est.line) / (sdT * 0.25));
      }
    }
    const c = combine(sources);
    if (!c) continue;
    const confidence = confidenceFrom(sources, offLine);
    m.fair = {
      p: [c.p, 1 - c.p],
      confidence,
      disagreement: c.disagreement,
      sources: sources.map(s => ({ name: s.name, p: s.p, w: s.w })),
      offLine: Math.round(offLine * 100) / 100,
    };
  }
  return game;
}

export const confidenceOk = (level, min) => CONF_ORDER[level] >= CONF_ORDER[min];
