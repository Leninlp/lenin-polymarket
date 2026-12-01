// Orquestador del motor: sesión, cuentas, catálogo en vivo, oportunidades, bot y API para la interfaz.
import path from 'node:path';
import { Store } from './store.js';
import { Logger, round, uid, clamp } from './util.js';
import { LEAGUES, MODELED_TYPES } from './leagues.js';
import { fetchLeagueMarkets, groupIntoGames, fetchPriceHistory, fetchMarketByCondition, fetchGeoblock } from './polymarket/gamma.js';
import { MarketFeed } from './polymarket/marketWs.js';
import { SportsFeed } from './polymarket/sportsWs.js';
import { Trader, normalizeKey, normalizeAddress, errMsg } from './polymarket/trader.js';
import { fetchEspnGames } from './data/espn.js';
import { OddsApi } from './data/oddsApi.js';
import { priceGame } from './engine/pricing.js';
import { evaluateOutcome, outcomeLabel } from './engine/opportunities.js';
import { Bot } from './engine/bot.js';
import { takerFeePerShare } from './models/prob.js';
import { Assistant } from './assistant.js';
import { PRESETS, ASSISTANT_MODELS } from './help.js';

const mask = s => (s ? `${s.slice(0, 6)}…${s.slice(-4)}` : '');

export class Core {
  constructor(dataDir, push) {
    this.dataDir = dataDir;
    this.pushFn = push;
    this.log = new Logger(path.join(dataDir, 'logs'));
    this.store = new Store(dataDir);
    this.feed = new MarketFeed(this.log);
    this.sports = new SportsFeed(this.log);
    this.trader = new Trader(this.log);
    this.odds = new OddsApi(this.log);
    this.bot = new Bot(this);
    this.assistant = new Assistant(this.log);
    this.settings = null;
    this.games = new Map();
    this.marketIndex = new Map();
    this.espnCache = new Map();
    this.sourceStatus = {};
    this.balance = null;
    this.realPositions = [];
    this.portfolioValueUsd = null;
    this.geo = null;
    this.timers = [];
    this.catalogUpdatedAt = 0;
    this.refreshing = false;
    this.oppsDirty = true;
    this.oppsCache = [];

    this.feed.on('tops', tops => { this.oppsDirty = true; this.push('tops', tops); });
    this.feed.on('status', s => this.push('feed', { status: s }));
    this.feed.on('resolved', () => { this.bot.lastResolveCheck = 0; });
    this.sports.on('score', sc => this.onScore(sc));
  }

  push(channel, data) { try { this.pushFn(channel, data); } catch {} }

  // ======================= Sesión =======================
  authStatus() {
    return { hasUsers: this.store.hasUsers(), user: this.store.session ? { username: this.store.session.username } : null };
  }
  async register({ username, password }) { const u = this.store.register(username, password); await this.afterLogin(); return u; }
  async login({ username, password }) { const u = this.store.login(username, password); await this.afterLogin(); return u; }
  async logout() {
    this.stopLoops();
    this.bot.stop();
    this.trader.disconnect();
    this.odds.setKey('');
    this.assistant.setKey('');
    this.store.logout();
    this.games.clear(); this.marketIndex.clear();
    this.feed.setTokens([]);
    return true;
  }
  changePassword({ oldPassword, newPassword }) { this.store.changePassword(oldPassword, newPassword); return true; }

  async afterLogin() {
    this.settings = this.store.loadSettings();
    const vault = this.store.loadVault();
    this.odds.setKey(vault.oddsApiKey || '');
    this.assistant.setKey(vault.anthropicKey || '');
    const active = vault.accounts.find(a => a.id === this.settings.activeAccountId) || vault.accounts[0];
    if (active) {
      try { await this.trader.connect(active); this.settings.activeAccountId = active.id; }
      catch (e) { this.log.warn('Conexión de cuenta', e.message); this.push('toast', { type: 'error', text: e.message }); }
    }
    this.startLoops();
    this.bot.start();
    this.refreshCatalog().catch(e => this.log.error('catálogo', e));
    this.refreshAccount().catch(() => {});
    this.checkGeo().catch(() => {});
  }

