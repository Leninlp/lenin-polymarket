import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Nav } from '../App';
import { api, type BotPosition } from '../api';
import { useStore } from '../store';
import { Badge, Button, Card, Empty, Title, cents, pct, signedUsd, tone, usd, when, Spinner } from '../ui';

export default function PortfolioPage({ nav }: { nav: Nav }) {
  const { portfolio, settings, toast, setPortfolio, accounts } = useStore();
  const [tab, setTab] = useState<'sim' | 'real'>(settings?.bot.mode ?? 'sim');
  const [busy, setBusy] = useState<string | null>(null);
  if (!portfolio) return null;
  const { sim, real } = portfolio;
  const active = accounts.find(a => a.active);

  const sell = async (p: BotPosition) => {
    if (p.mode === 'real' && !confirm(`¿Vender REAL ${p.shares.toFixed(2)} acciones de «${p.label}» a precio de mercado?`)) return;
    setBusy(p.id);
    try { await api('trade.sell', { positionId: p.id, mode: p.mode }); toast('ok', 'Venta ejecutada'); } catch (e: any) { toast('error', e.message); } finally { setBusy(null); }
  };
  const sellExternal = async (assetId: string, shares: number, title: string) => {
    if (!confirm(`¿Vender REAL ${shares.toFixed(2)} acciones de «${title}» a precio de mercado?`)) return;
    setBusy(assetId);
    try { await api('trade.sellExternal', { assetId, shares }); toast('ok', 'Venta ejecutada'); } catch (e: any) { toast('error', e.message); } finally { setBusy(null); }
  };
  const refresh = async () => { setBusy('r'); try { setPortfolio(await api('data.refreshAccount')); } catch (e: any) { toast('error', e.message); } finally { setBusy(null); } };

  const closed = tab === 'sim' ? sim.closed : real.closed;
  const realized = closed.reduce((a, p) => a + (p.pnl ?? 0), 0);

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <Title right={
        <div className="flex items-center gap-2">
          <div className="flex gap-1 rounded-xl bg-white/5 p-1 text-sm">
            <button onClick={() => setTab('sim')} className={`rounded-lg px-3 py-1.5 ${tab === 'sim' ? 'bg-sky-600/50' : 'text-white/60'}`}>🧪 Simulación</button>
            <button onClick={() => setTab('real')} className={`rounded-lg px-3 py-1.5 ${tab === 'real' ? 'bg-red-600/50' : 'text-white/60'}`}>💰 Cuenta real</button>
          </div>
          {tab === 'real' && <Button size="sm" variant="ghost" onClick={refresh} disabled={busy === 'r'}>{busy === 'r' ? <Spinner size={14} /> : <RefreshCw size={14} />}</Button>}
        </div>
      }>Mi Portafolio</Title>

      {tab === 'sim' ? (
        <div className="grid gap-4 md:grid-cols-4">
          <Card className="p-4"><div className="text-xs text-white/50">Capital total</div><div className="font-display text-3xl">{usd(sim.equity)}</div><div className="text-xs text-white/40">inicial {usd(sim.startBudget)}</div></Card>
          <Card className="p-4"><div className="text-xs text-white/50">Efectivo disponible</div><div className="font-display text-3xl">{usd(sim.cash)}</div></Card>
          <Card className="p-4"><div className="text-xs text-white/50">Resultado total</div><div className={`font-display text-3xl ${tone(sim.pnl)}`}>{signedUsd(sim.pnl)}</div><div className={`text-xs ${tone(sim.pnl)}`}>{pct(sim.startBudget ? sim.pnl / sim.startBudget : 0)}</div></Card>
          <Card className="p-4"><div className="text-xs text-white/50">P&L realizado</div><div className={`font-display text-3xl ${tone(realized)}`}>{signedUsd(realized)}</div><div className="text-xs text-white/40">{closed.length} operaciones cerradas</div></Card>
        </div>
      ) : !real.connected ? (
        <Card><Empty title="No hay cuenta de Polymarket conectada"><Button className="mt-3" onClick={() => nav.go('settings')}>Conectar cuenta</Button></Empty></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-4">
          <Card className="p-4"><div className="text-xs text-white/50">Saldo disponible (pUSD)</div><div className="font-display text-3xl">{real.balance != null ? usd(real.balance) : real.canTrade ? '…' : 'solo lectura'}</div><div className="truncate text-xs text-white/40">{active?.name} · {real.wallet?.slice(0, 8)}…{real.wallet?.slice(-4)}</div></Card>
          <Card className="p-4"><div className="text-xs text-white/50">Valor en posiciones</div><div className="font-display text-3xl">{usd(real.positionsValue ?? real.positions.reduce((a, p) => a + p.value, 0))}</div></Card>
          <Card className="p-4"><div className="text-xs text-white/50">P&L no realizado</div><div className={`font-display text-3xl ${tone(real.positions.reduce((a, p) => a + p.pnl, 0))}`}>{signedUsd(real.positions.reduce((a, p) => a + p.pnl, 0))}</div></Card>
          <Card className="p-4"><div className="text-xs text-white/50">P&L realizado por el bot</div><div className={`font-display text-3xl ${tone(realized)}`}>{signedUsd(realized)}</div></Card>
        </div>
      )}

      {/* Posiciones abiertas del bot */}
      <Card className="overflow-hidden">
        <div className="px-5 pt-4 font-display text-lg">Posiciones abiertas {tab === 'sim' ? '(simulación)' : 'gestionadas por el bot'}</div>
        <PositionsTable rows={tab === 'sim' ? sim.positions : real.botPositions} onSell={sell} busy={busy} />
      </Card>

      {tab === 'real' && real.connected && (
        <Card className="overflow-hidden">
          <div className="px-5 pt-4 font-display text-lg">Todas las posiciones de la cuenta <span className="text-sm text-white/40">(incluye las compradas en la web)</span></div>
          {real.positions.length === 0 ? <Empty title="Sin posiciones abiertas" /> : (
            <table className="mt-2 w-full text-sm">
              <thead className="bg-white/[0.03] text-left text-xs text-white/50"><tr><th className="px-5 py-2">Mercado</th><th>Resultado</th><th className="text-right">Acciones</th><th className="text-right">Precio medio</th><th className="text-right">Actual</th><th className="text-right">Valor</th><th className="text-right">P&L</th><th className="pr-5" /></tr></thead>
              <tbody>{real.positions.map(p => (
                <tr key={p.assetId} className="border-t border-white/5">
                  <td className="max-w-[340px] truncate px-5 py-2">{p.title}</td><td>{p.outcome}{p.redeemable && <Badge color="green" className="ml-2">Canjeable</Badge>}</td>
                  <td className="text-right tnum">{p.size.toFixed(2)}</td><td className="text-right tnum">{cents(p.avgPrice)}</td><td className="text-right tnum">{cents(p.bid ?? p.currentPrice)}</td>
                  <td className="text-right tnum">{usd(p.value)}</td><td className={`text-right tnum ${tone(p.pnl)}`}>{signedUsd(p.pnl)}</td>
                  <td className="pr-5 text-right">{!p.redeemable && real.canTrade && <Button size="sm" variant="ghost" disabled={busy === p.assetId} onClick={() => sellExternal(p.assetId, p.size, p.title)}>Vender</Button>}</td>
                </tr>))}</tbody>
            </table>
          )}
          {real.positions.some(p => p.redeemable) && <div className="px-5 pb-4 text-xs text-white/45">Las posiciones "canjeables" ya se resolvieron: cóbralas desde polymarket.com (Portfolio → Claim).</div>}
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="px-5 pt-4 font-display text-lg">Historial de operaciones cerradas</div>
        {closed.length === 0 ? <Empty title="Aún no hay operaciones cerradas" /> : (
          <table className="mt-2 w-full text-sm">
            <thead className="bg-white/[0.03] text-left text-xs text-white/50"><tr><th className="px-5 py-2">Resultado</th><th>Origen</th><th className="text-right">Entrada</th><th className="text-right">Salida</th><th className="text-right">Costo</th><th className="text-right">P&L</th><th className="pl-4 pr-5">Motivo</th></tr></thead>
            <tbody>{closed.map(p => (
              <tr key={p.id + (p.closedAt ?? '')} className="border-t border-white/5">
                <td className="px-5 py-2"><div>{p.label}</div><div className="text-xs text-white/40">{p.gameTitle} · {p.closedAt ? when(p.closedAt) : ''}</div></td>
                <td><Badge color={p.source === 'bot' ? 'violet' : 'gray'}>{p.source === 'bot' ? 'Bot' : 'Manual'}</Badge></td>
                <td className="text-right tnum">{cents(p.entryPrice)}</td><td className="text-right tnum">{cents(p.exitPrice)}</td><td className="text-right tnum">{usd(p.cost)}</td>
                <td className={`text-right tnum ${tone(p.pnl)}`}>{signedUsd(p.pnl)} <span className="text-xs">({pct(p.pnlPct, 0)})</span></td>
                <td className="max-w-[320px] truncate pl-4 pr-5 text-xs text-white/55" title={p.reason}>{p.reason}</td>
              </tr>))}</tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

function PositionsTable({ rows, onSell, busy }: { rows: BotPosition[]; onSell: (p: BotPosition) => void; busy: string | null }) {
  if (!rows.length) return <Empty title="Sin posiciones abiertas">Cuando el bot (o tú) compre, aparecerá aquí con su valor en tiempo real.</Empty>;
  return (
    <table className="mt-2 w-full text-sm">
      <thead className="bg-white/[0.03] text-left text-xs text-white/50"><tr><th className="px-5 py-2">Resultado</th><th>Partido</th><th className="text-right">Acciones</th><th className="text-right">Entrada</th><th className="text-right">Venta ahora</th><th className="text-right">Modelo</th><th className="text-right">Valor</th><th className="text-right">P&L</th><th className="pr-5" /></tr></thead>
      <tbody>{rows.map(p => (
        <tr key={p.id} className="border-t border-white/5">
          <td className="px-5 py-2"><div className="font-medium">{p.label}</div><div className="text-xs text-white/40">{p.source === 'bot' ? 'Bot' : 'Manual'} · conf. {p.confidence}</div></td>
          <td className="text-white/70"><div className="max-w-[260px] truncate">{p.gameTitle}</div><div className="text-xs text-white/40">{when(p.startTime)}</div></td>
          <td className="text-right tnum">{p.shares.toFixed(2)}</td><td className="text-right tnum">{cents(p.entryPrice)}</td><td className="text-right tnum">{cents(p.bid)}</td>
          <td className="text-right tnum text-white/60">{pct(p.fairAtEntry, 0)}</td><td className="text-right tnum">{usd(p.value)}</td>
          <td className={`text-right tnum ${tone(p.pnl)}`}>{signedUsd(p.pnl)} <span className="text-xs">({pct(p.pnlPct, 0)})</span></td>
          <td className="pr-5 text-right"><Button size="sm" variant="ghost" disabled={busy === p.id} onClick={() => onSell(p)}>Vender</Button></td>
        </tr>))}</tbody>
    </table>
  );
}
