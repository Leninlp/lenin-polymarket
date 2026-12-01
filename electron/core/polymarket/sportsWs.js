// Marcadores en vivo de Polymarket (wss://sports-api.polymarket.com/ws).
// Solo se usa para mostrar el estado del partido; el bot NO toma decisiones de entrada con este flujo
// porque Polymarket advierte que puede tener retrasos u omisiones.
import { EventEmitter } from 'node:events';
import WebSocket from 'ws';

const URL = 'wss://sports-api.polymarket.com/ws';

export class SportsFeed extends EventEmitter {
  constructor(log) {
    super();
    this.log = log;
    this.scores = new Map(); // slug -> {live, ended, score, period, elapsed}
    this.attempt = 0;
    this.stopped = false;
  }

  start() {
    this.stopped = false;
    const ws = new WebSocket(URL);
    this.ws = ws;
    ws.on('open', () => { this.attempt = 0; });
    ws.on('message', buf => {
      const text = buf.toString();
      if (text === 'ping') { try { ws.send('pong'); } catch {} return; }
      let m;
      try { m = JSON.parse(text); } catch { return; }
      const list = Array.isArray(m) ? m : [m];
      for (const u of list) {
        if (!u?.slug) continue;
        const prev = this.scores.get(u.slug) || {};
        const next = { ...prev, ...u, updatedAt: Date.now() };
        this.scores.set(u.slug, next);
        this.emit('score', next);
      }
    });
    ws.on('error', e => this.log.warn('WS deportes error:', e.message));
    ws.on('close', () => {
      if (this.stopped) return;
      const wait = Math.min(60000, 2000 * 2 ** this.attempt++);
      setTimeout(() => this.start(), wait);
    });
  }

  get(slug) { return this.scores.get(slug) || null; }

  stop() { this.stopped = true; try { this.ws?.terminate(); } catch {} }
}