  startLoops() {
    this.stopLoops();
    if (!this.sports.ws) this.sports.start();
    const every = (ms, fn) => this.timers.push(setInterval(() => fn().catch(e => this.log.warn(e.message)), ms));
    every(60e3, () => this.refreshCatalog());
    every(30e3, () => this.refreshAccount());
    every(30 * 60e3, () => this.checkGeo());
    every(10 * 60e3, () => this.resolvePredictions());
    every(2000, async () => {
      if (this.oppsDirty) { this.oppsDirty = false; this.oppsCache = this.computeOpps(); this.push('opps', this.oppsCache.slice(0, 150)); this.snapshotPredictions(); }
    });
  }
  stopLoops() { for (const t of this.timers) clearInterval(t); this.timers = []; }

  saveSettings() { this.store.saveSettings(this.settings); }

  // ======================= Ajustes =======================
  getSettings() {
    const vault = this.store.loadVault();
    return {
      ...this.settings, oddsApiKeySet: !!vault.oddsApiKey, oddsApiKeyMasked: mask(vault.oddsApiKey),
      anthropicKeySet: !!vault.anthropicKey, anthropicKeyMasked: mask(vault.anthropicKey), assistantModels: ASSISTANT_MODELS,
    };
  }

  // Perfiles rápidos: calcula los valores para el presupuesto del modo activo y los aplica.
  presets() {
    const B = this.bot.budgetFor();
    return Object.entries(PRESETS).map(([id, p]) => ({ id, label: p.label, text: p.text, values: p.build(B) }));
  }
  applyPreset({ id }) {
    const p = PRESETS[id];
    if (!p) throw new Error('Perfil desconocido.');
    return this.updateSettings({ bot: { ...p.build(this.bot.budgetFor()), preset: id } });
  }

  // ======================= Asistente con IA =======================
  async setAnthropicKey({ key }) {
    const v = this.store.loadVault();
    v.anthropicKey = String(key || '').trim();
    this.assistant.setKey(v.anthropicKey);
    if (v.anthropicKey) {
      try { await this.assistant.test(this.settings.assistant.model); }
      catch (e) { this.assistant.setKey(''); throw new Error('No se pudo validar la clave: ' + e.message); }
    }
    this.store.saveVault(v);
    this.settings.assistant.enabled = !!v.anthropicKey;
    this.saveSettings();
    return this.getSettings();
  }

  assistantContext() {
    const b = this.settings.bot;
    const pf = this.portfolioSummary();
    const st = this.bot.status();
    const opps = this.opportunities();
    const ps = this.predictionStats();
    const brief = o => ({ partido: o.gameTitle, resultado: o.label, mercado: o.marketLabel, modelo: o.fair != null ? +(o.fair * 100).toFixed(1) : null, compraCents: o.ask != null ? +(o.ask * 100).toFixed(1) : null, ventajaNetaPP: o.edgeNet != null ? +(o.edgeNet * 100).toFixed(1) : null, confianza: o.confidence, señal: o.action, razones: o.reasons });
    return {
      fecha: new Date().toISOString(),
      ajustesBot: { ...b, presupuestoActivo: this.bot.budgetFor() },
      estadoBot: st,
      cuentaConectada: !!this.trader.identity, puedeOperarReal: this.trader.canTrade, saldoRealUSD: this.balance,
      theOddsApi: this.odds.enabled, ligasActivas: Object.keys(this.settings.sports).filter(k => this.settings.sports[k]),
      simulacion: pf ? { efectivo: pf.sim.cash, capital: pf.sim.equity, resultado: pf.sim.pnl, posiciones: pf.sim.positions.map(p => ({ resultado: p.label, partido: p.gameTitle, costo: +p.cost.toFixed(2), pnl: p.pnl != null ? +p.pnl.toFixed(2) : null })), ultimasCerradas: pf.sim.closed.slice(0, 8).map(p => ({ resultado: p.label, pnl: +(p.pnl ?? 0).toFixed(2), motivo: p.reason })) } : null,
      real: pf ? { posicionesBot: pf.real.botPositions.length, ultimasCerradas: pf.real.closed.slice(0, 8).map(p => ({ resultado: p.label, pnl: +(p.pnl ?? 0).toFixed(2), motivo: p.reason })) } : null,
      oportunidades: { comprar: opps.filter(o => o.action === 'comprar').length, vigilar: opps.filter(o => o.action === 'vigilar').length, mejores: opps.slice(0, 8).map(brief) },
      rendimientoModelo: { registradas: ps.total, resueltas: ps.resolved, brierModelo: ps.brierModel, brierMercado: ps.brierMarket },
    };
  }

