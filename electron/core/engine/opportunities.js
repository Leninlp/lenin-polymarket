// Detector de oportunidades: compara la probabilidad justa con el precio ejecutable real
// (mejor ask del libro en vivo) y descuenta comisión, spread y liquidez.
import { takerFeePerShare, kelly } from '../models/prob.js';
import { confidenceOk } from './pricing.js';

const MARKET_LABEL = { moneyline: 'Ganador', spreads: 'Hándicap', totals: 'Total' };

export function outcomeLabel(game, m, i) {
  const o = m.outcomes[i];
  if (m.type === 'moneyline' && game.sport === 'soccer') {
    const who = m.pick === 'draw' ? 'Empate' : m.groupItemTitle || (m.pick === 'home' ? game.home : game.away);
    return o.name === 'Yes' ? `${who}: Sí` : `${who}: No`;
  }
  if (m.type === 'spreads') {
    const line = Number(m.line);
    const l = i === 0 ? line : -line;
    return `${o.name} ${l > 0 ? '+' : ''}${l}`;
  }
  if (m.type === 'totals') return `${o.name === 'Over' ? 'Más de' : o.name === 'Under' ? 'Menos de' : o.name} ${m.line}`;
  return o.name;
}

export function evaluateOutcome(game, m, i, top, depthUsd, bot, now = Date.now()) {
  const fair = m.fair?.p?.[i];
  const ask = top?.ask, bid = top?.bid;
  const started = now >= game.startTime || game.live;
  const r = {
    id: `${m.id}:${i}`,
    gameId: game.id,
    gameTitle: game.title,
    league: game.league,
    leagueName: game.leagueName,
    emoji: game.emoji,
    startTime: game.startTime,
    marketId: m.id,
    conditionId: m.conditionId,
    tokenId: m.outcomes[i].tokenId,
    marketType: m.type,
    marketLabel: MARKET_LABEL[m.type] || m.type,
    question: m.question,
    outcome: m.outcomes[i].name,
    label: outcomeLabel(game, m, i),
    fair: fair ?? null,
    confidence: m.fair?.confidence ?? null,
    sources: m.fair?.sources ?? [],
    disagreement: m.fair?.disagreement ?? null,
    ask: ask ?? null,
    bid: bid ?? null,
    spread: ask != null && bid != null ? ask - bid : null,
    depthUsd: depthUsd ?? 0,
    feeRate: m.feeRate,
    fee: null,
    edge: null,
    edgeNet: null,
    roi: null,
    kelly: 0,
    action: 'sin-datos',
    reasons: [],
    started,
    acceptingOrders: m.acceptingOrders,
  };
  if (fair == null) { r.reasons.push('Sin fuente externa fiable para este mercado'); return r; }
  if (ask == null) { r.reasons.push('Sin órdenes de venta en el libro'); r.action = 'sin-datos'; return r; }
  const fee = takerFeePerShare(ask, m.feeRate, m.feeExponent);
  const cost = ask + fee;
  r.fee = fee;
  r.edge = fair - ask;
  r.edgeNet = fair - cost;
  r.roi = (fair - cost) / cost;
  r.kelly = kelly(fair, ask, fee);

  const reasons = [];
  if (started) reasons.push('El partido ya empezó: el modelo es pre-partido');
  if (!m.acceptingOrders) reasons.push('El mercado no acepta órdenes');
  if (r.edgeNet < bot.minEdge) reasons.push(`Ventaja neta ${(r.edgeNet * 100).toFixed(1)} pp < mínimo ${(bot.minEdge * 100).toFixed(1)} pp`);
  if (!confidenceOk(r.confidence, bot.minConfidence)) reasons.push(`Confianza ${r.confidence} menor que la exigida (${bot.minConfidence})`);
  if (ask < bot.minPrice || ask > bot.maxPrice) reasons.push(`Precio ${(ask * 100).toFixed(0)}¢ fuera del rango permitido`);
  if (r.spread != null && r.spread > bot.maxSpread) reasons.push(`Spread ${(r.spread * 100).toFixed(1)}¢ demasiado amplio`);
  if (r.depthUsd < bot.minLiquidityUsd) reasons.push(`Liquidez cerca del precio $${r.depthUsd.toFixed(0)} < $${bot.minLiquidityUsd}`);
  if (!started && game.startTime - now < bot.minMinutesBeforeStart * 60e3) reasons.push(`Faltan menos de ${bot.minMinutesBeforeStart} min para el inicio`);
  r.reasons = reasons;
  r.action = !reasons.length ? 'comprar' : r.edgeNet > 0 && !started ? 'vigilar' : 'evitar';
  // Puntuación para ordenar: ventaja neta ponderada por confianza.
  const cw = { alta: 1, media: 0.7, baja: 0.35 }[r.confidence] ?? 0.3;
  r.score = r.edgeNet * cw;
  return r;
}
