// Utilidades compartidas del motor: HTTP con timeout, registro y helpers numéricos.
import fs from 'node:fs';
import path from 'node:path';

const UA = 'LENIN-Polymarket/0.1';

export async function fetchJson(url, { timeout = 12000, headers = {}, method = 'GET', body, raw = false } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      method,
      headers: { 'User-Agent': UA, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const err = new Error(`HTTP ${res.status} en ${new URL(url).hostname}: ${text.slice(0, 200)}`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    return raw ? { data, headers: res.headers } : data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`Tiempo de espera agotado: ${new URL(url).hostname}`);
    throw e;
  } finally {
    clearTimeout(t);
  }
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const round = (x, d = 4) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : x);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function parseJsonArray(v) {
  if (Array.isArray(v)) return v;
  if (typeof v !== 'string') return [];
  try { const a = JSON.parse(v); return Array.isArray(a) ? a : []; } catch { return []; }
}

// Normaliza nombres de equipos/jugadores para poder emparejar fuentes distintas.
export function normName(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\b(fc|cf|afc|sc|ac|as|ss|ssc|us|cd|ud|sd|rc|rcd|ca|club|de|del|la|the|calcio|football|futbol|1\.|fk|sk|bk|vfl|vfb|tsg|sv|bv|borussia)\b/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Similitud por tokens (0..1) entre dos nombres.
export function nameSimilarity(a, b) {
  const A = new Set(normName(a).split(' ').filter(w => w.length > 1));
  const B = new Set(normName(b).split(' ').filter(w => w.length > 1));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size);
}

export class Logger {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, `motor-${new Date().toISOString().slice(0, 10)}.log`);
  }
  write(level, ...args) {
    const line = `${new Date().toISOString()} [${level}] ${args.map(a => (a instanceof Error ? a.stack || a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}`;
    if (process.env.LENIN_DEV) console.log(line);
    fs.appendFile(this.file, line + '\n', () => {});
  }
  info(...a) { this.write('INFO', ...a); }
  warn(...a) { this.write('WARN', ...a); }
  error(...a) { this.write('ERROR', ...a); }
}
