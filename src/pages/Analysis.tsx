import { useEffect, useState } from 'react';
import { Fragment } from 'react';
import { Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Line, ComposedChart } from 'recharts';
import type { Nav } from '../App';
import { api, type Opp, type PredStats } from '../api';
import { useStore } from '../store';
import { Badge, Button, Card, Title, cents, pct, pp, when, confColor, actionInfo, Empty, usd, LivePrice } from '../ui';
import BuyDialog from '../components/BuyDialog';

export default function Analysis({ nav }: { nav: Nav }) {
  const [tab, setTab] = useState<'opps' | 'model'>('opps');
  return (
    <div className="mx-auto max-w-[1500px]">
      <Title right={
        <div className="flex gap-1 rounded-xl bg-white/5 p-1 text-sm">
          {(['opps', 'model'] as const).map(t => <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3 py-1.5 ${tab === t ? 'bg-violet-600/60 text-white' : 'text-white/60'}`}>{t === 'opps' ? 'Oportunidades' : 'Rendimiento del modelo'}</button>)}
        </div>
      }>Análisis y Predicciones</Title>
      {tab === 'opps' ? <OppsTable nav={nav} /> : <ModelStats />}
    </div>
  );
}

function OppsTable({ nav }: { nav: Nav }) {
  const { opps, tops } = useStore();
  const [action, setAction] = useState('útiles');
  const [type, setType] = useState('all');
  const [buy, setBuy] = useState<Opp | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const list = opps.filter(o => (action === 'útiles' ? o.action === 'comprar' || o.action === 'vigilar' : action === 'all' ? true : o.action === action) && (type === 'all' || o.marketType === type));
  const counts = { comprar: opps.filter(o => o.action === 'comprar').length, vigilar: opps.filter(o => o.action === 'vigilar').length };

  return (
    <>
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3 text-sm">
        <span className="text-white/55">Mostrar:</span>
        {[['útiles', 'Comprar + Vigilar'], ['comprar', `Comprar (${counts.comprar})`], ['vigilar', `Vigilar (${counts.vigilar})`], ['all', 'Todo']].map(([k, l]) => (
          <button key={k} onClick={() => setAction(k)} className={`rounded-full border px-3 py-1 ${action === k ? 'border-fuchsia-400/60 bg-fuchsia-500/15' : 'border-white/10 text-white/60'}`}>{l}</button>
        ))}
        <select className="input ml-auto w-44" value={type} onChange={e => setType(e.target.value)}>
          <option value="all">Todos los mercados</option><option value="moneyline">Ganador</option><option value="spreads">Hándicap</option><option value="totals">Totales</option>
        </select>
      </Card>
      <div className="mb-3 text-xs text-white/45">Ventaja neta = probabilidad del modelo − (precio de compra + comisión taker). El bot solo compra cuando todas las condiciones se cumplen; si no, explica por qué.</div>
      {list.length === 0 ? <Card><Empty title="No hay oportunidades con ventaja ahora mismo">Es normal: Polymarket suele estar bien calibrado. El sistema prefiere no operar a operar sin ventaja.</Empty></Card> : (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-white/[0.03] text-left text-xs text-white/50">
              <tr><th className="px-4 py-2.5">Partido / resultado</th><th>Mercado</th><th className="text-right">Modelo</th><th className="text-right">Compra</th><th className="text-right">Ventaja neta</th><th className="text-right">ROI esp.</th><th className="text-right">Liquidez</th><th className="text-center">Confianza</th><th className="text-center">Señal</th><th /></tr>
            </thead>
            <tbody>
              {list.slice(0, 120).map(o => {
                const a = actionInfo(o.action);
                return (
                  <Fragment key={o.id}>
                    <tr className="cursor-pointer border-t border-white/5 hover:bg-white/[0.03]" onClick={() => setOpen(open === o.id ? null : o.id)}>
                      <td className="px-4 py-2.5"><div className="font-medium">{o.label}</div><div className="text-xs text-white/45">{o.emoji} {o.gameTitle} · {when(o.startTime)}</div></td>
                      <td className="text-white/70">{o.marketLabel}</td>
                      <td className="tnum text-right">{pct(o.fair)}</td>
                      <td className="text-right"><LivePrice value={tops[o.tokenId]?.ask ?? o.ask} /></td>
                      <td className={`tnum text-right font-semibold ${(o.edgeNet ?? 0) > 0 ? 'text-up' : 'text-down'}`}>{pp(o.edgeNet)}</td>
                      <td className={`tnum text-right ${(o.roi ?? 0) > 0 ? 'text-up' : 'text-down'}`}>{pct(o.roi)}</td>
                      <td className="tnum text-right text-white/60">{usd(o.depthUsd, 0)}</td>
                      <td className="text-center"><Badge color={confColor(o.confidence)}>{o.confidence ?? '—'}</Badge></td>
                      <td className="text-center"><Badge color={a.color}>{a.text}</Badge></td>
                      <td className="pr-3 text-right"><Button size="sm" variant="outline" onClick={() => setBuy(o)}>Comprar</Button></td>
                    </tr>
                    {open === o.id && (
                      <tr className="bg-black/20"><td colSpan={10} className="px-4 py-3 text-xs">
                        <div className="grid gap-4 md:grid-cols-3">
                          <div><div className="mb-1 text-white/50">Fuentes de probabilidad</div>{o.sources.map(s => <div key={s.name} className="flex justify-between"><span>{s.name}</span><span className="tnum">{pct(o.outcome === 'No' ? 1 - s.p : s.p)}</span></div>)}</div>
                          <div><div className="mb-1 text-white/50">Costos</div><div>Ask {cents(o.ask)} + comisión {cents(o.fee)} = {cents(o.ask != null && o.fee != null ? o.ask + o.fee : null)}</div><div>Spread {cents(o.spread)} · Kelly {pct(o.kelly)}</div></div>
                          <div><div className="mb-1 text-white/50">Condiciones</div>{o.reasons.length ? o.reasons.map(r => <div key={r} className="text-amber-200/90">• {r}</div>) : <div className="text-up">Cumple todas las reglas del bot</div>}
                            <button className="mt-2 text-violet-300" onClick={() => nav.openGame(o.gameId)}>Abrir partido →</button></div>
                        </div>
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      {buy && <BuyDialog opp={buy} onClose={() => setBuy(null)} />}
    </>
  );
}

function ModelStats() {
  const [s, setS] = useState<PredStats | null>(null);
  useEffect(() => { api<PredStats>('data.predictions').then(setS).catch(() => {}); }, []);
  if (!s) return <Card><Empty title="Cargando…" /></Card>;
  const better = s.brierModel != null && s.brierMarket != null ? s.brierModel < s.brierMarket : null;
  const cal = s.calibration.filter(b => b.n > 0).map(b => ({ name: `${Math.round(b.from * 100)}-${Math.round(b.to * 100)}%`, previsto: b.avg, real: b.rate, n: b.n }));
  return (
    <div className="space-y-4">
      <Card className="p-5 text-sm text-white/70">
        Al empezar cada partido, el sistema guarda la probabilidad del modelo y la del mercado. Cuando se resuelve, compara cuál acertó mejor con el <b>Brier score</b> (más bajo = mejor). Si el modelo no le gana al mercado con una muestra grande, sus "ventajas" no son reales.
      </Card>
      <div className="grid gap-4 md:grid-cols-4">
        <Card className="p-4"><div className="text-xs text-white/50">Predicciones registradas</div><div className="font-display text-3xl">{s.total}</div><div className="text-xs text-white/40">{s.resolved} resueltas</div></Card>
        <Card className="p-4"><div className="text-xs text-white/50">Brier modelo</div><div className="font-display text-3xl">{s.brierModel?.toFixed(4) ?? '—'}</div></Card>
        <Card className="p-4"><div className="text-xs text-white/50">Brier mercado (Polymarket)</div><div className="font-display text-3xl">{s.brierMarket?.toFixed(4) ?? '—'}</div></Card>
        <Card className="p-4"><div className="text-xs text-white/50">Veredicto</div><div className={`font-display text-xl ${better == null ? 'text-white/60' : better ? 'text-up' : 'text-down'}`}>{s.resolved < 30 ? 'Muestra insuficiente' : better ? 'El modelo supera al mercado' : 'El mercado es mejor'}</div><div className="text-xs text-white/40">{s.resolved < 30 ? `Faltan ${30 - s.resolved} partidos resueltos para un primer juicio` : ''}</div></Card>
      </div>
      <Card className="p-5">
        <div className="mb-2 font-display text-lg">Calibración</div>
        <div className="mb-3 text-xs text-white/45">Si el modelo dice 70%, debería acertar ~70% de las veces.</div>
        {cal.length === 0 ? <Empty title="Aún no hay partidos resueltos">Deja la app abierta durante los partidos; los datos se acumulan solos.</Empty> : (
          <div className="h-64"><ResponsiveContainer><ComposedChart data={cal}><CartesianGrid stroke="rgba(255,255,255,.06)" /><XAxis dataKey="name" stroke="rgba(255,255,255,.4)" fontSize={11} /><YAxis domain={[0, 1]} tickFormatter={v => `${v * 100}%`} stroke="rgba(255,255,255,.4)" fontSize={11} /><Tooltip contentStyle={{ background: '#1a0e2e', border: '1px solid rgba(168,85,247,.3)' }} formatter={(v: any) => `${(Number(v) * 100).toFixed(1)}%`} /><Bar dataKey="real" fill="#a855f7" name="Acierto real" /><Line dataKey="previsto" stroke="#4ade80" name="Previsto" /></ComposedChart></ResponsiveContainer></div>
        )}
      </Card>
      {s.recent.length > 0 && (
        <Card className="overflow-hidden">
          <table className="w-full text-sm"><thead className="bg-white/[0.03] text-left text-xs text-white/50"><tr><th className="px-4 py-2">Partido</th><th>Resultado</th><th className="text-right">Modelo</th><th className="text-right">Mercado</th><th className="text-center">Confianza</th><th className="pr-4 text-right">¿Ocurrió?</th></tr></thead>
            <tbody>{s.recent.map((r, i) => <tr key={i} className="border-t border-white/5"><td className="px-4 py-2">{r.gameTitle}</td><td>{r.label}</td><td className="text-right tnum">{pct(r.fair)}</td><td className="text-right tnum">{pct(r.market)}</td><td className="text-center"><Badge color={confColor(r.confidence)}>{r.confidence}</Badge></td><td className="pr-4 text-right">{r.result == null ? <span className="text-white/40">pendiente</span> : r.result === 1 ? <span className="text-up">Sí</span> : r.result === 0 ? <span className="text-down">No</span> : '50/50'}</td></tr>)}</tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
