// Estado global de la interfaz, alimentado en tiempo real por los avisos del motor.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, onPush, type Account, type Activity, type BotStatus, type Catalog, type Opp, type Portfolio, type Settings, type Top } from './api';

type Toast = { id: number; type: 'ok' | 'error' | 'info'; text: string };
type Auth = { loading: boolean; hasUsers: boolean; user: { username: string } | null };

type Ctx = {
  auth: Auth;
  setAuth: (a: Auth) => void;
  catalog: Catalog | null;
  tops: Record<string, Top>;
  opps: Opp[];
  portfolio: Portfolio;
  bot: BotStatus | null;
  activity: Activity[];
  settings: Settings | null;
  setSettings: (s: Settings) => void;
  accounts: Account[];
  setAccounts: (a: Account[]) => void;
  feed: string;
  geo: { blocked?: boolean; country?: string; error?: string } | null;
  toasts: Toast[];
  toast: (type: Toast['type'], text: string) => void;
  loadAll: () => Promise<void>;
  setPortfolio: (p: Portfolio) => void;
  setBot: (b: BotStatus) => void;
};

const C = createContext<Ctx>(null as unknown as Ctx);
export const useStore = () => useContext(C);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<Auth>({ loading: true, hasUsers: false, user: null });
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [tops, setTops] = useState<Record<string, Top>>({});
  const [opps, setOpps] = useState<Opp[]>([]);
  const [portfolio, setPortfolio] = useState<Portfolio>(null);
  const [bot, setBot] = useState<BotStatus | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [feed, setFeed] = useState('desconectado');
  const [geo, setGeo] = useState<Ctx['geo']>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const tid = useRef(0);

  const toast = useCallback((type: Toast['type'], text: string) => {
    const id = ++tid.current;
    setToasts(t => [...t.slice(-4), { id, type, text }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), type === 'error' ? 8000 : 4500);
  }, []);

  const loadAll = useCallback(async () => {
    const [cat, op, pf, st, act, se, acc, src] = await Promise.all([
      api<Catalog>('data.catalog'), api<Opp[]>('data.opportunities'), api<Portfolio>('data.portfolio'), api<BotStatus>('bot.status'),
      api<Activity[]>('data.activity', { limit: 200 }), api<Settings>('settings.get'), api<Account[]>('accounts.list'), api<any>('data.sources'),
    ]);
    setCatalog(cat); setOpps(op); setPortfolio(pf); setBot(st); setActivity(act); setSettings(se); setAccounts(acc);
    setFeed(src.feed.status); setGeo(src.geo);
    const t: Record<string, Top> = {};
    for (const g of cat.games) for (const m of g.markets) for (const o of m.outcomes) t[o.tokenId] = o.top;
    setTops(t);
  }, []);

  useEffect(() => {
    // Reintenta hasta que el motor responda (puede tardar unos segundos en arrancar).
    let stop = false;
    const check = () => api<{ hasUsers: boolean; user: { username: string } | null }>('auth.status')
      .then(s => !stop && setAuth({ loading: false, ...s }))
      .catch(() => { if (!stop) setTimeout(check, 1500); });
    check();
    const off = onPush((ch, d) => {
      switch (ch) {
        case 'tops': setTops(t => ({ ...t, ...d })); break;
        case 'opps': setOpps(d); break;
        case 'catalog': setCatalog(d); setTops(t => { const n = { ...t }; for (const g of d.games) for (const m of g.markets) for (const o of m.outcomes) if (!n[o.tokenId] && o.top) n[o.tokenId] = o.top; return n; }); break;
        case 'portfolio': if (d) setPortfolio(d); break;
        case 'bot': setBot(d); break;
        case 'activity': setActivity(a => [d, ...a].slice(0, 300)); if (['buy', 'win', 'loss', 'error'].includes(d.level)) toast(d.level === 'error' || d.level === 'loss' ? 'error' : 'ok', d.text); break;
        case 'feed': setFeed(d.status); break;
        case 'geo': setGeo(d); break;
        case 'score': setCatalog(c => (c ? { ...c, games: c.games.map(g => (g.id === d.gameId ? { ...g, ...d, id: g.id } : g)) } : c)); break;
        case 'toast': toast(d.type === 'error' ? 'error' : 'info', d.text); break;
      }
    });
    return () => { stop = true; off(); };
  }, [toast]);

  useEffect(() => { if (auth.user) loadAll().catch(e => toast('error', e.message)); }, [auth.user, loadAll, toast]);

  const value = useMemo<Ctx>(() => ({ auth, setAuth, catalog, tops, opps, portfolio, bot, activity, settings, setSettings, accounts, setAccounts, feed, geo, toasts, toast, loadAll, setPortfolio, setBot }),
    [auth, catalog, tops, opps, portfolio, bot, activity, settings, accounts, feed, geo, toasts, toast, loadAll]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
