// Cliente de la API del motor. En Electron usa el puente IPC; en el navegador (desarrollo) usa el servidor local.
export type Top = { bid: number | null; ask: number | null; bidSize?: number; askSize?: number; last?: number | null; ts?: number; stale?: boolean } | null;
export type Source = { name: string; p: number; w: number };
export type Fair = { p: [number, number]; confidence: 'baja' | 'media' | 'alta'; sources: Source[]; disagreement: number | null } | null;
export type Outcome = { name: string; tokenId: string; label: string; top: Top; book?: { bids: Level[]; asks: Level[] } | null };
export type Level = { price: number; size: number };
export type Market = {
  id: string; conditionId: string; type: 'moneyline' | 'spreads' | 'totals'; line: number | null; question: string; negRisk: boolean; feeRate: number;
  liquidity: number; volume: number; acceptingOrders: boolean; description: string; resolutionSource: string; minSize: number; fair: Fair; outcomes: Outcome[];
};
export type TeamInfo = { abbr: string; name: string; short: string; record: string; score: number | null; logo: string };
export type Game = {
  id: string; slug: string; title: string; league: string; leagueName: string; sport: string; emoji: string; startTime: number; home: string; away: string;
  live: boolean; ended?: boolean; score: string | null; period: string | null; image: string; sources: string[]; matchedEspn: boolean;
  espn: { home: TeamInfo; away: TeamInfo; detail: string } | null; markets: Market[]; opps?: Opp[];
};
export type Opp = {
  id: string; gameId: string; gameTitle: string; league: string; leagueName: string; emoji: string; startTime: number; marketId: string; conditionId: string;
  tokenId: string; marketType: string; marketLabel: string; question: string; outcome: string; label: string; fair: number | null; confidence: string | null;
  sources: Source[]; disagreement: number | null; ask: number | null; bid: number | null; spread: number | null; depthUsd: number; feeRate: number; fee: number | null;
  edge: number | null; edgeNet: number | null; roi: number | null; kelly: number; action: 'comprar' | 'vigilar' | 'evitar' | 'sin-datos'; reasons: string[]; started: boolean; score?: number;
};
export type Catalog = { games: Game[]; updatedAt: number; sources: Record<string, { ok: boolean; error?: string; ts: number; games?: number }>; odds: { enabled: boolean; remaining: number | null; used: number | null; error: string | null }; feed: string };
export type BotSettings = {
  enabled: boolean; mode: 'sim' | 'real'; budgetSim: number; budgetReal: number; minOrderFallback: boolean; preset: string; maxPerTrade: number; minEdge: number; minConfidence: 'baja' | 'media' | 'alta'; kellyFraction: number;
  takeProfit: number; stopLoss: number; exitAtFairValue: boolean; exitBeforeStart: boolean; minMinutesBeforeStart: number; maxOpenPositions: number; maxPerEvent: number;
  dailyLossLimit: number; minPrice: number; maxPrice: number; minLiquidityUsd: number; maxSpread: number; slippage: number; scanIntervalSec: number;
};
export type Settings = {
  sports: Record<string, boolean>; marketTypes: Record<string, boolean>; hoursAhead: number; oddsApiRefreshMin: number; bot: BotSettings; activeAccountId?: string | null;
  oddsApiKeySet: boolean; oddsApiKeyMasked: string;
  assistant: { enabled: boolean; model: string }; anthropicKeySet: boolean; anthropicKeyMasked: string; assistantModels: { id: string; label: string }[];
};
export type Account = { id: string; name: string; wallet: string; hasKey: boolean; active: boolean; connected: boolean; createdAt: string };
export type BotStatus = { enabled: boolean; mode: 'sim' | 'real'; running: boolean; pausedReason: string | null; lastTick: number; open: number; closedCount: number; realized: number; todayPnl: number; roi: number; winRate: number | null };
export type BotPosition = {
  id: string; source: string; mode: string; gameId: string; gameTitle: string; league: string; startTime: number; tokenId: string; marketType: string; label: string; question: string;
  shares: number; entryPrice: number; cost: number; fees: number; fairAtEntry: number; edgeAtEntry: number; confidence: string; openedAt: number;
  bid?: number | null; value?: number | null; pnl?: number | null; pnlPct?: number | null; exitPrice?: number | null; proceeds?: number; closedAt?: number; reason?: string;
};
export type RealPosition = { assetId: string; conditionId: string; title: string; slug: string; outcome: string; size: number; avgPrice: number; cost: number; currentPrice: number; value: number; pnl: number; pnlPct: number; redeemable: boolean; icon: string; bid: number | null };
export type Portfolio = {
  mode: 'sim' | 'real'; bot: BotStatus;
  sim: { cash: number; startBudget: number; positions: BotPosition[]; equity: number; pnl: number; closed: BotPosition[] };
  real: { connected: boolean; canTrade: boolean; wallet: string | null; balance: number | null; positionsValue: number | null; positions: RealPosition[]; botPositions: BotPosition[]; closed: BotPosition[] };
} | null;
export type Activity = { ts: number; level: string; text: string; mode: string };
export type PredStats = {
  total: number; resolved: number; brierModel: number | null; brierMarket: number | null; logLossModel: number | null; logLossMarket: number | null;
  calibration: { from: number; to: number; n: number; rate: number | null; avg: number | null }[];
  recent: { gameTitle: string; label: string; fair: number; market: number; confidence: string; startTime: number; result: number | null }[];
};

type Bridge = { call: (m: string, a?: unknown) => Promise<{ ok: boolean; data?: any; error?: string }>; on: (h: (ch: string, d: any) => void) => () => void };
declare global { interface Window { lenin?: Bridge } }

const LOCAL = 'http://127.0.0.1:5174';

const httpBridge: Bridge = {
  call: async (method, args) => {
    try {
      const r = await fetch(`${LOCAL}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ method, args }) });
      return await r.json();
    } catch {
      return { ok: false, error: 'No se pudo conectar con el motor local (ejecuta: node server/local.mjs)' };
    }
  },
  on: handler => {
    let ws: WebSocket | null = null;
    let closed = false;
    const open = () => {
      ws = new WebSocket(`${LOCAL.replace('http', 'ws')}/events`);
      ws.onmessage = e => { try { const m = JSON.parse(e.data); handler(m.channel, m.data); } catch { /* ignorar */ } };
      ws.onclose = () => { if (!closed) setTimeout(open, 1500); };
    };
    open();
    return () => { closed = true; ws?.close(); };
  },
};

const bridge: Bridge = window.lenin ?? httpBridge;

export async function api<T = any>(method: string, args?: unknown): Promise<T> {
  const r = await bridge.call(method, args);
  if (!r.ok) throw new Error(r.error || 'Error desconocido');
  return r.data as T;
}

export const onPush = (h: (ch: string, d: any) => void) => bridge.on(h);

export type Preset = { id: string; label: string; text: string; values: Partial<BotSettings> };
export type Proposal = { changes: Partial<BotSettings>; reason: string };
export type ChatMsg = { role: 'user' | 'assistant'; text: string; proposals?: Proposal[]; error?: boolean };
