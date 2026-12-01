import { useState } from 'react';
import { Gauge, BarChart3, Bot, LineChart, Briefcase, Settings as Cog, LogOut, Wifi, WifiOff, MessageCircle } from 'lucide-react';
import { useStore } from './store';
import { api } from './api';
import { Spinner } from './ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Markets from './pages/Markets';
import Analysis from './pages/Analysis';
import BotPage from './pages/BotPage';
import PortfolioPage from './pages/PortfolioPage';
import SettingsPage from './pages/SettingsPage';
import AssistantPage from './pages/AssistantPage';
import GameModal from './components/GameModal';

export type Page = 'dashboard' | 'markets' | 'analysis' | 'bot' | 'portfolio' | 'assistant' | 'settings';

const NAV: { id: Page; label: string; icon: typeof Gauge }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Gauge },
  { id: 'markets', label: 'Mercado Polymarket', icon: BarChart3 },
  { id: 'bot', label: 'Bot Automatizado', icon: Bot },
  { id: 'analysis', label: 'Análisis y Predicciones', icon: LineChart },
  { id: 'portfolio', label: 'Mi Portafolio', icon: Briefcase },
  { id: 'assistant', label: 'Asistente', icon: MessageCircle },
  { id: 'settings', label: 'Ajustes', icon: Cog },
];

export default function App() {
  const { auth, setAuth, feed, toasts, bot } = useStore();
  const [page, setPage] = useState<Page>('dashboard');
  const [gameId, setGameId] = useState<string | null>(null);

  if (auth.loading) return <div className="flex h-full items-center justify-center"><Spinner size={32} /></div>;
  if (!auth.user) return <><Login /><Toasts toasts={toasts} /></>;

  const logout = async () => { await api('auth.logout'); setAuth({ loading: false, hasUsers: true, user: null }); };
  const nav = { go: setPage, openGame: setGameId };

  return (
    <div className="flex h-full">
      <aside className="flex w-[270px] shrink-0 flex-col border-r border-violet-500/15 bg-ink-950/60 px-4 py-5">
        <img src="./assets/logo.png" alt="LENIN" className="mx-auto mb-6 w-48 drop-shadow-[0_0_25px_rgba(168,85,247,0.55)]" />
        <nav className="space-y-1.5">
          {NAV.map(n => (
            <button key={n.id} onClick={() => setPage(n.id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px] transition ${page === n.id ? 'bg-gradient-to-r from-violet-600/40 to-fuchsia-600/20 text-white shadow-[inset_0_0_0_1px_rgba(192,132,252,.35)]' : 'text-white/65 hover:bg-white/5 hover:text-white'}`}>
              <n.icon size={19} />
              <span className="font-display">{n.label}</span>
              {n.id === 'bot' && bot?.enabled && <span className="pulse-dot ml-auto h-2 w-2 rounded-full bg-up" />}
            </button>
          ))}
        </nav>
        <div className="mt-auto space-y-2">
          <div className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-xs text-white/60">
            {feed === 'en vivo' ? <Wifi size={14} className="text-up" /> : <WifiOff size={14} className="text-amber-300" />}
            Precios: <span className={feed === 'en vivo' ? 'text-up' : 'text-amber-300'}>{feed}</span>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-violet-500/20 bg-ink-800/70 px-3 py-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-600 font-display font-bold">{auth.user.username[0]?.toUpperCase()}</div>
            <div className="min-w-0 text-sm"><div className="truncate font-medium">{auth.user.username}</div><div className="text-xs text-white/45">Sesión iniciada</div></div>
          </div>
          <button onClick={logout} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-white/55 hover:bg-white/5 hover:text-white"><LogOut size={16} /> Cerrar sesión</button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto px-7 py-6">
        {page === 'dashboard' && <Dashboard nav={nav} />}
        {page === 'markets' && <Markets nav={nav} />}
        {page === 'analysis' && <Analysis nav={nav} />}
        {page === 'bot' && <BotPage nav={nav} />}
        {page === 'portfolio' && <PortfolioPage nav={nav} />}
        {page === 'assistant' && <AssistantPage nav={nav} />}
        {page === 'settings' && <SettingsPage />}
      </main>
      {gameId && <GameModal id={gameId} onClose={() => setGameId(null)} />}
      <Toasts toasts={toasts} />
    </div>
  );
}

export type Nav = { go: (p: Page) => void; openGame: (id: string) => void };

function Toasts({ toasts }: { toasts: { id: number; type: string; text: string }[] }) {
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[60] flex w-[380px] flex-col gap-2">
      {toasts.map(t => (
        <div key={t.id} className={`card pointer-events-auto px-4 py-3 text-sm ${t.type === 'error' ? 'border-red-400/40' : t.type === 'ok' ? 'border-emerald-400/40' : ''}`}>{t.text}</div>
      ))}
    </div>
  );
}
