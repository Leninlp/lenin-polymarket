// Libro de órdenes en tiempo real vía WebSocket del CLOB (canal "market").
// Mantiene un libro local por token y avisa de cambios sin consultar la API cada X segundos.
import { EventEmitter } from 'node:events';
import WebSocket from 'ws';

const URL = 'wss://ws-subscriptions-clob.polymarket.com/ws/market';
const CHUNK = 200; // tokens por conexión

class Book {
  constructor() { this.bids = new Map(); this.asks = new Map(); this.ts = 0; this.lastTrade = null; }
  snapshot(bids = [], asks = []) {
    this.bids.clear(); this.asks.clear();
    for (const l of bids) if (Number(l.size) > 0) this.bids.set(Number(l.price), Number(l.size));
    for (const l of asks) if (Number(l.size) > 0) this.asks.set(Number(l.price), Number(l.size));
  }
  apply(side, price, size) {
    const m = side === 'BUY' ? this.bids : this.asks;
    const p = Number(price), s = Number(size);
    if (s > 0) m.set(p, s); else m.delete(p);
  }
  levels(side, depth = 10) {
    const arr = [...(side === 'bids' ? this.bids : this.asks).entries()].map(([price, size]) => ({ price, size }));
    arr.sort((a, b) => (side === 'bids' ? b.price - a.price : a.price - b.price));
    return arr.slice(0, depth);
  }
  top() {
    const b = this.levels('bids', 1)[0], a = this.levels('asks', 1)[0];
    return { bid: b?.price ?? null, bidSize: b?.size ?? 0, ask: a?.price ?? null, askSize: a?.size ?? 0, ts: this.ts, last: this.lastTrade };
  }
  // Liquidez en USD dentro de "range" del mejor precio (para saber cuánto se puede negociar).
  depthUsd(side, range = 0.03) {
    const lv = this.levels(side, 50);
    if (!lv.length) return 0;
    const best = lv[0].price;
    return lv.filter(l => Math.abs(l.price - best) <= range + 1e-9).reduce((s, l) => s + l.price * l.size, 0);
  }
}

export class MarketFeed extends EventEmitter {
  constructor(log) {
    super();
    this.log = log;
    this.books = new Map();
    this.conns = []; // { ws, tokens:Set, ping, alive }
    this.wanted = new Set();
    this.changed = new Set();
    this.status = 'desconectado';
    this.lastMsg = 0;
    this.flushTimer = setInterval(() => this.flush(), 300);
  }

  book(token) { return this.books.get(String(token)); }
  top(token) { return this.books.get(String(token))?.top() ?? null; }

  // Sincroniza las suscripciones con el conjunto de tokens deseado.
  setTokens(tokens) {
    const next = new Set([...tokens].map(String).filter(Boolean));
    const same = next.size === this.wanted.size && [...next].every(t => this.wanted.has(t));
    if (same && this.conns.length) return;
    this.wanted = next;
    for (const t of next) if (!this.books.has(t)) this.books.set(t, new Book());
    this.reconnectAll();
  }

  reconnectAll() {
    for (const c of this.conns) { c.closing = true; clearInterval(c.ping); try { c.ws.terminate(); } catch {} }
    this.conns = [];
    const all = [...this.wanted];
    for (let i = 0; i < all.length; i += CHUNK) this.open(all.slice(i, i + CHUNK));
    if (!all.length) this.setStatus('sin mercados');
  }

  open(tokens, attempt = 0) {
    const c = { tokens, ws: new WebSocket(URL), ping: null, closing: false };
    this.conns.push(c);
    c.ws.on('open', () => {
      c.ws.send(JSON.stringify({ assets_ids: tokens, type: 'market', custom_feature_enabled: true }));
      c.ping = setInterval(() => { try { c.ws.send('PING'); } catch {} }, 10000);
      this.setStatus('en vivo');
      attempt = 0;
    });
    c.ws.on('message', buf => this.onMessage(buf.toString()));
    c.ws.on('error', e => this.log.warn('WS mercado error:', e.message));
    c.ws.on('close', () => {
      clearInterval(c.ping);
      if (c.closing) return;
      this.conns = this.conns.filter(x => x !== c);
      this.setStatus('reconectando');
      const wait = Math.min(30000, 1000 * 2 ** attempt);
      setTimeout(() => { if (!this.conns.some(x => x.tokens === tokens)) this.open(tokens.filter(t => this.wanted.has(t)), attempt + 1); }, wait);
    });
  }

  setStatus(s) { if (this.status !== s) { this.status = s; this.emit('status', s); } }

  onMessage(text) {
    if (text === 'PONG' || !text) return;
    let msgs;
    try { msgs = JSON.parse(text); } catch { return; }
    if (!Array.isArray(msgs)) msgs = [msgs];
    this.lastMsg = Date.now();
    for (const m of msgs) {
      switch (m.event_type) {
        case 'book': {
          const b = this.books.get(String(m.asset_id));
          if (!b) break;
          b.snapshot(m.bids || m.buys, m.asks || m.sells);
          b.ts = Number(m.timestamp) || Date.now();
          this.changed.add(String(m.asset_id));
          break;
        }
        case 'price_change': {
          for (const pc of m.price_changes || []) {
            const b = this.books.get(String(pc.asset_id));
            if (!b) continue;
            b.apply(pc.side, pc.price, pc.size);
            b.ts = Number(m.timestamp) || Date.now();
            this.changed.add(String(pc.asset_id));
          }
          break;
        }
        case 'last_trade_price': {
          const b = this.books.get(String(m.asset_id));
          if (b) { b.lastTrade = Number(m.price); this.changed.add(String(m.asset_id)); }
          break;
        }
        case 'market_resolved':
          this.emit('resolved', m);
          break;
        default:
      }
    }
  }

  // Agrupa cambios y los emite como máximo cada 300 ms (tiempo real sin saturar la interfaz).
  flush() {
    if (!this.changed.size) return;
    const tops = {};
    for (const t of this.changed) tops[t] = this.books.get(t)?.top();
    this.changed.clear();
    this.emit('tops', tops);
  }

  stop() {
    clearInterval(this.flushTimer);
    for (const c of this.conns) { c.closing = true; clearInterval(c.ping); try { c.ws.terminate(); } catch {} }
    this.conns = [];
  }
}
