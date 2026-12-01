// Componentes y formateadores reutilizables.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

export const cents = (p: number | null | undefined) => (p == null ? '—' : `${(p * 100).toFixed(p < 0.1 || p > 0.9 ? 1 : 0)}¢`);
export const pct = (p: number | null | undefined, d = 1) => (p == null || !Number.isFinite(p) ? '—' : `${(p * 100).toFixed(d)}%`);
export const pp = (p: number | null | undefined, d = 1) => (p == null || !Number.isFinite(p) ? '—' : `${p >= 0 ? '+' : ''}${(p * 100).toFixed(d)} pp`);
export const usd = (x: number | null | undefined, d = 2) => (x == null || !Number.isFinite(x) ? '—' : `${x < 0 ? '-' : ''}$${Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`);
export const signedUsd = (x: number | null | undefined) => (x == null ? '—' : `${x >= 0 ? '+' : ''}${usd(x)}`);
export const tone = (x: number | null | undefined) => (x == null ? 'text-white/60' : x > 0 ? 'text-up' : x < 0 ? 'text-down' : 'text-white/70');

// Horario de República Dominicana (AST, UTC-4).
const TZ = 'America/Santo_Domingo';
export function when(ts: number) {
  const d = new Date(ts);
  const now = new Date();
  const day = (x: Date) => x.toLocaleDateString('es-DO', { timeZone: TZ });
  const time = d.toLocaleTimeString('es-DO', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  const tomorrow = new Date(now.getTime() + 86400e3);
  if (day(d) === day(now)) return `Hoy ${time}`;
  if (day(d) === day(tomorrow)) return `Mañana ${time}`;
  return `${d.toLocaleDateString('es-DO', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}
export const timeAgo = (ts: number) => {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return `hace ${Math.floor(s)} s`;
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return new Date(ts).toLocaleDateString('es-DO', { timeZone: TZ });
};
export function countdown(ts: number) {
  const s = (ts - Date.now()) / 1000;
  if (s <= 0) return 'En juego';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h > 0 ? `en ${h} h ${m} min` : `en ${m} min`;
}

export function Card({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return <div onClick={onClick} className={`card ${onClick ? 'card-hover cursor-pointer' : ''} ${className}`}>{children}</div>;
}

export function Title({ children, sub, right }: { children: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="font-display text-[22px] font-semibold text-white">{children} {sub && <span className="font-normal text-white/50">{sub}</span>}</h2>
      {right}
    </div>
  );
}

type BtnProps = { children: ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost' | 'danger' | 'success' | 'outline'; size?: 'sm' | 'md' | 'lg'; disabled?: boolean; className?: string; type?: 'button' | 'submit'; title?: string };
export function Button({ children, onClick, variant = 'primary', size = 'md', disabled, className = '', type = 'button', title }: BtnProps) {
  const v = {
    primary: 'bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white shadow-[0_6px_24px_-8px_rgba(192,38,211,.7)]',
    ghost: 'bg-white/5 hover:bg-white/10 text-white/85 border border-white/10',
    outline: 'border border-violet-400/40 text-violet-200 hover:bg-violet-500/10',
    danger: 'bg-red-600/90 hover:bg-red-500 text-white shadow-[0_6px_24px_-8px_rgba(239,68,68,.7)]',
    success: 'bg-emerald-600/90 hover:bg-emerald-500 text-white',
  }[variant];
  const s = { sm: 'px-2.5 py-1 text-xs rounded-lg', md: 'px-4 py-2 text-sm rounded-xl', lg: 'px-5 py-3 text-base rounded-xl' }[size];
  return (
    <button type={type} title={title} disabled={disabled} onClick={onClick} className={`inline-flex items-center justify-center gap-2 font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${v} ${s} ${className}`}>
      {children}
    </button>
  );
}

export function Badge({ children, color = 'violet', className = '' }: { children: ReactNode; color?: 'violet' | 'green' | 'red' | 'amber' | 'gray' | 'blue'; className?: string }) {
  const c = {
    violet: 'bg-violet-500/15 text-violet-200 border-violet-400/30',
    green: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    red: 'bg-red-500/15 text-red-300 border-red-400/30',
    amber: 'bg-amber-500/15 text-amber-200 border-amber-400/30',
    gray: 'bg-white/5 text-white/60 border-white/10',
    blue: 'bg-sky-500/15 text-sky-200 border-sky-400/30',
  }[color];
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${c} ${className}`}>{children}</span>;
}