  async askAssistant({ history }) {
    if (!Array.isArray(history)) throw new Error('Conversación inválida.');
    return this.assistant.chat({ history, context: this.assistantContext(), model: this.settings.assistant.model });
  }

  updateSettings(patch = {}) {
    const prevMode = this.settings.bot.mode;
    const next = structuredClone(this.settings);
    if (patch.sports) Object.assign(next.sports, patch.sports);
    if (patch.marketTypes) Object.assign(next.marketTypes, patch.marketTypes);
    if (patch.hoursAhead != null) next.hoursAhead = clamp(Number(patch.hoursAhead), 6, 168);
    if (patch.oddsApiRefreshMin != null) next.oddsApiRefreshMin = clamp(Number(patch.oddsApiRefreshMin), 10, 1440);
    if (patch.assistant) {
      if (patch.assistant.model && ASSISTANT_MODELS.some(m => m.id === patch.assistant.model)) next.assistant.model = patch.assistant.model;
      if (patch.assistant.enabled != null) next.assistant.enabled = !!patch.assistant.enabled && this.assistant.ready;
    }
    if (patch.bot) {
      const b = { ...next.bot, ...patch.bot };
      const num = (k, lo, hi) => { b[k] = clamp(Number(b[k]), lo, hi); };
      num('budgetSim', 1, 1e7); num('budgetReal', 1, 1e7); num('maxPerTrade', 1, 1e6); num('minEdge', 0, 0.5); num('kellyFraction', 0.01, 1);
      num('takeProfit', 0.01, 5); num('stopLoss', 0.01, 1); num('maxOpenPositions', 1, 200); num('maxPerEvent', 1, 1e6);
      num('dailyLossLimit', 1, 1e6); num('minPrice', 0.01, 0.99); num('maxPrice', 0.01, 0.99); num('minLiquidityUsd', 0, 1e7);
      num('maxSpread', 0.001, 0.5); num('slippage', 0, 0.1); num('scanIntervalSec', 3, 600); num('minMinutesBeforeStart', 0, 1440);
      if (!['sim', 'real'].includes(b.mode)) b.mode = 'sim';
      // Si el usuario cambia una regla a mano, el perfil pasa a "personalizado".
      if (!('preset' in patch.bot) && Object.keys(patch.bot).some(k => !['enabled', 'mode'].includes(k) && patch.bot[k] !== this.settings.bot[k])) b.preset = 'personalizado';
      if (b.mode === 'real' && prevMode !== 'real') {
        if (patch.confirmReal !== 'ACEPTO') throw new Error('Para activar el modo real escribe ACEPTO en la confirmación.');
        if (!this.trader.canTrade) throw new Error('Conecta una cuenta con clave privada antes de activar el modo real.');
        if (this.geo?.blocked) throw new Error(`Polymarket bloquea operaciones desde tu ubicación (${this.geo.country}).`);
      }
      next.bot = b;
    }
    this.settings = next;
    this.saveSettings();
    if (prevMode !== next.bot.mode) this.bot.activity('info', `Modo cambiado a ${next.bot.mode === 'real' ? 'REAL (dinero real)' : 'simulación'}`);
    if (patch.sports || patch.marketTypes || patch.hoursAhead != null) this.refreshCatalog().catch(() => {});
    this.oppsDirty = true;
    this.push('bot', this.bot.status());
    return this.getSettings();
  }

