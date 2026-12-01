import { useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type { Nav } from '../App';
import { api } from '../api';
import { useStore } from '../store';
import { Badge, Button, Card, Title, pct, pp, when, countdown, LivePrice, Empty, Spinner, timeAgo, actionInfo } from '../ui';

const LEAGUES: [string, string][] = [['all', 'Todos'], ['nba', '🏀 NBA'], ['nfl', '🏈 NFL'], ['epl', '⚽ Premier'], ['lal', '⚽ LaLiga'], ['ucl', '⚽ Champions'], ['sea', '⚽ Serie A'], ['bun', '⚽ Bundesliga'], ['fl1', '⚽ Ligue 1'], ['mls', '⚽ MLS'], ['atp', '🎾 ATP']];

export default function Markets({ nav }: { nav: Nav }) {
  const { catalog, tops, opps, toast } = useStore();
  const [league, setLeague] = useState('all');
  const [q, setQ] = useState('');
  const [onlyEdge, setOnlyEdge] = useState(false);
  const [busy, setBusy] = useState(false);

  const bestByGame = useMemo(() => {
    const m = new Map<string, (typeof opps)[number]>();
    for (const o of opps) if ((o.edgeNet ?? -1) > 0 && !o.started && !m.has(o.gameId)) m.set(o.gameId, o);
    return m;
  }, [opps]);

  const games = (catalog?.games ?? []).filter(g => (league === 'all' || g.league === league) && (!q || g.title.toLowerCase().includes(q.toLowerCase())) && (!onlyEdge || bestByGame.has(g.id)) && !g.ended);
  const counts = useMemo(() => { const c: Record<string, number> = {}; for (const g of catalog?.games ?? []) c[g.league] = (c[g.league] || 0) + 1; return c; }, [catalog]);

  const refresh = async () => { setBusy(true); try { await api('data.refresh'); } catch (e: any) { toast('error', e.message); } finally { setBusy(false); } };

  return (
    <div className="mx-auto max-w-[1500px]">
      <Title sub={catalog ? `· actualizado ${timeAgo(catalog.updatedAt)}` : ''} right={<Button variant="ghost" size="sm" onClick={refresh} disabled={busy}>{busy ? <Spinner size={14} /> : <RefreshCw size={14} />} Actualizar</Button>}>Mercado Polymarket</Title>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {LEAGUES.map(([k, label]) => (
          <button key={k} onClick={() => setLeague(k)} className={`rounded-full border px-3 py-1 text-sm transition ${league === k ? 'border-fuchsia-400/60 bg-fuchsia-500/15 text-white' : 'border-white/10 text-white/60 hover:text-white'}`}>
            {label}{k !== 'all' && counts[k] ? <span className="ml-1 text-white/40">{counts[k]}</span> : null}
          </button>
        ))}
        <div className="relative ml-auto w-64"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" /><input className="input pl-9" placeholder="Buscar equipo o jugador" value={q} onChange={e => setQ(e.target.value)} /></div>
        <label className="flex items-center gap-2 text-sm text-white/65"><input type="checkbox" checked={onlyEdge} onChange={e => setOnlyEdge(e.target.checked)} /> Solo con ventaja</label>
      </div>

      {!catalog ? <Card><Empty title="Cargando mercados…" /></Card> : games.length === 0 ? (
        <Card><Empty title="No hay partidos con esos filtros">Prueba otra liga o amplía la ventana de horas en Ajustes. Algunas ligas no juegan todos los días.</Empty></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {games.map(g => {
            const ml = g.markets.filter(m => m.type === 'moneyline');
            const best = bestByGame.get(g.id);
            const started = g.live || Date.now() >= g.startTime;
            return (
              <Card key={g.id} className="p-4" onClick={() => nav.openGame(g.id)}>
                <div className="flex items-center justify-between text-xs text-white/50">
                  <span>{g.emoji} {g.leagueName} · {when(g.startTime)}</span>
                  {g.live ? <Badge color="red"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-red-400" />EN VIVO {g.score ?? ''}</Badge> : <span>{countdown(g.startTime)}</span>}
                </div>
                <div className="font-display mt-1 truncate text-lg">{g.title}</div>
                <div className={`mt-2 space-y-1.5 ${started ? '[&_.fair]:opacity-40' : ''}`} title={started ? 'La probabilidad del modelo es pre-partido; ya no aplica en vivo' : undefined}>
                  {g.sport === 'soccer'
                    ? ml.map(m => { const o = m.outcomes[0]; return <OutRow key={m.id} label={o.label.replace(': Sí', '')} ask={tops[o.tokenId]?.ask ?? o.top?.ask} bid={tops[o.tokenId]?.bid ?? o.top?.bid} fair={m.fair?.p[0]} />; })
                    : ml[0]?.outcomes.map((o, i) => <OutRow key={o.tokenId} label={o.label} ask={tops[o.tokenId]?.ask ?? o.top?.ask} bid={tops[o.tokenId]?.bid ?? o.top?.bid} fair={ml[0].fair?.p[i]} />)}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge color="gray">{g.markets.length} mercados</Badge>
                  {g.sources.length ? <Badge color="violet">{g.sources.filter(s => !s.startsWith('Modelo')).length ? g.sources.filter(s => !s.startsWith('Modelo')).join(' · ') : 'Solo modelo récord'}</Badge> : <Badge color="gray">sin cuotas externas</Badge>}
                  {best && <Badge color={actionInfo(best.action).color} className="ml-auto">{best.label} {pp(best.edgeNet)}</Badge>}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function OutRow({ label, ask, bid, fair }: { label: string; ask?: number | null; bid?: number | null; fair?: number }) {
  const edge = fair != null && ask != null ? fair - ask : null;
  return (
    <div className="grid grid-cols-[1fr_64px_64px_64px] items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-sm">
      <span className="truncate">{label}</span>
      <span className="text-right text-xs text-white/50">venta <LivePrice value={bid} className="text-white/70" /></span>
      <span className="text-right font-semibold"><LivePrice value={ask} /></span>
      <span className={`fair text-right text-xs ${edge == null ? 'text-white/35' : edge > 0 ? 'text-up' : 'text-white/55'}`}>{fair != null ? pct(fair, 0) : '—'}</span>
    </div>
  );
}
