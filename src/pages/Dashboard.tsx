import { useMemo, useState } from 'react';
import { TrendingUp, TrendingDown, Power, Sparkles, Activity as ActIcon } from 'lucide-react';
import type { Nav } from '../App';
import { api, type Opp } from '../api';
import { useStore } from '../store';
import { Badge, Button, Card, Title, cents, pct, pp, usd, signedUsd, tone, when, countdown, confColor, timeAgo, Empty, LivePrice } from '../ui';
import { Sparkline } from '../components/Sparkline';
import BuyDialog from '../components/BuyDialog';

export default function Dashboard({ nav }: { nav: Nav }) {
  const { auth, accounts, portfolio, bot, settings, opps, activity, tops, catalog, toast, setBot } = useStore();
  const [buy, setBuy] = useState<Opp | null>(null);
  const active = accounts.find(a => a.active);
  const real = portfolio?.real;
  const sim = portfolio?.sim;
  const mode = settings?.bot.mode ?? 'sim';
  const budget = mode === 'real' ? settings?.bot.budgetReal : settings?.bot.budgetSim;
  const best = useMemo(() => opps.filter(o => o.action === 'comprar' || (o.action === 'vigilar' && o.confidence !== 'baja')).slice(0, 4), [opps]);
  const buys = opps.filter(o => o.action === 'comprar').slice(0, 4);
  const positions = mode === 'sim' ? sim?.positions ?? [] : real?.botPositions ?? [];
  const nearTp = positions.filter(p => (p.pnlPct ?? 0) > (settings?.bot.takeProfit ?? 0.25) * 0.6).slice(0, 3);
  const perf = bot?.roi ?? 0;

  const toggleBot = async () => {
    try { setBot(await api('bot.setEnabled', { enabled: !bot?.enabled })); } catch (e: any) { toast('error', e.message); }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-6">
      {/* Encabezado */}
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="card hero relative overflow-hidden px-7 py-6">
          <div className="font-display glow-text text-[34px] font-bold leading-tight">¡Hola, {auth.user?.username}! 🔮 Tu Analizador Polymarket</div>
          <div className="mt-1 text-lg text-white/70">Predicciones y trading automatizado en tiempo real</div>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <Badge color="violet">{catalog?.games.length ?? 0} partidos analizados</Badge>
            <Badge color={catalog?.odds.enabled ? 'green' : 'gray'}>{catalog?.odds.enabled ? `The Odds API activa · ${catalog.odds.remaining ?? '?'} créditos` : 'Cuotas externas: solo DraftKings (ESPN)'}</Badge>
            <Badge color={mode === 'real' ? 'red' : 'blue'}>Modo {mode === 'real' ? 'REAL' : 'simulación'}</Badge>
          </div>
        </div>
        <Card className="flex flex-col justify-center gap-2 px-5 py-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-white/60">Mi cuenta:</span>
            {active ? <span className="flex items-center gap-1.5 text-up">{active.name}<span className="h-2.5 w-2.5 rounded-full bg-up shadow-[0_0_10px_#4ade80]" /></span>
              : <button className="text-amber-300 hover:underline" onClick={() => nav.go('settings')}>Conectar cuenta →</button>}
          </div>
          <div className="flex justify-between"><span className="text-white/60">Saldo Polymarket:</span><b className="tnum">{real?.balance != null ? usd(real.balance) + ' pUSD' : active ? (active.hasKey ? '…' : 'solo lectura') : '—'}</b></div>
          <div className="flex justify-between"><span className="text-white/60">Presupuesto bot ({mode === 'real' ? 'real' : 'simulación'}):</span><b className="tnum">{usd(budget)}</b></div>
          {mode === 'sim' && <div className="flex justify-between"><span className="text-white/60">Capital simulado:</span><b className={`tnum ${tone(sim?.pnl)}`}>{usd(sim?.equity)} ({signedUsd(sim?.pnl)})</b></div>}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        {/* Predicciones destacadas */}
        <section>
          <Title sub="(Polymarket)" right={<button className="text-sm text-violet-300 hover:text-violet-200" onClick={() => nav.go('analysis')}>Ver todas →</button>}>Mejores oportunidades</Title>
          {best.length === 0 ? (
            <Card><Empty icon={<Sparkles size={28} />} title="Buscando ventajas…">El sistema compara cada mercado con las cuotas externas en tiempo real. Si no hay ventaja suficiente, la respuesta correcta es no operar.</Empty></Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {best.map(o => {
                const t = tops[o.tokenId];
                return (
                  <Card key={o.id} className="p-4" onClick={() => nav.openGame(o.gameId)}>
                    <div className="flex items-center gap-2 text-xs text-white/50">{o.emoji} {o.leagueName} · {when(o.startTime)}</div>
                    <div className="font-display mt-1 truncate text-lg leading-tight">{o.gameTitle}</div>
                    <div className="mt-1 flex items-center justify-between text-sm">
                      <span className="truncate text-up">{o.label}</span>
                      <span>Compra <LivePrice value={t?.ask ?? o.ask} className="font-semibold" /></span>
                    </div>
                    <Sparkline tokenId={o.tokenId} fair={o.fair} height={80} />
                    <div className="mt-2 rounded-lg border border-white/10 bg-black/20 px-3 py-1.5 text-center text-[13px]">
                      {o.action === 'comprar' ? 'Recomendación: Comprar' : 'Vigilar'} · Modelo {pct(o.fair, 0)} · <span className={(o.edgeNet ?? 0) > 0 ? 'text-up' : 'text-down'}>{pp(o.edgeNet)}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <Badge color={confColor(o.confidence)}>Confianza {o.confidence}</Badge>
                      <Button size="sm" onClick={() => setBuy(o)}>Comprar</Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        {/* Bot */}
        <section>
          <Title sub="(Polymarket API)">Bot de Trading Automatizado</Title>
          <div className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
            <Card className="p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className={`flex items-center gap-2 text-lg ${bot?.enabled ? 'text-up' : 'text-white/60'}`}>
                    <span className={`h-3 w-3 rounded-full ${bot?.enabled ? 'pulse-dot bg-up shadow-[0_0_10px_#4ade80]' : 'bg-red-400'}`} />
                    {bot?.enabled ? 'Bot Encendido / Activo' : 'Bot Apagado'}
                  </div>
                  {bot?.pausedReason && bot.enabled && <div className="mt-1 max-w-[240px] text-xs text-amber-300">{bot.pausedReason}</div>}
                </div>
                <Gauge value={perf} />
              </div>
              <div className="mt-4 space-y-2 border-t border-white/10 pt-4 text-[15px]">
                <Row k="Presupuesto máximo" v={usd(budget)} />
                <Row k="Riesgo (Kelly)" v={`${Math.round((settings?.bot.kellyFraction ?? 0) * 100)}% · ${(settings?.bot.kellyFraction ?? 0) <= 0.25 ? 'Moderado' : 'Agresivo'}`} />
                <Row k="Límite por operación" v={usd(settings?.bot.maxPerTrade)} />
                <Row k="P&L realizado" v={<span className={tone(bot?.realized)}>{signedUsd(bot?.realized)}</span>} />
              </div>
              <div className="mt-4 flex gap-2">
                <Button className="flex-1" variant={bot?.enabled ? 'ghost' : 'primary'} onClick={toggleBot}><Power size={16} />{bot?.enabled ? 'Apagar' : 'Encender'}</Button>
                <Button variant="outline" onClick={() => nav.go('bot')}>Configurar</Button>
              </div>
            </Card>
            <Card className="p-5 text-[14px]">
              <div className="text-white/50">Actividad reciente</div>
              <div className="mt-2 max-h-[150px] space-y-2 overflow-y-auto pr-1">
                {activity.length === 0 && <div className="text-white/35">Sin actividad todavía.</div>}
                {activity.slice(0, 6).map((a, i) => (
                  <div key={i} className="leading-snug"><span className={a.level === 'win' || a.level === 'buy' ? 'text-up' : a.level === 'loss' || a.level === 'error' ? 'text-down' : 'text-white/70'}>{a.text}</span> <span className="text-[11px] text-white/35">{timeAgo(a.ts)}</span></div>
                ))}
              </div>
              <div className="mt-3 border-t border-white/10 pt-3 text-white/50">Reglas rápidas</div>
              <div className="mt-1 space-y-0.5">
                <div>Comprar si ventaja neta ≥ <b>{pp(settings?.bot.minEdge, 0)}</b></div>
                <div>Vender si beneficio ≥ <b className="text-up">{pct(settings?.bot.takeProfit, 0)}</b></div>
                <div>Cortar pérdida en <b className="text-down">-{pct(settings?.bot.stopLoss, 0)}</b></div>
              </div>
            </Card>
          </div>
        </section>
      </div>

      {/* Portafolio y alertas */}
      <section>
        <Title>Portafolio y Oportunidades</Title>
        <Card className="grid gap-6 p-5 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <div className="mb-3 flex items-center justify-between"><div className="font-display text-lg">Mis apuestas activas <span className="text-sm text-white/40">({mode === 'sim' ? 'simulación' : 'bot real'})</span></div>
              <button className="text-sm text-violet-300" onClick={() => nav.go('portfolio')}>Portafolio →</button></div>
            {positions.length === 0 ? <div className="py-6 text-center text-sm text-white/40">No hay posiciones abiertas.</div> : (
              <div className="flex flex-wrap gap-3">
                {positions.slice(0, 6).map(p => (
                  <div key={p.id} className={`min-w-[150px] rounded-xl border px-3 py-2 ${(p.pnl ?? 0) >= 0 ? 'border-emerald-400/40' : 'border-red-400/40'}`}>
                    <div className="max-w-[170px] truncate text-xs text-white/55">{p.label}</div>
                    <div className={`font-display text-lg tnum ${tone(p.pnl)}`}>{signedUsd(p.pnl)} <span className="text-sm">({pct(p.pnlPct, 0)})</span></div>
                    <div className="text-[11px] text-white/40">entrada {cents(p.entryPrice)} · ahora {cents(p.bid)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="mb-3 font-display text-lg">Alertas de compra / venta</div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-violet-400/40 p-3">
                <div className="flex items-center gap-2 text-sm text-violet-200"><TrendingUp size={18} className="text-up" />Compras rápidas</div>
                {buys.length === 0 ? <div className="mt-2 text-xs text-white/40">Ninguna ahora</div> : buys.map(o => (
                  <button key={o.id} onClick={() => setBuy(o)} className="mt-2 block w-full truncate rounded-lg bg-white/5 px-2 py-1 text-left text-xs hover:bg-white/10">{o.label} · <span className="text-up">{pp(o.edgeNet)}</span></button>
                ))}
              </div>
              <div className="rounded-xl border border-fuchsia-400/40 p-3">
                <div className="flex items-center gap-2 text-sm text-fuchsia-200"><TrendingDown size={18} className="text-down" />Ventas rápidas</div>
                {nearTp.length === 0 ? <div className="mt-2 text-xs text-white/40">Ninguna cerca del objetivo</div> : nearTp.map(p => (
                  <div key={p.id} className="mt-2 truncate rounded-lg bg-white/5 px-2 py-1 text-xs">{p.label} · <span className="text-up">{pct(p.pnlPct, 0)}</span></div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      </section>

      {/* Próximos partidos */}
      <section>
        <Title right={<button className="text-sm text-violet-300" onClick={() => nav.go('markets')}>Explorar mercados →</button>}>Próximos partidos</Title>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {(catalog?.games ?? []).filter(g => !g.ended).slice(0, 8).map(g => {
            const ml = g.markets.find(m => m.type === 'moneyline');
            return (
              <Card key={g.id} className="p-3" onClick={() => nav.openGame(g.id)}>
                <div className="flex justify-between text-xs text-white/50"><span>{g.emoji} {g.leagueName}</span><span>{g.live ? <span className="text-red-300">EN VIVO {g.score}</span> : countdown(g.startTime)}</span></div>
                <div className="font-display mt-1 truncate">{g.title}</div>
                {ml && g.sport !== 'soccer' && (
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    {ml.outcomes.map((o, i) => (
                      <div key={o.tokenId} className="rounded-lg bg-white/5 px-2 py-1"><div className="truncate text-white/60">{o.name}</div><div className="flex justify-between"><LivePrice value={tops[o.tokenId]?.ask ?? o.top?.ask} /><span className="text-white/45">{pct(ml.fair?.p[i], 0)}</span></div></div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
          {!catalog?.games.length && <Card className="md:col-span-4"><Empty icon={<ActIcon size={26} />} title="Cargando partidos de Polymarket…" /></Card>}
        </div>
      </section>
      {buy && <BuyDialog opp={buy} onClose={() => setBuy(null)} />}
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between"><span className="text-white/70">{k}:</span><span className="tnum font-medium">{v}</span></div>;
}

function Gauge({ value }: { value: number }) {
  const v = Math.max(-1, Math.min(1, value));
  const angle = (v + 1) / 2; // 0..1
  const r = 46, cx = 60, cy = 58;
  const arc = (a: number) => { const t = Math.PI * (1 - a); return [cx + r * Math.cos(t), cy - r * Math.sin(t)]; };
  const [x, y] = arc(angle);
  return (
    <div className="text-center">
      <svg width="120" height="70" viewBox="0 0 120 70">
        <defs><linearGradient id="gg" x1="0" x2="1"><stop offset="0" stopColor="#7c3aed" /><stop offset="1" stopColor="#e879f9" /></linearGradient></defs>
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} stroke="rgba(255,255,255,.1)" strokeWidth="9" fill="none" strokeLinecap="round" />
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${x} ${y}`} stroke="url(#gg)" strokeWidth="9" fill="none" strokeLinecap="round" />
        <circle cx={x} cy={y} r="4" fill="#fff" />
      </svg>
      <div className={`-mt-6 font-display text-xl font-semibold ${tone(value)}`}>{value >= 0 ? '+' : ''}{(value * 100).toFixed(1)}%</div>
      <div className="text-xs text-white/50">Rendimiento</div>
    </div>
  );
}