  // ======================= Cuentas =======================
  listAccounts() {
    const v = this.store.loadVault();
    return v.accounts.map(a => ({
      id: a.id, name: a.name, wallet: a.wallet, hasKey: !!a.privateKey, active: a.id === this.settings.activeAccountId,
      connected: a.id === this.settings.activeAccountId && !!this.trader.identity, createdAt: a.createdAt,
    }));
  }

  async addAccount({ name, wallet, privateKey }) {
    const v = this.store.loadVault();
    const acc = { id: uid(), name: String(name || 'Mi cuenta').slice(0, 40), wallet: wallet ? normalizeAddress(wallet) : '', privateKey: privateKey ? normalizeKey(privateKey) : '', createdAt: new Date().toISOString() };
    if (!acc.wallet && !acc.privateKey) throw new Error('Indica al menos la dirección de la billetera.');
    // Verifica antes de guardar
    const t = new Trader(this.log);
    const id = await t.connect(acc);
    if (!acc.wallet) acc.wallet = id.wallet;
    v.accounts.push(acc);
    this.store.saveVault(v);
    this.bot.activity('info', `Cuenta añadida: ${acc.name} (${mask(acc.wallet)})`);
    if (!this.settings.activeAccountId || v.accounts.length === 1) await this.selectAccount({ id: acc.id });
    return this.listAccounts();
  }

  async removeAccount({ id }) {
    const v = this.store.loadVault();
    v.accounts = v.accounts.filter(a => a.id !== id);
    this.store.saveVault(v);
    if (this.settings.activeAccountId === id) {
      this.trader.disconnect();
      this.settings.activeAccountId = null;
      if (this.settings.bot.mode === 'real') { this.settings.bot.mode = 'sim'; this.settings.bot.enabled = false; }
      this.saveSettings();
      this.balance = null; this.realPositions = [];
    }
    this.push('portfolio', this.portfolioSummary());
    return this.listAccounts();
  }

  async selectAccount({ id }) {
    const v = this.store.loadVault();
    const acc = v.accounts.find(a => a.id === id);
    if (!acc) throw new Error('Cuenta no encontrada.');
    if (this.settings.bot.mode === 'real' && this.settings.bot.enabled) throw new Error('Apaga el bot en modo real antes de cambiar de cuenta.');
    await this.trader.connect(acc);
    this.settings.activeAccountId = id;
    if (!acc.privateKey && this.settings.bot.mode === 'real') this.settings.bot.mode = 'sim';
    this.saveSettings();
    await this.refreshAccount();
    return this.listAccounts();
  }

  async verifyAccount() {
    if (!this.trader.identity) throw new Error('No hay cuenta conectada.');
    const out = { identity: this.trader.identity, canTrade: this.trader.canTrade };
    try { out.balance = await this.trader.balance(); } catch (e) { out.balanceError = errMsg(e); }
    try { out.positions = (await this.trader.positions()).length; } catch (e) { out.positionsError = errMsg(e); }
    out.approvals = await this.trader.approvals();
    out.geo = await this.checkGeo().catch(e => ({ error: e.message }));
    return out;
  }

  async setupApprovals() { await this.trader.setupApprovals(); return this.trader.approvals(); }

  async setOddsKey({ key }) {
    const v = this.store.loadVault();
    v.oddsApiKey = String(key || '').trim();
    this.odds.setKey(v.oddsApiKey);
    let test = null;
    if (v.oddsApiKey) test = await this.odds.test();
    this.store.saveVault(v);
    this.refreshCatalog().catch(() => {});
    return { ok: true, test };
  }

  async refreshAccount() {
    if (!this.trader.identity) return;
    try { if (this.trader.canTrade) this.balance = await this.trader.balance(); } catch (e) { this.log.warn('saldo', e.message); }
    try { this.realPositions = await this.trader.positions(); } catch (e) { this.log.warn('posiciones', e.message); }
    this.portfolioValueUsd = await this.trader.portfolioValue();
    this.push('portfolio', this.portfolioSummary());
  }

  async checkGeo() {
    try { this.geo = await fetchGeoblock(); } catch (e) { this.geo = { error: e.message }; }
    this.push('geo', this.geo);
    return this.geo;
  }

