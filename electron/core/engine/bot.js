// Bot de trading: abre posiciones cuando hay ventaja neta suficiente y las cierra por
// take-profit, stop-loss, valor justo alcanzado o antes del inicio. Funciona en simulación o real.
import { takerFeePerShare } from '../models/prob.js';
import { uid, round } from '../util.js';

const today = () => new Date().toISOString().slice(0, 10);

// Simula una ejecución recorriendo el libro (precio y tamaño reales en ese momento).
export function walkBook(levels, { usd, shares, limit, feeRate, feeExp = 1, side }) {
  let got = 0, spent = 0, fee = 0;
  for (const l of levels) {
    if (side === 'BUY' ? l.price > limit + 1e-9 : l.price < limit - 1e-9) break;
    const feePS = takerFeePerShare(l.price, feeRate, feeExp);
    let take;
    if (side === 'BUY') {
      const budget = usd - spent - fee;
      if (budget <= 0.0001) break;
      take = Math.min(l.size, budget / (l.price + feePS));
    } else {
      const left = shares - got;
      if (left <= 0.0001) break;
      take = Math.min(l.size, left);
    }
    got += take;
    spent += take * l.price;
    fee += take * feePS;
  }
  return { shares: got, notional: spent, fee, avgPrice: got > 0 ? spent / got : null };
}

export class Bot {
  constructor(core) {
    this.core = core;
    this.timer = null;
    this.busy = false;
    this.lastTick = 0;
    this.lastReconcile = 0;
    this.lastResolveCheck = 0;
    this.pausedReason = null;
    this.pending = new Set(); // tokens con orden en curso
  }

  get s() { return this.core.settings.bot; }
  get mode() { return this.s.mode; }
  // Presupuesto según el modo: la simulación y el dinero real tienen montos separados.
  budgetFor(mode = this.mode) { return mode === 'sim' ? this.s.budgetSim : this.s.budgetReal; }
  ledgerName(mode = this.mode) { return `bot-${mode}.json`; }

  ledger(mode = this.mode) {
    const def = mode === 'sim' ? { cash: this.s.budgetSim, startBudget: this.s.budgetSim, positions: [], closed: [] } : { positions: [], closed: [] };
    return this.core.store.load(this.ledgerName(mode), def);
  }
  saveLedger(l, mode = this.mode) { this.core.store.save(this.ledgerName(mode), l); this.core.push('portfolio', this.core.portfolioSummary()); }

  resetSim() {
    this.core.store.save(this.ledgerName('sim'), { cash: this.s.budgetSim, startBudget: this.s.budgetSim, positions: [], closed: [] });
    this.activity('info', `Simulación reiniciada con $${this.s.budgetSim}`);
    this.core.push('portfolio', this.core.portfolioSummary());
  }

  activity(level, text, extra = {}) {
    const a = { ts: Date.now(), level, text, mode: this.mode, ...extra };
    this.core.store.append('bot-activity.jsonl', a);
    this.core.push('activity', a);
    this.core.log.info('[BOT]', text);
  }

