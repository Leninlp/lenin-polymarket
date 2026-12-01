// Matemática de probabilidades: conversión de cuotas, eliminación del margen (de-vig),
// distribuciones para hándicaps/totales, modelo por récord (log5) y combinación de fuentes.
import { clamp } from '../util.js';

export const americanToDecimal = a => {
  const x = Number(String(a).replace('+', ''));
  if (!Number.isFinite(x) || x === 0) return null;
  return x > 0 ? 1 + x / 100 : 1 + 100 / -x;
};
export const decimalToImplied = d => (d && d > 1 ? 1 / d : null);

// De-vig por el método de potencia: busca k tal que sum(p_i^k) = 1.
// Corrige mejor el sesgo favorito/longshot que la normalización simple.
export function devigPower(implied) {
  const ps = implied.map(Number);
  if (ps.some(p => !(p > 0 && p < 1))) return null;
  const sum = ps.reduce((a, b) => a + b, 0);
  if (sum < 0.98 || sum > 1.3) return ps.map(p => p / sum); // fuera de rango: normalización simple
  let lo = 0.5, hi = 3;
  for (let i = 0; i < 60; i++) {
    const k = (lo + hi) / 2;
    const s = ps.reduce((a, p) => a + p ** k, 0);
    if (s > 1) lo = k; else hi = k;
  }
  const k = (lo + hi) / 2;
  const out = ps.map(p => p ** k);
  const s = out.reduce((a, b) => a + b, 0);
  return out.map(p => p / s);
}

export const overround = implied => implied.reduce((a, b) => a + b, 0) - 1;

// Distribución normal
export function normCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp(-x * x / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}
export function normInv(p) {
  p = clamp(p, 1e-9, 1 - 1e-9);
  // Aproximación de Acklam
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  let q, r;
  if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  q = p - 0.5; r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

export const logit = p => Math.log(clamp(p, 1e-6, 1 - 1e-6) / (1 - clamp(p, 1e-6, 1 - 1e-6)));
export const sigmoid = x => 1 / (1 + Math.exp(-x));

// Margen esperado (local - visitante) a partir de la probabilidad de ganar (deportes sin empate).
export const marginFromWinProb = (p, sd) => sd * normInv(p);
export const winProbFromMargin = (mu, sd) => normCdf(mu / sd);

// P(equipo cubre hándicap "line"): equipo gana por más de -line. mu = margen esperado del equipo.
export const coverProb = (mu, line, sd) => 1 - normCdf((-line - mu) / sd);
// P(total > line)
export const overProb = (mu, line, sd) => 1 - normCdf((line - mu) / sd);

// Modelo por récord (log5 con contracción bayesiana hacia 0.5 y ventaja de local).
export function parseRecord(rec) {
  const n = String(rec || '').split('-').map(Number);
  if (n.length < 2 || n.some(x => !Number.isFinite(x))) return null;
  // Fútbol: G-E-P ; otros: G-P(-E)
  if (n.length === 3 && n[1] >= 0) {
    const [w, a, b] = n;
    return { w, d: a, l: b, games: w + a + b };
  }
  return { w: n[0], l: n[1], d: 0, games: n[0] + n[1] };
}

export function recordStrength(rec, prior = 10) {
  const r = parseRecord(rec);
  if (!r || r.games < 3) return null;
  return { pct: (r.w + 0.5 * r.d + prior * 0.5) / (r.games + prior), games: r.games };
}

export function log5(pa, pb) { return (pa - pa * pb) / (pa + pb - 2 * pa * pb); }

// Combina fuentes en espacio logit ponderado. sources: [{p, w, name}]
export function combine(sources) {
  const ok = sources.filter(s => s && Number.isFinite(s.p) && s.p > 0 && s.p < 1 && s.w > 0);
  if (!ok.length) return null;
  const W = ok.reduce((a, s) => a + s.w, 0);
  const p = sigmoid(ok.reduce((a, s) => a + s.w * logit(s.p), 0) / W);
  const spread = ok.length > 1 ? Math.max(...ok.map(s => s.p)) - Math.min(...ok.map(s => s.p)) : null;
  return { p, n: ok.length, weight: W, disagreement: spread };
}

// Comisión taker de Polymarket por acción: rate * p * (1-p).
export const takerFeePerShare = (price, rate, exponent = 1) => rate * (price * (1 - price)) ** exponent;

// Fracción de Kelly para comprar a "price" con probabilidad "p" (incluye comisión).
export function kelly(p, price, feePerShare = 0) {
  const cost = price + feePerShare;
  if (cost >= 1) return 0;
  const b = (1 - cost) / cost; // ganancia neta por $ apostado
  return Math.max(0, (p * b - (1 - p)) / b);
}