  // ======================= Catálogo y precios =======================
  async refreshCatalog() {
    if (!this.store.session || this.refreshing) return;
    this.refreshing = true;
    try {
      const s = this.settings;
      const types = Object.entries(s.marketTypes).filter(([, v]) => v).map(([k]) => k);
      const leagues = Object.values(LEAGUES).filter(l => s.sports[l.code]);
      const results = await Promise.allSettled(leagues.map(async league => {
        const markets = await fetchLeagueMarkets(league, { hoursAhead: s.hoursAhead, types: types.filter(t => MODELED_TYPES[league.sport].includes(t)) });
        const games = groupIntoGames(markets, league);
        for (const g of games) trimMarkets(g);
        let espn = [];
        try { espn = await this.espnGames(league); this.sourceStatus[`espn:${league.code}`] = { ok: true, ts: Date.now() }; }
        catch (e) { this.sourceStatus[`espn:${league.code}`] = { ok: false, error: e.message, ts: Date.now() }; }
        let odds = [];
        if (this.odds.enabled && games.some(g => g.startTime > Date.now())) {
          odds = await this.odds.games(league, s.oddsApiRefreshMin).catch(() => []);
        }
        for (const g of games) priceGame(g, league, espn, odds);
        return games;
      }));
      const next = new Map();
      results.forEach((r, i) => {
        const code = leagues[i].code;
        if (r.status === 'fulfilled') { for (const g of r.value) next.set(g.id, g); this.sourceStatus[`poly:${code}`] = { ok: true, ts: Date.now(), games: r.value.length }; }
        else {
          this.sourceStatus[`poly:${code}`] = { ok: false, error: r.reason?.message, ts: Date.now() };
          for (const g of this.games.values()) if (g.league === code) next.set(g.id, g); // conservar datos anteriores
        }
      });
      // Estado en vivo
      for (const g of next.values()) {
        const sc = this.sports.get(g.slug);
        if (sc) { g.live = !!sc.live && !sc.ended; g.ended = !!sc.ended; g.score = sc.score || null; g.period = sc.period || null; g.elapsed = sc.elapsed || null; }
        else if (g.espn) { g.live = g.espn.state === 'in'; g.ended = g.espn.state === 'post'; if (g.live || g.ended) g.score = `${g.espn.away.score ?? ''}-${g.espn.home.score ?? ''}`; g.period = g.espn.detail; }
      }
      this.games = next;
      this.marketIndex.clear();
      const tokens = [];
      for (const g of next.values()) for (const m of g.markets) m.outcomes.forEach((o, idx) => { this.marketIndex.set(String(o.tokenId), { game: g, market: m, idx }); tokens.push(o.tokenId); });
      // Mantener suscritas las posiciones abiertas aunque su partido ya no esté en la ventana.
      for (const mode of ['sim', 'real']) for (const p of this.bot.ledger(mode).positions) tokens.push(p.tokenId);
      for (const p of this.realPositions) tokens.push(p.assetId);
      this.feed.setTokens(tokens);
      this.catalogUpdatedAt = Date.now();
      this.oppsDirty = true;
      this.push('catalog', this.catalogSnapshot());
    } finally { this.refreshing = false; }
  }

  async espnGames(league) {
    const c = this.espnCache.get(league.code);
    if (c && Date.now() - c.ts < 3 * 60e3) return c.games;
    const games = await fetchEspnGames(league);
    this.espnCache.set(league.code, { ts: Date.now(), games });
    return games;
  }

  onScore(sc) {
    for (const g of this.games.values()) {
      if (g.slug !== sc.slug) continue;
      g.live = !!sc.live && !sc.ended; g.ended = !!sc.ended; g.score = sc.score || g.score; g.period = sc.period || g.period; g.elapsed = sc.elapsed || g.elapsed;
      this.push('score', { gameId: g.id, live: g.live, ended: g.ended, score: g.score, period: g.period, elapsed: g.elapsed });
    }
  }

  marketOf(tokenId) { return this.marketIndex.get(String(tokenId)) || null; }