  start() {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick().catch(e => this.core.log.error('bot tick', e)), 2000);
  }
  stop() { clearInterval(this.timer); this.timer = null; }

  status() {
    const l = this.ledger();
    const open = l.positions.length;
    const closed = l.closed;
    const realized = closed.reduce((a, p) => a + (p.pnl || 0), 0);
    const todayPnl = closed.filter(p => new Date(p.closedAt).toISOString().slice(0, 10) === today()).reduce((a, p) => a + (p.pnl || 0), 0);
    const invested = closed.reduce((a, p) => a + p.cost, 0);
    const wins = closed.filter(p => p.pnl > 0).length;
    return {
      enabled: this.s.enabled,
      mode: this.mode,
      running: !!this.timer,
      pausedReason: this.pausedReason,
      lastTick: this.lastTick,
      open,
      closedCount: closed.length,
      realized: round(realized, 2),
      todayPnl: round(todayPnl, 2),
      roi: invested > 0 ? realized / invested : 0,
      winRate: closed.length ? wins / closed.length : null,
    };
  }

  // ---------------- Ciclo principal ----------------
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = Date.now();
      await this.manageExits(now);
      if (now - this.lastResolveCheck > 5 * 60e3) { this.lastResolveCheck = now; await this.checkResolutions(); }
      if (this.mode === 'real' && now - this.lastReconcile > 60e3) { this.lastReconcile = now; await this.reconcile(); }
      if (this.s.enabled && now - this.lastTick >= this.s.scanIntervalSec * 1000) {
        this.lastTick = now;
        await this.scanEntries(now);
        this.core.push('bot', this.status());
      }
    } finally { this.busy = false; }
  }

  canOperate() {
    if (this.mode === 'real') {
      if (!this.core.trader.canTrade) return 'No hay una cuenta con clave privada conectada';
      if (this.core.geo?.blocked) return `Polymarket bloquea operaciones desde tu ubicación (${this.core.geo.country})`;
    }
    if (this.core.feed.status !== 'en vivo') return 'El libro de órdenes en vivo no está conectado';
    if (Date.now() - this.core.feed.lastMsg > 90e3) return 'Datos del libro desactualizados (más de 90 s sin mensajes)';
    return null;
  }

  async scanEntries(now) {
    const why = this.canOperate();
    const l = this.ledger();
    const st = this.status();
    if (st.todayPnl <= -Math.abs(this.s.dailyLossLimit)) {
      this.setPaused(`Límite de pérdida diaria alcanzado ($${st.todayPnl.toFixed(2)}). Nuevas compras pausadas hasta mañana.`);
      return;
    }
    if (why) { this.setPaused(why); return; }
    this.setPaused(null);
    if (l.positions.length >= this.s.maxOpenPositions) return;

    const exposure = l.positions.reduce((a, p) => a + p.cost, 0);
    let budgetLeft = this.budgetFor() - exposure;
    if (this.mode === 'sim') budgetLeft = Math.min(budgetLeft, l.cash);
    else {
      const bal = this.core.balance ?? 0;
      budgetLeft = Math.min(budgetLeft, bal);
    }
    if (budgetLeft < 1) return;

    const held = new Set(l.positions.map(p => p.conditionId));
    const opps = this.core.opportunities().filter(o => o.action === 'comprar' && !held.has(o.conditionId) && !this.pending.has(o.tokenId));
    for (const o of opps) {
      if (l.positions.length >= this.s.maxOpenPositions || budgetLeft < 1) break;
      const eventExp = l.positions.filter(p => p.gameId === o.gameId).reduce((a, p) => a + p.cost, 0);
      const usd = this.sizeOrder(o, budgetLeft, eventExp);
      if (!usd) continue;
      const res = await this.buy(o, usd, 'bot');
      if (res?.ok) {
        budgetLeft -= res.cost;
        held.add(o.conditionId);
        l.positions.push(res.position);
      }
    }
  }

  // Tamaño de la orden: Kelly fraccional con topes. Si Kelly da menos que el mínimo de Polymarket
  // (5 acciones) y la opción está activa, compra el mínimo, siempre que quepa en todos los topes.
  sizeOrder(o, budgetLeft, eventExp) {
    const info = this.core.marketOf(o.tokenId);
    const minShares = info?.market.minSize || 5;
    const minUsd = Math.max(1, Math.ceil(minShares * (o.ask + (o.fee ?? 0)) * 1.03 * 100) / 100);
    const cap = Math.min(this.s.maxPerTrade, budgetLeft, this.s.maxPerEvent - eventExp, o.depthUsd * 0.5);
    let usd = Math.min(cap, this.budgetFor() * o.kelly * this.s.kellyFraction);
    usd = Math.floor(usd * 100) / 100;
    if (usd >= minUsd) return usd;
    if (this.s.minOrderFallback && cap >= minUsd) return minUsd;
    return 0;
  }

  setPaused(reason) {
    if (reason === this.pausedReason) return;
    this.pausedReason = reason;
    if (reason) this.activity('warn', 'Compras en pausa: ' + reason);
    this.core.push('bot', this.status());
  }

  // ---------------- Ejecución ----------------
  async buy(o, usd, source = 'bot') {
    const info = this.core.marketOf(o.tokenId);
    if (!info) return { ok: false, error: 'Mercado no encontrado' };
    const { market } = info;
    const book = this.core.feed.book(o.tokenId);
    const top = book?.top();
    if (!top?.ask) return { ok: false, error: 'Sin precio de venta disponible' };
    const limit = Math.min(0.99, round(top.ask + this.s.slippage, 3));
    this.pending.add(o.tokenId);
    try {
      let fill;
      if (this.mode === 'sim') {
        const l = this.ledger('sim');
        if (l.cash < usd) return { ok: false, error: 'Saldo simulado insuficiente' };
        const w = walkBook(book.levels('asks', 50), { usd, limit, feeRate: market.feeRate, feeExp: market.feeExponent, side: 'BUY' });
        if (w.shares < 0.01) return { ok: false, error: 'No hay liquidez al precio límite' };
        fill = { shares: w.shares, price: w.avgPrice, cost: w.notional + w.fee, fee: w.fee, orderId: 'SIM-' + uid() };
      } else {
        const r = await this.core.trader.buy({ assetId: o.tokenId, usd, maxPrice: limit });
        if (!r.ok) { this.activity('error', `Compra rechazada (${o.label}): ${r.error}`); return r; }
        if (!(r.shares > 0)) { this.activity('warn', `Orden sin ejecutar (${o.label}): estado ${r.status}`); return { ok: false, error: 'Orden no ejecutada' }; }
        const fee = r.shares * takerFeePerShare(r.price, market.feeRate, market.feeExponent);
        fill = { shares: r.shares, price: r.price, cost: r.usd + fee, fee, orderId: r.orderId };
      }
      const position = {
        id: uid(), source, mode: this.mode, gameId: o.gameId, gameTitle: o.gameTitle, league: o.league, startTime: o.startTime,
        marketId: o.marketId, conditionId: o.conditionId, tokenId: o.tokenId, marketType: o.marketType, label: o.label, question: o.question,
        shares: fill.shares, entryPrice: fill.price, cost: fill.cost, fees: fill.fee, fairAtEntry: o.fair, edgeAtEntry: o.edgeNet,
        confidence: o.confidence, openedAt: Date.now(), orderId: fill.orderId,
      };
      const l = this.ledger();
      if (this.mode === 'sim') l.cash = round(l.cash - fill.cost, 6);
      l.positions.push(position);
      this.saveLedger(l);
      this.activity('buy', `COMPRA ${o.label} · ${o.gameTitle}: ${fill.shares.toFixed(2)} acc a ${(fill.price * 100).toFixed(1)}¢ ($${fill.cost.toFixed(2)}). Modelo ${(o.fair * 100).toFixed(1)}%, ventaja neta ${o.edgeNet != null ? (o.edgeNet * 100).toFixed(1) : '?'} pp`, { tokenId: o.tokenId, source });
      return { ok: true, position, cost: fill.cost };
    } catch (e) {
      this.activity('error', `Error al comprar ${o.label}: ${e.message}`);
      return { ok: false, error: e.message };
    } finally { this.pending.delete(o.tokenId); }
  }

  async sell(pos, reason) {
    const info = this.core.marketOf(pos.tokenId);
    const book = this.core.feed.book(pos.tokenId);
    const top = book?.top();
    if (!top?.bid) return { ok: false, error: 'Sin compradores en el libro' };
    const feeRate = info?.market.feeRate ?? 0.05, feeExp = info?.market.feeExponent ?? 1;
    const limit = Math.max(0.01, round(top.bid - this.s.slippage, 3));
    if (this.pending.has(pos.tokenId)) return { ok: false, error: 'Orden en curso' };
    this.pending.add(pos.tokenId);
    try {
      let shares, proceeds, price;
      if (pos.mode === 'sim') {
        const w = walkBook(book.levels('bids', 50), { shares: pos.shares, limit, feeRate, feeExp, side: 'SELL' });
        if (w.shares < 0.01) return { ok: false, error: 'No hay liquidez al precio límite' };
        shares = w.shares; proceeds = w.notional - w.fee; price = w.avgPrice;
      } else {
        const r = await this.core.trader.sell({ assetId: pos.tokenId, shares: pos.shares, minPrice: limit });
        if (!r.ok || !(r.shares > 0)) { this.activity('error', `Venta no ejecutada (${pos.label}): ${r.error || r.status}`); return { ok: false, error: r.error || 'no ejecutada' }; }
        shares = r.shares; price = r.price; proceeds = r.usd - r.shares * takerFeePerShare(r.price, feeRate, feeExp);
      }
      this.closePosition(pos, { shares, price, proceeds, reason });
      return { ok: true };
    } catch (e) {
      this.activity('error', `Error al vender ${pos.label}: ${e.message}`);
      return { ok: false, error: e.message };
    } finally { this.pending.delete(pos.tokenId); }
  }

  closePosition(pos, { shares, price, proceeds, reason }) {
    const l = this.ledger(pos.mode);
    const idx = l.positions.findIndex(p => p.id === pos.id);
    if (idx < 0) return;
    const p = l.positions[idx];
    const frac = Math.min(1, shares / p.shares);
    const costPart = p.cost * frac;
    const closed = { ...p, shares, cost: costPart, exitPrice: price, proceeds, pnl: proceeds - costPart, pnlPct: (proceeds - costPart) / costPart, closedAt: Date.now(), reason };
    if (frac >= 0.995) l.positions.splice(idx, 1);
    else { p.shares -= shares; p.cost -= costPart; }
    l.closed.push(closed);
    if (pos.mode === 'sim') l.cash = round(l.cash + proceeds, 6);
    this.saveLedger(l, pos.mode);
    const sign = closed.pnl >= 0 ? '+' : '-';
    this.activity(closed.pnl >= 0 ? 'win' : 'loss', `VENTA ${p.label} · ${p.gameTitle}: ${shares.toFixed(2)} acc a ${price != null ? (price * 100).toFixed(1) + '¢' : '—'} · ${sign}$${Math.abs(closed.pnl).toFixed(2)} (${sign}${Math.abs(closed.pnlPct * 100).toFixed(1)}%) · ${reason}`, { tokenId: p.tokenId });
  }

  // Revisa cada posición abierta con el precio en vivo.
  async manageExits(now) {
    const l = this.ledger();
    for (const pos of l.positions) {
      if (this.mode === 'real' && !this.core.trader.canTrade) break;
      const book = this.core.feed.book(pos.tokenId);
      const top = book?.top();
      if (!top?.bid) continue;
      const info = this.core.marketOf(pos.tokenId);
      const fee = takerFeePerShare(top.bid, info?.market.feeRate ?? 0.05);
      const value = pos.shares * (top.bid - fee);
      const pnlPct = (value - pos.cost) / pos.cost;
      const started = now >= pos.startTime;
      let reason = null;
      if (pnlPct >= this.s.takeProfit) reason = `Take-profit (+${(pnlPct * 100).toFixed(1)}%)`;
      else if (pnlPct <= -this.s.stopLoss) reason = `Stop-loss (${(pnlPct * 100).toFixed(1)}%)`;
      else if (this.s.exitAtFairValue && !started && info) {
        const fair = info.market.fair?.p?.[info.idx];
        if (fair != null && top.bid >= fair && pnlPct > 0) reason = `Precio alcanzó el valor justo del modelo (${(fair * 100).toFixed(1)}%)`;
      }
      if (!reason && this.s.exitBeforeStart && !started && pos.startTime - now < 3 * 60e3) reason = 'Cierre antes del inicio del partido';
      if (reason && this.s.enabled) await this.sell(pos, reason);
    }
  }

  // Liquida posiciones de mercados ya resueltos.
  async checkResolutions() {
    for (const mode of ['sim', 'real']) {
      const l = this.ledger(mode);
      for (const pos of [...l.positions]) {
        if (Date.now() < pos.startTime + 90 * 60e3) continue;
        try {
          const m = await this.core.fetchMarketByCondition(pos.conditionId);
          if (!m?.closed) continue;
          const outcomes = JSON.parse(m.outcomes || '[]');
          const prices = JSON.parse(m.outcomePrices || '[]').map(Number);
          const ids = m.version === 'v2' && m.positionIds?.length ? m.positionIds.map(String) : JSON.parse(m.clobTokenIds || '[]').map(String);
          const i = ids.indexOf(String(pos.tokenId));
          if (i < 0 || !Number.isFinite(prices[i])) continue;
          const payout = prices[i];
          this.closePosition(pos, { shares: pos.shares, price: payout, proceeds: pos.shares * payout, reason: `Mercado resuelto (${outcomes[i]} pagó ${payout})${mode === 'real' ? ' · reclama en Polymarket si no se canjea solo' : ''}` });
        } catch (e) { this.core.log.warn('resolución', e.message); }
      }
    }
  }

  // Modo real: si una posición ya no existe en la cuenta (vendida a mano), la marca como cerrada.
  async reconcile() {
    if (!this.core.trader.wallet) return;
    try {
      const real = await this.core.trader.positions();
      const have = new Map(real.map(p => [p.assetId, p]));
      const l = this.ledger('real');
      for (const pos of [...l.positions]) {
        if (Date.now() - pos.openedAt < 120e3) continue; // dar tiempo a la liquidación
        const r = have.get(String(pos.tokenId));
        // P&L desconocido: se registra neutro y se indica revisarlo en Polymarket.
        if (!r) this.closePosition(pos, { shares: pos.shares, price: null, proceeds: pos.cost, reason: 'Ya no aparece en la cuenta (cerrada fuera del bot o canjeada) — P&L real en Polymarket' });
        else if (r.size + 0.01 < pos.shares) { pos.shares = r.size; this.saveLedger(l, 'real'); }
      }
    } catch (e) { this.core.log.warn('reconciliación', e.message); }
  }

  async killSwitch() {
    this.s.enabled = false;
    this.core.saveSettings();
    const cancelled = await this.core.trader.cancelAll();
    this.activity('warn', 'PARADA DE EMERGENCIA: bot apagado' + (cancelled ? ' y órdenes abiertas canceladas' : ''));
    this.core.push('bot', this.status());
  }
}