export const confColor = (c: string | null | undefined) => (c === 'alta' ? 'green' : c === 'media' ? 'amber' : 'gray') as 'green' | 'amber' | 'gray';
export const actionInfo = (a: string) =>
  ({ comprar: { text: 'Comprar', color: 'green' }, vigilar: { text: 'Vigilar', color: 'amber' }, evitar: { text: 'Evitar', color: 'red' }, 'sin-datos': { text: 'Sin datos', color: 'gray' } } as const)[a as 'comprar'] ?? { text: a, color: 'gray' as const };

export function Stat({ label, value, sub, valueClass = '' }: { label: ReactNode; value: ReactNode; sub?: ReactNode; valueClass?: string }) {
  return (
    <div>
      <div className="text-xs text-white/50">{label}</div>
      <div className={`font-display tnum text-xl font-semibold ${valueClass}`}>{value}</div>
      {sub && <div className="text-xs text-white/45">{sub}</div>}
    </div>
  );
}

export function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={() => onChange(!checked)} className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-40 ${checked ? 'bg-gradient-to-r from-violet-500 to-fuchsia-500' : 'bg-white/15'}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

// Número con unidad. "scale" convierte (ej. 0.03 se muestra como 3 si scale=100).
export function NumField({ label, value, onChange, scale = 1, step = 1, min, max, suffix, hint }: { label: string; value: number; onChange: (v: number) => void; scale?: number; step?: number; min?: number; max?: number; suffix?: string; hint?: string }) {
  const [txt, setTxt] = useState(String(+(value * scale).toFixed(4)));
  useEffect(() => setTxt(String(+(value * scale).toFixed(4))), [value, scale]);
  return (
    <label className="block">
      <div className="mb-1 text-xs text-white/60">{label}</div>
      <div className="relative">
        <input className="input tnum pr-10" type="number" step={step} min={min} max={max} value={txt}
          onChange={e => setTxt(e.target.value)}
          onBlur={() => { const n = Number(txt); if (Number.isFinite(n)) onChange(n / scale); else setTxt(String(value * scale)); }} />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/40">{suffix}</span>}
      </div>
      {hint && <div className="mt-1 text-[11px] leading-snug text-white/40">{hint}</div>}
    </label>
  );
}

export function Modal({ open, onClose, title, children, width = 'max-w-3xl' }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-6 backdrop-blur-sm" onMouseDown={onClose}>
      <div className={`card my-6 w-full ${width} p-5`} onMouseDown={e => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="font-display text-xl font-semibold">{title}</div>
          <button onClick={onClose} className="rounded-lg p-1 text-white/60 hover:bg-white/10 hover:text-white"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Precio que parpadea en verde/rojo al cambiar (tiempo real).
export function LivePrice({ value, className = '' }: { value: number | null | undefined; className?: string }) {
  const prev = useRef(value);
  const [flash, setFlash] = useState('');
  useEffect(() => {
    if (value != null && prev.current != null && value !== prev.current) {
      setFlash(value > prev.current ? 'flash-up' : 'flash-down');
      const t = setTimeout(() => setFlash(''), 900);
      prev.current = value;
      return () => clearTimeout(t);
    }
    prev.current = value;
  }, [value]);
  return <span className={`tnum rounded px-0.5 ${flash} ${className}`}>{cents(value)}</span>;
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      {icon && <div className="mb-3 text-violet-300/70">{icon}</div>}
      <div className="font-display text-lg text-white/85">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-white/50">{children}</div>}
    </div>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span style={{ width: size, height: size }} className="inline-block animate-spin rounded-full border-2 border-violet-300/30 border-t-violet-300" />;
}