  gameSummary(g) {
    return {
      id: g.id, slug: g.slug, title: g.title, league: g.league, leagueName: g.leagueName, sport: g.sport, emoji: g.emoji,
      startTime: g.startTime, home: g.home, away: g.away, live: g.live, ended: g.ended, score: g.score, period: g.period, image: g.image,
      sources: g.sourceNames || [], matchedEspn: !!g.espn, espn: g.espn ? { home: g.espn.home, away: g.espn.away, detail: g.espn.detail } : null,
      markets: g.markets.map(m => ({
        id: m.id, conditionId: m.conditionId, type: m.type, line: m.line, question: m.question, negRisk: m.negRisk, feeRate: m.feeRate,
        liquidity: m.liquidity, volume: m.volume, acceptingOrders: m.acceptingOrders, description: m.description, resolutionSource: m.resolutionSource, minSize: m.minSize,
        fair: m.fair ? { p: m.fair.p, confidence: m.fair.confidence, sources: m.fair.sources, disagreement: m.fair.disagreement } : null,
        outcomes: m.outcomes.map((o, i) => ({ name: o.name, tokenId: o.tokenId, label: outcomeLabel(g, m, i), top: this.feed.top(o.tokenId)?.ask != null || this.feed.top(o.tokenId)?.bid != null ? this.feed.top(o.tokenId) : fallbackTop(m, i) })),
      })),
    };
  }

  catalogSnapshot() {
    const games = [...this.games.values()].sort((a, b) => a.startTime - b.startTime).map(g => this.gameSummary(g));
    return { games, updatedAt: this.catalogUpdatedAt, sources: this.sourceStatus, odds: { enabled: this.odds.enabled, remaining: this.odds.remaining, used: this.odds.used, error: this.odds.lastError }, feed: this.feed.status };
  }

  computeOpps() {
    const out = [];
    const now = Date.now();
    for (const g of this.games.values()) {
      if (g.ended) continue;
      for (const m of g.markets) {
        if (!m.fair) continue;
        m.outcomes.forEach((o, i) => {
          const book = this.feed.book(o.tokenId);
          const r = evaluateOutcome(g, m, i, book?.top(), book?.depthUsd('asks', 0.02) ?? 0, this.settings.bot, now);
          out.push(r);
        });
      }
    }
    const rank = { comprar: 0, vigilar: 1, evitar: 2, 'sin-datos': 3 };
    out.sort((a, b) => rank[a.action] - rank[b.action] || (b.score ?? -9) - (a.score ?? -9));
    return out;
  }
  opportunities() { if (this.oppsDirty) { this.oppsDirty = false; this.oppsCache = this.computeOpps(); } return this.oppsCache; }

  gameDetail({ id }) {
    const g = this.games.get(id);
    if (!g) throw new Error('Partido no encontrado (puede haber terminado).');
    const s = this.gameSummary(g);
    for (const m of s.markets) for (const o of m.outcomes) {
      const b = this.feed.book(o.tokenId);
      o.book = b ? { bids: b.levels('bids', 8), asks: b.levels('asks', 8) } : null;
    }
    s.opps = this.opportunities().filter(o => o.gameId === id);
    return s;
  }

  async priceHistory({ tokenId, interval = '1d' }) {
    const fid = { '1h': 1, '6h': 5, '1d': 10, '1w': 60, max: 240 }[interval] || 10;
    return fetchPriceHistory(tokenId, interval, fid);
  }

  fetchMarketByCondition(c) { return fetchMarketByCondition(c); }

