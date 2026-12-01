import { useEffect, useState } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';
import { api } from '../api';

type P = { t: number; p: number };
const cache = new Map<string, { ts: number; data: P[] }>();

export function usePriceHistory(tokenId: string | undefined, interval = '1d') {
  const [data, setData] = useState<P[] | null>(null);
  useEffect(() => {
    if (!tokenId) return;
    const key = tokenId + interval;
    const c = cache.get(key);
    if (c && Date.now() - c.ts < 60e3) { setData(c.data); return; }
    let alive = true;
    api<P[]>('data.history', { tokenId, interval }).then(d => { cache.set(key, { ts: Date.now(), data: d }); if (alive) setData(d); }).catch(() => alive && setData([]));
    return () => { alive = false; };
  }, [tokenId, interval]);
  return data;
}

export function Sparkline({ tokenId, height = 90, fair, interval = '1d', axes = false }: { tokenId?: string; height?: number; fair?: number | null; interval?: string; axes?: boolean }) {
  const data = usePriceHistory(tokenId, interval);
  if (!data) return <div style={{ height }} className="animate-pulse rounded-lg bg-white/[0.03]" />;
  if (data.length < 2) return <div style={{ height }} className="flex items-center justify-center text-xs text-white/35">Sin historial de precios aún</div>;
  const id = 'g' + (tokenId || '').slice(-8);
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: axes ? 8 : 0, left: axes ? -18 : 0, bottom: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#c084fc" stopOpacity={0.45} />
              <stop offset="100%" stopColor="#c084fc" stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis dataKey="t" hide={!axes} type="number" domain={['dataMin', 'dataMax']} tickFormatter={t => new Date(t).toLocaleTimeString('es-DO', { hour: 'numeric', minute: '2-digit' })} stroke="rgba(255,255,255,.3)" fontSize={11} />
          <YAxis hide={!axes} domain={[(min: number) => Math.max(0, min - 0.03), (max: number) => Math.min(1, max + 0.03)]} tickFormatter={v => `${Math.round(v * 100)}¢`} stroke="rgba(255,255,255,.3)" fontSize={11} />
          {axes && <Tooltip contentStyle={{ background: '#1a0e2e', border: '1px solid rgba(168,85,247,.3)', borderRadius: 10 }} labelFormatter={t => new Date(Number(t)).toLocaleString('es-DO')} formatter={(v: any) => [`${(Number(v) * 100).toFixed(1)}¢`, 'Precio']} />}
          {fair != null && <ReferenceLine y={fair} stroke="#4ade80" strokeDasharray="4 4" label={axes ? { value: `Modelo ${(fair * 100).toFixed(0)}%`, fill: '#4ade80', fontSize: 11, position: 'insideTopRight' } : undefined} />}
          <Area type="monotone" dataKey="p" stroke="#c084fc" strokeWidth={2} fill={`url(#${id})`} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
