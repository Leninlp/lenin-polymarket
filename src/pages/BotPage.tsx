import { useEffect, useState } from 'react';
import { Power, OctagonX, ShieldAlert, RotateCcw, Save, Gauge as GaugeIcon } from 'lucide-react';
import type { Nav } from '../App';
import { api, type BotSettings, type Preset, type Settings } from '../api';
import { useStore } from '../store';
import { Badge, Button, Card, Modal, NumField, Title, Toggle, pct, signedUsd, tone, timeAgo, usd } from '../ui';
import { BOT_HELP } from '../../electron/core/help.js';

type K = keyof typeof BOT_HELP;
const H = (k: K) => BOT_HELP[k];

export default function BotPage({ nav }: { nav: Nav }) {
  const { settings, setSettings, bot, setBot, activity, toast, accounts, portfolio, setPortfolio } = useStore();
  const [draft, setDraft] = useState<BotSettings | null>(settings?.bot ?? null);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [confirmReal, setConfirmReal] = useState(false);
  const [phrase, setPhrase] = useState('');
  useEffect(() => { if (settings) setDraft(settings.bot); }, [settings]);
  useEffect(() => { api<Preset[]>('settings.presets').then(setPresets).catch(() => {}); }, [settings?.bot.mode, settings?.bot.budgetSim, settings?.bot.budgetReal]);
  if (!draft || !settings) return null;
  const set = <Key extends keyof BotSettings>(k: Key, v: BotSettings[Key]) => setDraft({ ...draft, [k]: v });
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings.bot);
  const active = accounts.find(a => a.active);
  const budget = draft.mode === 'sim' ? draft.budgetSim : draft.budgetReal;

  const save = async (extra: Record<string, unknown> = {}) => {
    try {
      const s = await api<Settings>('settings.update', { bot: { ...draft, ...((extra.bot as object) || {}) }, ...extra });
      setSettings(s); setBot(await api('bot.status')); toast('ok', 'Configuración del bot guardada');
      return true;
    } catch (e: any) { toast('error', e.message); return false; }
  };
  const applyPreset = async (id: string) => {
    if (dirty && !confirm('Tienes cambios sin guardar. ¿Aplicar el perfil de todas formas?')) return;
    try { setSettings(await api<Settings>('settings.applyPreset', { id })); toast('ok', 'Perfil aplicado'); } catch (e: any) { toast('error', e.message); }
  };
  const toggle = async () => { try { setBot(await api('bot.setEnabled', { enabled: !bot?.enabled })); setSettings(await api('settings.get')); } catch (e: any) { toast('error', e.message); } };
  const kill = async () => { try { setBot(await api('bot.kill')); setSettings(await api('settings.get')); toast('info', 'Parada de emergencia ejecutada'); } catch (e: any) { toast('error', e.message); } };
  const switchMode = (m: 'sim' | 'real') => { if (m === 'real') { setPhrase(''); setConfirmReal(true); } else save({ bot: { ...draft, mode: 'sim' } }); };
  const goReal = async () => { if (await save({ bot: { ...draft, mode: 'real' }, confirmReal: phrase })) setConfirmReal(false); };
  const resetSim = async () => { if (!confirm(`¿Reiniciar la simulación con ${usd(settings.bot.budgetSim)}? Se borran las posiciones e historial simulados.`)) return; setPortfolio(await api('bot.resetSim')); };

  // Campo numérico con su explicación debajo.
  const F = (k: K & keyof BotSettings, props: { scale?: number; step?: number; suffix?: string } = {}) => (
    <NumField label={H(k).label} value={draft[k] as number} onChange={v => set(k, v as never)} hint={H(k).text} {...props} />
  );

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <Title>Bot Automatizado</Title>
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr_1fr]">
        <Card className="p-5">
          <div className={`flex items-center gap-2 text-xl ${bot?.enabled ? 'text-up' : 'text-white/60'}`}>
            <span className={`h-3.5 w-3.5 rounded-full ${bot?.enabled ? 'pulse-dot bg-up shadow-[0_0_12px_#4ade80]' : 'bg-red-400'}`} />{bot?.enabled ? 'Encendido' : 'Apagado'}
          </div>
          <div className="mt-1 text-sm text-white/50">{bot?.lastTick ? `Último escaneo ${timeAgo(bot.lastTick)}` : 'Sin escaneos aún'}</div>
          {bot?.pausedReason && <div className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">{bot.pausedReason}</div>}
          <div className="mt-4 flex gap-2">
            <Button size="lg" className="flex-1" variant={bot?.enabled ? 'ghost' : 'primary'} onClick={toggle}><Power size={18} />{bot?.enabled ? 'Apagar bot' : 'Encender bot'}</Button>
            <Button size="lg" variant="danger" onClick={kill} title="Parada de emergencia: apaga el bot y cancela órdenes abiertas"><OctagonX size={18} /></Button>
          </div>
          <div className="mt-2 text-[11px] text-white/40">El botón rojo es la parada de emergencia: apaga el bot y cancela cualquier orden abierta.</div>
        </Card>
        <Card className="p-5">
          <div className="mb-3 text-sm text-white/55">Modo de operación</div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => switchMode('sim')} className={`rounded-xl border p-3 text-left ${draft.mode === 'sim' ? 'border-sky-400/60 bg-sky-500/10' : 'border-white/10'}`}><div className="font-display text-lg">🧪 Simulación</div><div className="text-xs text-white/50">Libro real, dinero ficticio · {usd(draft.budgetSim, 0)}</div></button>
            <button onClick={() => switchMode('real')} className={`rounded-xl border p-3 text-left ${draft.mode === 'real' ? 'border-red-400/60 bg-red-500/10' : 'border-white/10'}`}><div className="font-display text-lg">💰 Real</div><div className="text-xs text-white/50">{active?.hasKey ? `${active.name} · ${usd(draft.budgetReal, 0)}` : 'Requiere cuenta con clave'}</div></button>
          </div>
          {draft.mode === 'sim' && <button onClick={resetSim} className="mt-3 inline-flex items-center gap-1 text-xs text-violet-300"><RotateCcw size={12} /> Reiniciar simulación con {usd(settings.bot.budgetSim)} (ahora empezó con {usd(portfolio?.sim.startBudget)})</button>}
        </Card>
        <Card className="grid grid-cols-2 gap-4 p-5">
          <div><div className="text-xs text-white/50">P&L realizado</div><div className={`font-display text-2xl ${tone(bot?.realized)}`}>{signedUsd(bot?.realized)}</div></div>
          <div><div className="text-xs text-white/50">Hoy</div><div className={`font-display text-2xl ${tone(bot?.todayPnl)}`}>{signedUsd(bot?.todayPnl)}</div></div>
          <div><div className="text-xs text-white/50">ROI</div><div className={`font-display text-2xl ${tone(bot?.roi)}`}>{pct(bot?.roi)}</div></div>
          <div><div className="text-xs text-white/50">Aciertos · posiciones</div><div className="font-display text-2xl">{bot?.winRate != null ? pct(bot.winRate, 0) : '—'} <span className="text-sm text-white/45">· {bot?.open ?? 0} abiertas</span></div></div>
        </Card>
      </div>

      {/* Perfiles rápidos */}
      <Card className="p-5">
        <div className="mb-1 flex items-center gap-2 font-display text-xl"><GaugeIcon size={20} /> Perfiles rápidos</div>
        <div className="mb-3 text-sm text-white/50">Aplican reglas recomendadas calculadas para tu presupuesto del modo actual ({usd(budget)}). Luego puedes ajustar cualquier valor a mano.</div>
        <div className="grid gap-3 md:grid-cols-3">
          {presets.map(p => (
            <button key={p.id} onClick={() => applyPreset(p.id)} className={`rounded-xl border p-4 text-left transition hover:border-violet-400/60 ${settings.bot.preset === p.id ? 'border-fuchsia-400/70 bg-fuchsia-500/10' : 'border-white/10'}`}>
              <div className="flex items-center justify-between"><span className="font-display text-lg">{p.label}</span>{settings.bot.preset === p.id && <Badge color="violet">Activo</Badge>}</div>
              <div className="mt-1 text-xs text-white/55">{p.text}</div>
              <div className="mt-2 text-[11px] text-white/40">Hasta {usd(p.values.maxPerTrade)} por compra · ventaja ≥ {((p.values.minEdge ?? 0) * 100).toFixed(0)} pp · TP {((p.values.takeProfit ?? 0) * 100).toFixed(0)}% · SL {((p.values.stopLoss ?? 0) * 100).toFixed(0)}%</div>
            </button>
          ))}
        </div>
        {settings.bot.preset === 'personalizado' && <div className="mt-2 text-xs text-white/45">Ahora usas una configuración personalizada.</div>}
      </Card>

      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="font-display text-xl">Reglas del bot</div>
          <Button onClick={() => save()} disabled={!dirty}><Save size={16} /> Guardar cambios</Button>
        </div>
        <div className="grid gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-4">
          <Section title="Capital">
            {F('budgetSim', { suffix: 'USD' })}
            {F('budgetReal', { suffix: 'USD' })}
            {F('maxPerTrade', { suffix: 'USD' })}
            {F('maxPerEvent', { suffix: 'USD' })}
            {F('dailyLossLimit', { suffix: 'USD' })}
          </Section>
          <Section title="Cuándo comprar">
            {F('minEdge', { scale: 100, step: 0.5, suffix: 'pp' })}
            <label className="block"><div className="mb-1 text-xs text-white/60">{H('minConfidence').label}</div>
              <select className="input" value={draft.minConfidence} onChange={e => set('minConfidence', e.target.value as BotSettings['minConfidence'])}>
                <option value="alta">Alta (casas profesionales)</option><option value="media">Media (al menos una casa de apuestas)</option><option value="baja">Baja (solo modelo propio, no recomendado)</option>
              </select>
              <div className="mt-1 text-[11px] leading-snug text-white/40">{H('minConfidence').text}</div></label>
            {F('kellyFraction', { scale: 100, step: 5, suffix: '%' })}
            <ToggleRow k="minOrderFallback" checked={draft.minOrderFallback} onChange={v => set('minOrderFallback', v)} />
            {F('maxOpenPositions')}
          </Section>
          <Section title="Cuándo vender">
            {F('takeProfit', { scale: 100, step: 1, suffix: '%' })}
            {F('stopLoss', { scale: 100, step: 1, suffix: '%' })}
            <ToggleRow k="exitAtFairValue" checked={draft.exitAtFairValue} onChange={v => set('exitAtFairValue', v)} />
            <ToggleRow k="exitBeforeStart" checked={draft.exitBeforeStart} onChange={v => set('exitBeforeStart', v)} />
          </Section>
          <Section title="Filtros de mercado">
            {F('minPrice', { scale: 100, suffix: '¢' })}
            {F('maxPrice', { scale: 100, suffix: '¢' })}
            {F('minLiquidityUsd', { suffix: 'USD' })}
            {F('maxSpread', { scale: 100, step: 0.5, suffix: '¢' })}
            {F('slippage', { scale: 100, step: 0.5, suffix: '¢' })}
            {F('minMinutesBeforeStart', { suffix: 'min' })}
            {F('scanIntervalSec', { suffix: 's' })}
          </Section>
        </div>
        {dirty && <div className="mt-4 flex justify-end"><Button onClick={() => save()}><Save size={16} /> Guardar cambios</Button></div>}
      </Card>

      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between"><div className="font-display text-xl">Registro de actividad</div><button className="text-sm text-violet-300" onClick={() => nav.go('portfolio')}>Ver portafolio →</button></div>
        <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-2 text-sm">
          {activity.length === 0 && <div className="text-white/40">Sin actividad todavía. Enciende el bot para que empiece a escanear.</div>}
          {activity.map((a, i) => (
            <div key={i} className="flex gap-3 rounded-lg px-2 py-1 hover:bg-white/[0.03]">
              <span className="w-28 shrink-0 text-xs text-white/40">{new Date(a.ts).toLocaleString('es-DO', { timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}</span>
              <Badge color={a.mode === 'real' ? 'red' : 'blue'}>{a.mode === 'real' ? 'REAL' : 'SIM'}</Badge>
              <span className={a.level === 'win' || a.level === 'buy' ? 'text-up' : a.level === 'loss' || a.level === 'error' ? 'text-down' : a.level === 'warn' ? 'text-amber-200' : 'text-white/75'}>{a.text}</span>
            </div>
          ))}
        </div>
      </Card>

      <Modal open={confirmReal} onClose={() => setConfirmReal(false)} title={<span className="flex items-center gap-2 text-red-300"><ShieldAlert /> Activar modo REAL</span>} width="max-w-lg">
        <div className="space-y-3 text-sm text-white/75">
          <p>En modo real el bot <b>usará el dinero de tu cuenta de Polymarket</b> ({active?.name ?? 'sin cuenta'}) para comprar y vender automáticamente según tus reglas, con un presupuesto máximo de <b>{usd(draft.budgetReal)}</b>.</p>
          <ul className="list-inside list-disc space-y-1 text-white/60">
            <li>Ningún modelo garantiza ganancias. Puedes perder el presupuesto asignado.</li>
            <li>Recomendación: prueba primero en simulación y revisa en Análisis que el modelo supere al mercado.</li>
            <li>Empieza con el perfil Conservador y un presupuesto pequeño.</li>
            <li>El bot solo funciona mientras la app esté abierta y la laptop encendida.</li>
          </ul>
          <label className="block"><div className="mb-1 text-xs text-white/60">Escribe <b>ACEPTO</b> para confirmar</div><input className="input" value={phrase} onChange={e => setPhrase(e.target.value)} /></label>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setConfirmReal(false)}>Cancelar</Button><Button variant="danger" disabled={phrase !== 'ACEPTO'} onClick={goReal}>Activar modo real</Button></div>
        </div>
      </Modal>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="space-y-4"><div className="text-sm font-semibold text-violet-200">{title}</div>{children}</div>;
}
function ToggleRow({ k, checked, onChange }: { k: K; checked: boolean; onChange: (v: boolean) => void }) {
  return <div><div className="flex items-center justify-between gap-3"><span className="text-sm text-white/80">{H(k).label}</span><Toggle checked={checked} onChange={onChange} /></div><div className="mt-1 text-[11px] leading-snug text-white/40">{H(k).text}</div></div>;
}