  // ======================= Portafolio =======================
  portfolioSummary() {
    if (!this.store.session) return null;
    const val = p => {
      const top = this.feed.top(p.tokenId);
      const bid = top?.bid ?? null;
      const info = this.marketOf(p.tokenId);
      const fee = bid != null ? takerFeePerShare(bid, info?.market.feeRate ?? 0.05) : 0;
      const value = bid != null ? p.shares * (bid - fee) : null;
      return { ...p, bid, value, pnl: value != null ? value - p.cost : null, pnlPct: value != null ? (value - p.cost) / p.cost : null };
    };
    const sim = this.bot.ledger('sim');
    const simPos = sim.positions.map(val);
    const simInv = simPos.reduce((a, p) => a + (p.value ?? p.cost), 0);
    const real = this.bot.ledger('real');
    const st = this.bot.status();
    return {
      mode: this.settings.bot.mode,
      bot: st,
      sim: { cash: round(sim.cash, 2), startBudget: sim.startBudget, positions: simPos, equity: round(sim.cash + simInv, 2), pnl: round(sim.cash + simInv - sim.startBudget, 2), closed: sim.closed.slice(-200).reverse() },
      real: {
        connected: !!this.trader.identity, canTrade: this.trader.canTrade, wallet: this.trader.wallet, balance: this.balance, positionsValue: this.portfolioValueUsd,
        positions: this.realPositions.map(p => { const top = this.feed.top(p.assetId); return { ...p, bid: top?.bid ?? null }; }),
        botPositions: real.positions.map(val), closed: real.closed.slice(-200).reverse(),
      },
    };
  }

  activity({ limit = 200 } = {}) { return this.store.readLines('bot-activity.jsonl', limit).reverse(); }

  // ======================= Operaciones manuales =======================
  async manualBuy({ tokenId, usd }) {
    usd = Number(usd);
    if (!(usd >= 1)) throw new Error('Monto mínimo: $1');
    if (usd > this.settings.bot.maxPerTrade * 4) throw new Error(`Monto mayor que 4× el límite por operación ($${this.settings.bot.maxPerTrade}). Súbelo en Ajustes si de verdad quieres.`);
    if (this.settings.bot.mode === 'real') { const why = this.bot.canOperate(); if (why) throw new Error(why); }
    let o = this.opportunities().find(x => x.tokenId === String(tokenId));
    const info = this.marketOf(tokenId);
    if (!info) throw new Error('Mercado no disponible.');
    if (!o) o = evaluateOutcome(info.game, info.market, info.idx, this.feed.top(tokenId), 0, this.settings.bot);
    const r = await this.bot.buy(o, usd, 'manual');
    if (!r.ok) throw new Error(r.error);
    return r.position;
  }

  async manualSell({ positionId, mode }) {
    const l = this.bot.ledger(mode || this.settings.bot.mode);
    const pos = l.positions.find(p => p.id === positionId);
    if (!pos) throw new Error('Posición no encontrada.');
    const r = await this.bot.sell(pos, 'Venta manual');
    if (!r.ok) throw new Error(r.error);
    return true;
  }

  // Vender una posición real que no abrió el bot (comprada en la web de Polymarket).
  async sellExternal({ assetId, shares }) {
    if (!this.trader.canTrade) throw new Error('La cuenta no tiene clave privada.');
    const top = this.feed.top(assetId);
    if (!top?.bid) throw new Error('No hay compradores ahora mismo para esta posición.');
    const r = await this.trader.sell({ assetId, shares: Number(shares), minPrice: Math.max(0.01, round(top.bid - this.settings.bot.slippage, 3)) });
    if (!r.ok) throw new Error(r.error || 'Venta no ejecutada');
    this.bot.activity('info', `Venta manual (posición externa) ${r.shares.toFixed(2)} acc a ${(r.price * 100).toFixed(1)}¢`);
    await this.refreshAccount();
    return r;
  }

  // ======================= Evaluación de predicciones =======================
  // Al empezar cada partido guarda la probabilidad del modelo y la del mercado para medir después
  // quién acertó mejor (Brier score). Así se comprueba si el modelo aporta ventaja real.
  snapshotPredictions() {
    const now = Date.now();
    let preds = null;
    for (const g of this.games.values()) {
      if (now < g.startTime - 5 * 60e3 || now > g.startTime + 10 * 60e3) continue;
      for (const m of g.markets) {
        if (m.type !== 'moneyline' || !m.fair) continue;
        const idxs = g.sport === 'soccer' ? [0] : [0];
        for (const i of idxs) {
          const o = m.outcomes[i];
          const top = this.feed.top(o.tokenId);
          if (top?.bid == null || top?.ask == null) continue;
          preds ??= this.store.load('predictions.json', {});
          if (preds[o.tokenId]) continue;
          preds[o.tokenId] = { tokenId: o.tokenId, conditionId: m.conditionId, gameTitle: g.title, league: g.league, label: outcomeLabel(g, m, i), fair: m.fair.p[i], market: (top.bid + top.ask) / 2, confidence: m.fair.confidence, startTime: g.startTime, ts: now, result: null };
        }
      }
    }
    if (preds) this.store.save('predictions.json', preds);
  }

