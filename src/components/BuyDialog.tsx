import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { api, type Opp } from '../api';
import { useStore } from '../store';
import { Badge, Button, Modal, cents, pct, pp, usd, confColor, Spinner } from '../ui';

// Compra manual de un resultado (en simulación o real según el modo activo).
export default function BuyDialog({ opp, onClose }: { opp: Opp; onClose: () => void }) {
  const { settings, tops, toast } = useStore();
  const [amount, setAmount] = useState(String(Math.min(settings?.bot.maxPerTrade ?? 10, 10)));
  const [busy, setBusy] = useState(false);
  const top = tops[opp.tokenId] ?? { bid: opp.bid, ask: opp.ask };
  const ask = top?.ask ?? opp.ask;
  const real = settings?.bot.mode === 'real';
  const amt = Number(amount) || 0;
  const fee = ask != null ? ask * (1 - ask) * opp.feeRate : 0;
  const shares = ask ? amt / (ask + fee) : 0;
  const ev = opp.fair != null && ask ? shares * opp.fair - amt : null;

  const buy = async () => {
    setBusy(true);
    try {
      await api('trade.buy', { tokenId: opp.tokenId, usd: amt });
      toast('ok', `${real ? 'Orden REAL enviada' : 'Compra simulada'}: ${opp.label}`);
      onClose();
    } catch (e: any) { toast('error', e.message); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={<>Comprar «{opp.label}»</>} width="max-w-lg">
      <div className="text-sm text-white/60">{opp.emoji} {opp.gameTitle} · {opp.marketLabel}</div>
      <div className="mt-4 grid grid-cols-3 gap-3 text-center">
        <div className="rounded-xl bg-white/5 p-3"><div className="text-xs text-white/50">Modelo</div><div className="font-display text-2xl">{pct(opp.fair)}</div></div>
        <div className="rounded-xl bg-white/5 p-3"><div className="text-xs text-white/50">Precio (ask)</div><div className="font-display text-2xl">{cents(ask)}</div></div>
        <div className="rounded-xl bg-white/5 p-3"><div className="text-xs text-white/50">Ventaja neta</div><div className={`font-display text-2xl ${(opp.edgeNet ?? 0) > 0 ? 'text-up' : 'text-down'}`}>{pp(opp.edgeNet)}</div></div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2"><Badge color={confColor(opp.confidence)}>Confianza {opp.confidence ?? '—'}</Badge><Badge color="gray">Comisión {usd(fee * shares)}</Badge></div>
      <label className="mt-4 block">
        <div className="mb-1 text-xs text-white/60">Monto en USD</div>
        <input className="input tnum text-lg" type="number" min={1} step={1} value={amount} onChange={e => setAmount(e.target.value)} />
      </label>
      <div className="mt-2 text-sm text-white/60">≈ {shares.toFixed(2)} acciones · si gana cobras {usd(shares)} · valor esperado <span className={ev != null && ev >= 0 ? 'text-up' : 'text-down'}>{ev != null ? usd(ev) : '—'}</span></div>
      {real ? (
        <div className="mt-4 flex gap-2 rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-100"><AlertTriangle size={18} className="shrink-0" />Modo REAL: se usará dinero de tu cuenta de Polymarket. La orden es a mercado con límite de precio (no paga más de {cents(Math.min(0.99, (ask ?? 0) + (settings?.bot.slippage ?? 0.01)))}).</div>
      ) : (
        <div className="mt-4 rounded-xl border border-violet-400/30 bg-violet-500/10 p-3 text-sm text-violet-100">Modo simulación: se ejecuta contra el libro real pero con dinero ficticio.</div>
      )}
      {opp.reasons.length > 0 && <ul className="mt-3 list-inside list-disc text-xs text-amber-200/80">{opp.reasons.map(r => <li key={r}>{r}</li>)}</ul>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant={real ? 'danger' : 'primary'} onClick={buy} disabled={busy || amt < 1 || !ask}>{busy ? <Spinner /> : real ? `Comprar REAL ${usd(amt)}` : `Simular compra ${usd(amt)}`}</Button>
      </div>
    </Modal>
  );
}
