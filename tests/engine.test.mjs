import test from 'node:test';
import assert from 'node:assert/strict';
import { devigPower, americanToDecimal, decimalToImplied, normCdf, normInv, coverProb, overProb, kelly, takerFeePerShare, combine } from '../electron/core/models/prob.js';
import { walkBook } from '../electron/core/engine/bot.js';
import { evaluateOutcome } from '../electron/core/engine/opportunities.js';
import { splitTitle } from '../electron/core/polymarket/gamma.js';
import { nameSimilarity } from '../electron/core/util.js';

const close = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('cuotas americanas a decimal', () => {
  close(americanToDecimal('-150'), 1.6667);
  close(americanToDecimal('+200'), 3);
});

test('de-vig suma 1 y respeta el orden', () => {
  const imp = [decimalToImplied(1.6), decimalToImplied(2.5)];
  const f = devigPower(imp);
  close(f[0] + f[1], 1);
  assert.ok(f[0] > f[1]);
  const three = devigPower([0.45, 0.28, 0.33]);
  close(three.reduce((a, b) => a + b, 0), 1);
});

test('normal: cdf e inversa', () => {
  close(normCdf(0), 0.5);
  close(normCdf(1.96), 0.975, 1e-3);
  close(normInv(0.975), 1.96, 1e-2);
  close(normCdf(normInv(0.3)), 0.3);
});

test('hándicap y totales', () => {
  // Margen esperado 0 -> cubrir +0.5 es >50%
  assert.ok(coverProb(0, 0.5, 12) > 0.5);
  close(coverProb(5, -5, 12), 0.5);
  close(overProb(220, 220, 18), 0.5);
});

test('comisión de Polymarket (ejemplo oficial: 100 acciones a 0.50 en deportes = $1.25)', () => {
  close(100 * takerFeePerShare(0.5, 0.05), 1.25);
});

test('Kelly: sin ventaja = 0, con ventaja > 0', () => {
  assert.equal(kelly(0.5, 0.55, 0.01), 0);
  assert.ok(kelly(0.68, 0.6, 0.012) > 0);
});

test('combinar fuentes ponderadas', () => {
  const c = combine([{ p: 0.6, w: 3 }, { p: 0.5, w: 1 }]);
  assert.ok(c.p > 0.55 && c.p < 0.6);
  close(c.disagreement, 0.1);
});

test('simulación de compra recorre el libro y respeta el límite', () => {
  const asks = [{ price: 0.5, size: 10 }, { price: 0.52, size: 10 }, { price: 0.6, size: 100 }];
  const w = walkBook(asks, { usd: 100, limit: 0.53, feeRate: 0.05, side: 'BUY' });
  close(w.shares, 20); // no llega al nivel de 0.60
  close(w.notional, 10.2);
  assert.ok(w.fee > 0);
});

test('simulación de venta', () => {
  const bids = [{ price: 0.7, size: 5 }, { price: 0.65, size: 50 }];
  const w = walkBook(bids, { shares: 20, limit: 0.6, feeRate: 0.05, side: 'SELL' });
  close(w.shares, 20);
  close(w.notional, 5 * 0.7 + 15 * 0.65);
});

test('evaluación de oportunidad: compra solo con ventaja neta suficiente', () => {
  const bot = { minEdge: 0.03, minConfidence: 'media', minPrice: 0.05, maxPrice: 0.95, maxSpread: 0.05, minLiquidityUsd: 100, minMinutesBeforeStart: 10 };
  const game = { id: 'g', title: 'A vs. B', league: 'nba', leagueName: 'NBA', emoji: '', startTime: Date.now() + 3600e3, sport: 'basketball' };
  const m = { id: 'm', conditionId: 'c', type: 'moneyline', question: 'A vs. B', feeRate: 0.05, feeExponent: 1, acceptingOrders: true, outcomes: [{ name: 'A', tokenId: '1' }, { name: 'B', tokenId: '2' }], fair: { p: [0.68, 0.32], confidence: 'alta', sources: [] } };
  const r = evaluateOutcome(game, m, 0, { bid: 0.59, ask: 0.6 }, 500, bot);
  assert.equal(r.action, 'comprar');
  close(r.edgeNet, 0.68 - 0.6 - 0.05 * 0.6 * 0.4);
  const r2 = evaluateOutcome(game, m, 1, { bid: 0.39, ask: 0.4 }, 500, bot);
  assert.notEqual(r2.action, 'comprar');
});

test('emparejar nombres y títulos', () => {
  assert.deepEqual(splitTitle('Chisinau 2: Kilian Feldbausch vs Tuncay Duran'), ['Kilian Feldbausch', 'Tuncay Duran']);
  assert.deepEqual(splitTitle('Thunder vs. Nets'), ['Thunder', 'Nets']);
  assert.ok(nameSimilarity('Coventry City FC', 'Coventry City') >= 0.99);
  assert.ok(nameSimilarity('Real Sociedad de Fútbol', 'Real Sociedad') >= 0.99);
});

import { Bot } from '../electron/core/engine/bot.js';
import { PRESETS, BOT_HELP } from '../electron/core/help.js';
import { DEFAULT_SETTINGS } from '../electron/core/store.js';

function fakeBot(over = {}) {
  const core = { settings: { bot: { ...DEFAULT_SETTINGS.bot, ...over } }, marketOf: () => ({ market: { minSize: 5 } }) };
  return new Bot(core);
}
const opp = { ask: 0.5, fee: 0.0125, kelly: 0.05, depthUsd: 1000 };

test('presupuesto pequeño: Kelly da menos del mínimo y se compra el mínimo de Polymarket', () => {
  const b = fakeBot({ mode: 'real', budgetReal: 20, maxPerTrade: 5, maxPerEvent: 5 });
  const usd = b.sizeOrder(opp, 20, 0);
  assert.ok(usd > 2.5 && usd <= 5, `monto ${usd}`);
  assert.ok(usd / (opp.ask + opp.fee) >= 5, 'alcanza 5 acciones');
});

test('sin la opción de mínimo, presupuesto pequeño no compra', () => {
  const b = fakeBot({ mode: 'real', budgetReal: 20, maxPerTrade: 5, maxPerEvent: 5, minOrderFallback: false });
  assert.equal(b.sizeOrder(opp, 20, 0), 0);
});

test('el mínimo nunca pasa los topes', () => {
  const b = fakeBot({ mode: 'real', budgetReal: 20, maxPerTrade: 2, maxPerEvent: 5 });
  assert.equal(b.sizeOrder(opp, 20, 0), 0); // 5 acciones a ~51¢ > $2
});

test('presupuestos separados por modo', () => {
  assert.equal(fakeBot({ mode: 'sim', budgetSim: 100, budgetReal: 20 }).budgetFor(), 100);
  assert.equal(fakeBot({ mode: 'real', budgetSim: 100, budgetReal: 20 }).budgetFor(), 20);
});

test('los perfiles solo usan ajustes conocidos y respetan el presupuesto', () => {
  for (const p of Object.values(PRESETS)) {
    const v = p.build(20);
    for (const k of Object.keys(v)) assert.ok(k in BOT_HELP, `clave ${k} sin explicación`);
    assert.ok(v.maxPerTrade <= 20 && v.dailyLossLimit < 20);
  }
});
