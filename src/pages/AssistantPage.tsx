import { useEffect, useRef, useState } from 'react';
import { Bot as BotIcon, Send, Sparkles, KeyRound, Trash2, Check } from 'lucide-react';
import type { Nav } from '../App';
import { api, type ChatMsg, type Proposal, type Settings } from '../api';
import { useStore } from '../store';
import { Button, Card, Empty, Spinner, Title } from '../ui';
import { BOT_HELP } from '../../electron/core/help.js';

const SUGGESTIONS = [
  '¿Qué es la fracción de Kelly y cuánto me conviene?',
  'Tengo $20 para dinero real, ¿qué ajustes me recomiendas?',
  '¿Por qué el bot no ha comprado nada hoy?',
  '¿Cómo va mi simulación? ¿Vale la pena pasar a real?',
  '¿Qué significa "ventaja neta" y "confianza"?',
];
const KEY = 'lenin-chat';

const fmtChange = (k: string, v: unknown) => {
  const label = (BOT_HELP as Record<string, { label: string }>)[k]?.label ?? k;
  if (typeof v === 'boolean') return `${label}: ${v ? 'activado' : 'desactivado'}`;
  if (typeof v === 'number' && ['minEdge'].includes(k)) return `${label}: ${(v * 100).toFixed(1)} pp`;
  if (typeof v === 'number' && ['kellyFraction', 'takeProfit', 'stopLoss'].includes(k)) return `${label}: ${(v * 100).toFixed(0)}%`;
  if (typeof v === 'number' && ['minPrice', 'maxPrice', 'maxSpread', 'slippage'].includes(k)) return `${label}: ${(v * 100).toFixed(1)}¢`;
  if (typeof v === 'number' && ['budgetSim', 'budgetReal', 'maxPerTrade', 'maxPerEvent', 'dailyLossLimit', 'minLiquidityUsd'].includes(k)) return `${label}: $${v}`;
  return `${label}: ${String(v)}`;
};

export default function AssistantPage({ nav }: { nav: Nav }) {
  const { settings, setSettings, toast } = useStore();
  const [msgs, setMsgs] = useState<ChatMsg[]>(() => { try { return JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { return []; } });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState<Set<string>>(new Set());
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { sessionStorage.setItem(KEY, JSON.stringify(msgs)); end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);

  const ready = !!settings?.anthropicKeySet;

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const next: ChatMsg[] = [...msgs, { role: 'user', text: q }];
    setMsgs(next); setInput(''); setBusy(true);
    try {
      const history = next.filter(m => !m.error).map(m => ({ role: m.role, text: m.text }));
      const r = await api<{ text: string; proposals: Proposal[] }>('assistant.ask', { history });
      setMsgs(m => [...m, { role: 'assistant', text: r.text, proposals: r.proposals }]);
    } catch (e: any) {
      setMsgs(m => [...m, { role: 'assistant', text: e.message, error: true }]);
    } finally { setBusy(false); }
  };

  const apply = async (p: Proposal, id: string) => {
    if (!confirm('¿Aplicar estos cambios a las reglas del bot?\n\n' + Object.entries(p.changes).map(([k, v]) => '• ' + fmtChange(k, v)).join('\n'))) return;
    try { setSettings(await api<Settings>('settings.update', { bot: p.changes })); setApplied(s => new Set(s).add(id)); toast('ok', 'Ajustes aplicados'); } catch (e: any) { toast('error', e.message); }
  };

  return (
    <div className="mx-auto flex h-full max-w-[1100px] flex-col">
      <Title sub="· pregúntale lo que quieras sobre la app" right={msgs.length > 0 && <Button size="sm" variant="ghost" onClick={() => setMsgs([])}><Trash2 size={14} /> Nueva conversación</Button>}>Asistente</Title>
      {!ready ? (
        <Card><Empty icon={<KeyRound size={30} />} title="El asistente aún no está activado">
          Funciona con Claude (de Anthropic) y necesita tu propia clave de API, que se paga por uso (centavos por pregunta). Cuando la tengas, pégala en Ajustes → Asistente con IA.
          <div className="mt-4"><Button onClick={() => nav.go('settings')}>Ir a Ajustes</Button></div>
        </Empty></Card>
      ) : (
        <>
          <Card className="flex min-h-0 flex-1 flex-col p-0">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {msgs.length === 0 && (
                <div className="py-6 text-center">
                  <Sparkles className="mx-auto mb-3 text-violet-300" size={30} />
                  <div className="font-display text-xl">¿En qué te ayudo?</div>
                  <div className="mt-1 text-sm text-white/50">Conozco cada ajuste de la app y veo el estado actual de tu bot, simulación y oportunidades.</div>
                  <div className="mx-auto mt-5 flex max-w-3xl flex-wrap justify-center gap-2">
                    {SUGGESTIONS.map(s => <button key={s} onClick={() => send(s)} className="rounded-full border border-violet-400/30 px-3 py-1.5 text-sm text-violet-100 hover:bg-violet-500/10">{s}</button>)}
                  </div>
                </div>
              )}
              {msgs.map((m, i) => (
                <div key={i} className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : ''}`}>
                  {m.role === 'assistant' && <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-600"><BotIcon size={16} /></div>}
                  <div className={`max-w-[80%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed ${m.role === 'user' ? 'bg-violet-600/40' : m.error ? 'border border-red-400/30 bg-red-500/10 text-red-100' : 'bg-white/[0.05]'}`}>
                    <div className="whitespace-pre-wrap">{m.text}</div>
                    {m.proposals?.map((p, j) => {
                      const id = `${i}-${j}`;
                      return (
                        <div key={id} className="mt-3 rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/5 p-3 text-sm">
                          <div className="mb-1 font-semibold text-fuchsia-200">Cambios sugeridos</div>
                          <ul className="list-inside list-disc text-white/75">{Object.entries(p.changes).map(([k, v]) => <li key={k}>{fmtChange(k, v)}</li>)}</ul>
                          {p.reason && <div className="mt-1 text-xs text-white/50">{p.reason}</div>}
                          <div className="mt-2">{applied.has(id) ? <span className="inline-flex items-center gap-1 text-up"><Check size={14} /> Aplicado</span> : <Button size="sm" onClick={() => apply(p, id)}>Aplicar estos ajustes</Button>}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              {busy && <div className="flex items-center gap-2 text-sm text-white/50"><Spinner size={14} /> Pensando…</div>}
              <div ref={end} />
            </div>
            <form className="flex gap-2 border-t border-white/10 p-3" onSubmit={e => { e.preventDefault(); send(input); }}>
              <input className="input" placeholder="Escribe tu pregunta…" value={input} onChange={e => setInput(e.target.value)} disabled={busy} />
              <Button type="submit" disabled={busy || !input.trim()}><Send size={16} /></Button>
            </form>
          </Card>
          <div className="mt-2 text-center text-[11px] text-white/35">El asistente puede equivocarse y no es un asesor financiero. Nunca ejecuta compras: los cambios de ajustes siempre los confirmas tú.</div>
        </>
      )}
    </div>
  );
}
