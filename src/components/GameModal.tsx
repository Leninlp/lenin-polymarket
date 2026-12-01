import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Info } from 'lucide-react';
import { api, type Game, type Opp } from '../api';
import { useStore } from '../store';
import { Badge, Button, Modal, Spinner, cents, pct, pp, when, countdown, confColor, actionInfo, LivePrice, usd } from '../ui';
import { Sparkline } from './Sparkline';
import BuyDialog from './BuyDialog';

const TYPE = { moneyline: 'Ganador', spreads: 'Hándicap', totals: 'Totales' } as const;

export default function GameModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { tops, opps, toast } = useStore();
  const [game, setGame] = useState<Game | null>(null);
  const [sel, setSel] = useState<{ m: number; o: number }>({ m: 0, o: 0 });
  const [buy, setBuy] = useState<Opp | null>(null);
  const [showRules, setShowRules] = useState(false);

  const cb = useRef({ onClose, toast });
  cb.current = { onClose, toast };
  useEffect(() => {
    let alive = true;
    const load = () => api<Game>('data.game', { id }).then(g => alive && setGame(g)).catch(e => { if (!alive) return; cb.current.toast('error', e.message); cb.current.onClose(); });
    load();
    const t = setInterval(load, 3000); // profundidad del libro
    return () => { alive = false; clearInterval(t); };
  }, [id]);

  const oppBy = useMemo(() => new Map(opps.filter(o => o.gameId === id).map(o => [o.tokenId, o])), [opps, id]);

  if (!game) return <Modal open onClose={onClose} title="Cargando…"><div className="flex justify-center p-10"><Spinner size={28} /></div></Modal>;
  const market = game.markets[sel.m];
  const outcome = market?.outcomes[sel.o];
  const opp = outcome ? oppBy.get(outcome.tokenId) || game.opps?.find(o => o.tokenId === outcome.tokenId) : undefined;
  const top = outcome ? tops[outcome.tokenId] ?? outcome.top : null;

  return (
    <Modal open onClose={onClose} width="max-w-6xl" title={
      <div>
        <div className="flex items-center gap-2 text-sm font-normal text-white/55">{game.emoji} {game.leagueName} · {when(game.startTime)} · {countdown(game.startTime)}
          {game.live && <Badge color="red"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-red-400" />EN VIVO {game.score} {game.period}</Badge>}
        </div>
        <div className="mt-1 text-2xl">{game.title}</div>
      </div>
    }>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-white/50">Fuentes:</span>
        {game.sources.length ? game.sources.map(s => <Badge key={s} color="violet">{s}</Badge>) : <Badge color="gray">Sin fuente externa emparejada</Badge>}
        {game.espn && <span className="text-white/40">Récords: {game.espn.home.name} {game.espn.home.record} · {game.espn.away.name} {game.espn.away.record}</span>}
        <button className="ml-auto inline-flex items-center gap-1 text-violet-300 hover:text-violet-200" onClick={() => api('app.openExternal', { url: `https://polymarket.com/event/${game.slug}` })}>Ver en Polymarket <ExternalLink size={13} /></button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        <div className="space-y-3">
          {game.markets.map((m, mi) => (
            <div key={m.id} className={`rounded-xl border p-3 ${mi === sel.m ? 'border-violet-400/50 bg-violet-500/5' : 'border-white/10 bg-white/[0.02]'}`}>
              <div className="mb-2 flex items-center gap-2 text-sm">
                <span className="font-display font-semibold">{TYPE[m.type]}</span>
                <span className="truncate text-white/50">{m.question}</span>
                {m.fair && <Badge color={confColor(m.fair.confidence)} className="ml-auto">conf. {m.fair.confidence}</Badge>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {m.outcomes.map((o, oi) => {
                  const t = tops[o.tokenId] ?? o.top;
                  const op = oppBy.get(o.tokenId);
                  const a = op ? actionInfo(op.action) : null;
                  return (
                    <button key={o.tokenId} onClick={() => setSel({ m: mi, o: oi })}
                      className={`rounded-lg border px-3 py-2 text-left transition ${mi === sel.m && oi === sel.o ? 'border-fuchsia-400/60 bg-fuchsia-500/10' : 'border-white/10 hover:border-violet-400/40'}`}>
                      <div className="flex items-center justify-between gap-2"><span className="truncate font-medium">{o.label}</span>{a && <Badge color={a.color}>{a.text}</Badge>}</div>
                      <div className="mt-1 flex items-center gap-3 text-xs text-white/60">
                        <span>Compra <LivePrice value={t?.ask} className="text-white" /></span>
                        <span>Venta <LivePrice value={t?.bid} className="text-white/80" /></span>
                        <span className="ml-auto">Modelo <b className="text-white">{pct(m.fair?.p[oi])}</b></span>
                      </div>
                      {op?.edgeNet != null && <div className={`mt-0.5 text-right text-xs ${op.edgeNet > 0 ? 'text-up' : 'text-down'}`}>{pp(op.edgeNet)} neto</div>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {outcome && (
          <div className="space-y-4">
            <div>
              <div className="mb-1 flex items-center justify-between"><div className="font-display text-lg">{outcome.label}</div>
                <Button size="sm" onClick={() => opp && setBuy(opp)} disabled={!opp || !top?.ask}>Comprar</Button></div>
              <Sparkline tokenId={outcome.tokenId} fair={market.fair?.p[sel.o]} axes height={170} />
            </div>
            {opp && (
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded-lg bg-white/5 p-2"><div className="text-white/50">Modelo</div><div className="font-display text-lg">{pct(opp.fair)}</div></div>
                <div className="rounded-lg bg-white/5 p-2"><div className="text-white/50">Ask + comisión</div><div className="font-display text-lg">{cents(opp.ask != null && opp.fee != null ? opp.ask + opp.fee : null)}</div></div>
                <div className="rounded-lg bg-white/5 p-2"><div className="text-white/50">Ventaja neta</div><div className={`font-display text-lg ${(opp.edgeNet ?? 0) > 0 ? 'text-up' : 'text-down'}`}>{pp(opp.edgeNet)}</div></div>
                <div className="rounded-lg bg-white/5 p-2"><div className="text-white/50">ROI esperado</div><div className={`font-display text-lg ${(opp.roi ?? 0) > 0 ? 'text-up' : 'text-down'}`}>{pct(opp.roi)}</div></div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <BookSide title="Compradores (bid)" levels={outcome.book?.bids ?? []} color="text-up" />
              <BookSide title="Vendedores (ask)" levels={outcome.book?.asks ?? []} color="text-down" />
            </div>
            {market.fair && (
              <div className="rounded-xl border border-white/10 p-3 text-sm">
                <div className="mb-2 font-display">¿De dónde sale la probabilidad?</div>
                {market.fair.sources.map(s => (
                  <div key={s.name} className="flex justify-between text-white/70"><span>{s.name} <span className="text-white/35">(peso {s.w})</span></span><span className="tnum">{pct(sel.o === 0 ? s.p : 1 - s.p)}</span></div>
                ))}
                {market.fair.disagreement != null && <div className="mt-1 text-xs text-white/40">Diferencia entre fuentes: {pp(market.fair.disagreement)}</div>}
              </div>
            )}
            {opp && opp.reasons.length > 0 && (
              <div className="rounded-xl border border-amber-400/25 bg-amber-500/5 p-3 text-xs text-amber-100/90">
                <div className="mb-1 font-semibold">Por qué el bot no compraría ahora:</div>
                <ul className="list-inside list-disc space-y-0.5">{opp.reasons.map(r => <li key={r}>{r}</li>)}</ul>
              </div>
            )}
            <button className="inline-flex items-center gap-1 text-xs text-violet-300" onClick={() => setShowRules(!showRules)}><Info size={13} /> {showRules ? 'Ocultar' : 'Ver'} reglas oficiales de resolución</button>
            {showRules && <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg bg-black/30 p-3 text-xs text-white/60">{market.description || 'Sin descripción'}{market.resolutionSource && `\n\nFuente: ${market.resolutionSource}`}\n\nComisión taker: {(market.feeRate * 100).toFixed(1)}% · Liquidez {usd(market.liquidity, 0)} · Volumen {usd(market.volume, 0)}</div>}
          </div>
        )}
      </div>
      {buy && <BuyDialog opp={buy} onClose={() => setBuy(null)} />}
    </Modal>
  );
}

const compact = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : n.toFixed(0));

function BookSide({ title, levels, color }: { title: string; levels: { price: number; size: number }[]; color: string }) {
  const max = Math.max(1, ...levels.map(l => l.size));
  return (
    <div className="rounded-xl border border-white/10 p-2 text-xs">
      <div className="mb-1 text-white/50">{title}</div>
      {levels.length === 0 && <div className="py-2 text-center text-white/30">Vacío</div>}
      {levels.map(l => (
        <div key={l.price} className="relative flex justify-between px-1 py-0.5 tnum">
          <div className={`absolute inset-y-0 right-0 rounded ${color === 'text-up' ? 'bg-emerald-500/10' : 'bg-red-500/10'}`} style={{ width: `${(l.size / max) * 100}%` }} />
          <span className={`relative ${color}`}>{cents(l.price)}</span><span className="relative text-white/60">{compact(l.size)}</span>
        </div>
      ))}
    </div>
  );
}