  async resolvePredictions() {
    const preds = this.store.load('predictions.json', {});
    const pending = Object.values(preds).filter(p => p.result == null && Date.now() > p.startTime + 3 * 3600e3).slice(0, 40);
    let changed = false;
    for (const p of pending) {
      try {
        const m = await fetchMarketByCondition(p.conditionId);
        if (!m?.closed) continue;
        const ids = m.version === 'v2' && m.positionIds?.length ? m.positionIds.map(String) : JSON.parse(m.clobTokenIds || '[]').map(String);
        const prices = JSON.parse(m.outcomePrices || '[]').map(Number);
        const i = ids.indexOf(p.tokenId);
        if (i >= 0 && Number.isFinite(prices[i])) { p.result = prices[i]; changed = true; }
      } catch {}
    }
    if (changed) this.store.save('predictions.json', preds);
  }

  predictionStats() {
    const all = Object.values(this.store.load('predictions.json', {}));
    const done = all.filter(p => p.result === 0 || p.result === 1);
    const brier = k => (done.length ? done.reduce((a, p) => a + (p[k] - p.result) ** 2, 0) / done.length : null);
    const ll = k => (done.length ? -done.reduce((a, p) => a + Math.log(clamp(p.result ? p[k] : 1 - p[k], 1e-4, 1)), 0) / done.length : null);
    const buckets = Array.from({ length: 10 }, (_, i) => ({ from: i / 10, to: (i + 1) / 10, n: 0, hits: 0, avg: 0 }));
    for (const p of done) { const b = buckets[Math.min(9, Math.floor(p.fair * 10))]; b.n++; b.hits += p.result; b.avg += p.fair; }
    for (const b of buckets) { b.rate = b.n ? b.hits / b.n : null; b.avg = b.n ? b.avg / b.n : null; }
    return { total: all.length, resolved: done.length, brierModel: brier('fair'), brierMarket: brier('market'), logLossModel: ll('fair'), logLossMarket: ll('market'), calibration: buckets, recent: all.sort((a, b) => b.startTime - a.startTime).slice(0, 50) };
  }

  sourcesStatus() {
    return { sources: this.sourceStatus, odds: { enabled: this.odds.enabled, remaining: this.odds.remaining, used: this.odds.used, error: this.odds.lastError }, feed: { status: this.feed.status, lastMsg: this.feed.lastMsg, tokens: this.feed.wanted.size }, geo: this.geo, catalogUpdatedAt: this.catalogUpdatedAt };
  }

  shutdown() { this.stopLoops(); this.bot.stop(); this.feed.stop(); this.sports.stop(); }
}

// Precio de Gamma mientras llega el libro en vivo (bestBid/bestAsk son del primer resultado).
function fallbackTop(m, i) {
  if (m.bestBid == null && m.bestAsk == null) return null;
  return i === 0 ? { bid: m.bestBid, ask: m.bestAsk, stale: true } : { bid: m.bestAsk != null ? round(1 - m.bestAsk, 4) : null, ask: m.bestBid != null ? round(1 - m.bestBid, 4) : null, stale: true };
}

// Mantiene los mercados principales: todos los de ganador y, de hándicap/totales,
// los 4 con más liquidez + volumen de cada partido (evita suscribirse a cientos de líneas).
function trimMarkets(g) {
  const keep = [];
  for (const type of ['moneyline', 'spreads', 'totals']) {
    const ms = g.markets.filter(m => m.type === type);
    if (type === 'moneyline') { keep.push(...ms); continue; }
    ms.sort((a, b) => b.liquidity + b.volume24h - (a.liquidity + a.volume24h));
    keep.push(...ms.slice(0, 4).sort((a, b) => Math.abs(a.line) - Math.abs(b.line)));
  }
  g.markets = keep;
}
