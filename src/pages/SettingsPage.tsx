import { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Plus, Trash2, Wallet, ExternalLink, ShieldCheck, Eye, EyeOff, Bot } from 'lucide-react';
import { api, type Account, type Settings } from '../api';
import { useStore } from '../store';
import { Badge, Button, Card, NumField, Spinner, Title, Toggle, timeAgo, usd } from '../ui';

const LEAGUE_NAMES: Record<string, string> = { nba: '🏀 NBA', nfl: '🏈 NFL', epl: '⚽ Premier League', lal: '⚽ LaLiga', ucl: '⚽ Champions League', sea: '⚽ Serie A', bun: '⚽ Bundesliga', fl1: '⚽ Ligue 1', mls: '⚽ MLS', atp: '🎾 Tenis ATP' };

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <Title>Ajustes</Title>
      <Accounts />
      <OddsKey />
      <AssistantSettings />
      <Sports />
      <SourcesStatus />
      <Security />
    </div>
  );
}

function Accounts() {
  const { accounts, setAccounts, toast, loadAll } = useStore();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: 'Mi cuenta', wallet: '', privateKey: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState('');
  const [verify, setVerify] = useState<any>(null);

  const add = async () => {
    setBusy('add');
    try { setAccounts(await api<Account[]>('accounts.add', form)); setForm({ name: 'Mi cuenta', wallet: '', privateKey: '' }); setAdding(false); toast('ok', 'Cuenta conectada'); await loadAll(); }
    catch (e: any) { toast('error', e.message); } finally { setBusy(''); }
  };
  const select = async (id: string) => { setBusy(id); try { setAccounts(await api('accounts.select', { id })); setVerify(null); await loadAll(); } catch (e: any) { toast('error', e.message); } finally { setBusy(''); } };
  const remove = async (a: Account) => { if (!confirm(`¿Eliminar la cuenta «${a.name}» de esta app? (No afecta tu cuenta de Polymarket.)`)) return; setAccounts(await api('accounts.remove', { id: a.id })); await loadAll(); };
  const doVerify = async () => { setBusy('verify'); try { setVerify(await api('accounts.verify')); } catch (e: any) { toast('error', e.message); } finally { setBusy(''); } };
  const approvals = async () => { setBusy('appr'); try { await api('accounts.setupApprovals'); toast('ok', 'Aprobaciones configuradas'); await doVerify(); } catch (e: any) { toast('error', e.message); } finally { setBusy(''); } };

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2 font-display text-xl"><Wallet size={20} /> Cuentas de Polymarket</div>
        {!adding && <Button size="sm" onClick={() => setAdding(true)}><Plus size={14} /> Añadir cuenta</Button>}
      </div>
      {accounts.length === 0 && !adding && <div className="mb-3 text-sm text-white/55">Aún no has conectado ninguna cuenta. Sin cuenta, la app funciona en análisis y simulación.</div>}
      <div className="space-y-2">
        {accounts.map(a => (
          <div key={a.id} className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${a.active ? 'border-emerald-400/40 bg-emerald-500/5' : 'border-white/10'}`}>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 font-medium">{a.name} {a.active && <Badge color="green">Activa</Badge>} {a.hasKey ? <Badge color="violet">Puede operar</Badge> : <Badge color="gray">Solo lectura</Badge>}</div>
              <div className="truncate text-xs text-white/45">{a.wallet}</div>
            </div>
            {a.active ? <Button size="sm" variant="outline" onClick={doVerify} disabled={busy === 'verify'}>{busy === 'verify' ? <Spinner size={14} /> : <ShieldCheck size={14} />} Verificar</Button>
              : <Button size="sm" variant="ghost" onClick={() => select(a.id)} disabled={!!busy}>{busy === a.id ? <Spinner size={14} /> : 'Usar esta'}</Button>}
            <button onClick={() => remove(a)} className="rounded-lg p-2 text-white/40 hover:bg-red-500/10 hover:text-red-300"><Trash2 size={16} /></button>
          </div>
        ))}
      </div>
      {verify && (
        <div className="mt-3 space-y-1 rounded-xl border border-white/10 bg-black/20 p-4 text-sm">
          <div><CheckCircle2 size={14} className="mr-1 inline text-up" />Billetera de la cuenta: <span className="text-white/70">{verify.identity?.wallet}</span></div>
          {verify.identity?.signer && <div className="text-white/60">Firmante: {verify.identity.signer} · tipo {String(verify.identity.walletType)}</div>}
          <div>Saldo: {verify.balance != null ? <b>{usd(verify.balance)} pUSD</b> : <span className="text-amber-200">{verify.balanceError || 'no disponible (solo lectura)'}</span>}</div>
          <div>Posiciones abiertas: {verify.positions ?? <span className="text-amber-200">{verify.positionsError}</span>}</div>
          {verify.approvals && <div>Aprobaciones de trading: {verify.approvals.ok ? <span className="text-up">completas</span> : verify.approvals.ok === false ? <><span className="text-amber-200">faltan</span> <Button size="sm" variant="outline" onClick={approvals} disabled={busy === 'appr'}>Configurar</Button></> : <span className="text-white/50">{verify.approvals.error || 'no verificado'}</span>}</div>}
          <div>Ubicación: {verify.geo?.blocked ? <span className="text-down">BLOQUEADA ({verify.geo.country})</span> : verify.geo?.country ? <span className="text-up">permitida ({verify.geo.country})</span> : <span className="text-white/50">desconocida</span>}</div>
        </div>
      )}
      {adding && (
        <div className="mt-4 rounded-xl border border-violet-400/30 bg-violet-500/5 p-4">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block"><div className="mb-1 text-xs text-white/60">Nombre (para ti)</div><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
            <label className="block"><div className="mb-1 text-xs text-white/60">Dirección de depósito / proxy (0x…)</div><input className="input font-mono text-sm" placeholder="0x..." value={form.wallet} onChange={e => setForm({ ...form, wallet: e.target.value.trim() })} /></label>
            <label className="block md:col-span-2"><div className="mb-1 flex items-center justify-between text-xs text-white/60"><span>Clave privada (opcional: sin ella la cuenta queda en solo lectura)</span><button type="button" onClick={() => setShow(!show)} className="text-violet-300">{show ? <EyeOff size={14} /> : <Eye size={14} />}</button></div>
              <input className="input font-mono text-sm" type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false} placeholder="0x… (64 caracteres hex)" value={form.privateKey} onChange={e => setForm({ ...form, privateKey: e.target.value.trim() })} /></label>
          </div>
          <div className="mt-3 rounded-lg bg-black/25 p-3 text-xs leading-relaxed text-white/60">
            <b className="text-white/80">Cuenta con Google/email:</b> la clave privada se exporta en polymarket.com → Ajustes → <i>Export Private Key</i>. La dirección es la de <i>Deposit</i> en tu perfil (no la "dirección del firmante"). No necesitas crear claves API del relayer: la app genera sola sus credenciales de trading.
            <br /><b className="text-white/80">Seguridad:</b> la clave se guarda cifrada (AES-256) con tu contraseña de la app y solo se usa en esta computadora. Nunca la compartas por chat ni correo.
          </div>
          <div className="mt-3 flex justify-end gap-2"><Button variant="ghost" onClick={() => setAdding(false)}>Cancelar</Button><Button onClick={add} disabled={busy === 'add' || (!form.wallet && !form.privateKey)}>{busy === 'add' ? <Spinner /> : 'Verificar y guardar'}</Button></div>
        </div>
      )}
    </Card>
  );
}

function OddsKey() {
  const { settings, setSettings, toast } = useStore();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (k: string) => {
    setBusy(true);
    try { const r = await api<any>('settings.setOddsKey', { key: k }); setSettings(await api('settings.get')); setKey(''); toast('ok', k ? `Clave válida · ${r.test?.remaining ?? '?'} créditos restantes` : 'Clave eliminada'); }
    catch (e: any) { toast('error', 'Clave no válida: ' + e.message); } finally { setBusy(false); }
  };
  return (
    <Card className="p-5">
      <div className="mb-2 flex items-center gap-2 font-display text-xl"><KeyRound size={20} /> The Odds API <Badge color={settings?.oddsApiKeySet ? 'green' : 'gray'}>{settings?.oddsApiKeySet ? `Activa (${settings.oddsApiKeyMasked})` : 'Desactivada'}</Badge></div>
      <p className="mb-3 text-sm text-white/60">Añade cuotas de casas profesionales (Pinnacle, Betfair). Es la fuente más fiable para detectar ventajas reales y permite confianza "alta". Sin ella, la app usa DraftKings vía ESPN.</p>
      <div className="flex gap-2">
        <input className="input font-mono text-sm" type="password" placeholder="Pega aquí tu clave de The Odds API" value={key} onChange={e => setKey(e.target.value.trim())} />
        <Button onClick={() => save(key)} disabled={!key || busy}>{busy ? <Spinner /> : 'Probar y guardar'}</Button>
        {settings?.oddsApiKeySet && <Button variant="ghost" onClick={() => save('')}>Quitar</Button>}
      </div>
      <div className="mt-3 text-xs text-white/45">¿No la tienes? Entra a <button className="inline-flex items-center gap-1 text-violet-300" onClick={() => api('app.openExternal', { url: 'https://the-odds-api.com/' })}>the-odds-api.com <ExternalLink size={11} /></button> → "Get API Key" → plan Starter (gratis) → te llega por email. El plan gratis da ~500 créditos/mes; la app actualiza cada {settings?.oddsApiRefreshMin} min solo para ligas con partidos próximos.</div>
    </Card>
  );
}

function AssistantSettings() {
  const { settings, setSettings, toast } = useStore();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  if (!settings) return null;
  const saveKey = async (k: string) => {
    setBusy(true);
    try { setSettings(await api<Settings>('settings.setAnthropicKey', { key: k })); setKey(''); toast('ok', k ? 'Asistente activado' : 'Clave del asistente eliminada'); }
    catch (e: any) { toast('error', e.message); } finally { setBusy(false); }
  };
  const update = async (patch: Record<string, unknown>) => { try { setSettings(await api('settings.update', { assistant: patch })); } catch (e: any) { toast('error', e.message); } };
  return (
    <Card className="p-5">
      <div className="mb-2 flex items-center gap-2 font-display text-xl"><Bot size={20} /> Asistente con IA <Badge color={settings.anthropicKeySet ? 'green' : 'gray'}>{settings.anthropicKeySet ? `Activo (${settings.anthropicKeyMasked})` : 'Desactivado'}</Badge></div>
      <p className="mb-3 text-sm text-white/60">Un chat dentro de la app que explica cada ajuste, revisa tu simulación y sugiere configuraciones (que tú decides aplicar). Funciona con Claude de Anthropic y tu propia clave de API, que se paga por uso.</p>
      <div className="flex gap-2">
        <input className="input font-mono text-sm" type="password" placeholder="Pega aquí tu clave de Anthropic (sk-ant-…)" value={key} onChange={e => setKey(e.target.value.trim())} />
        <Button onClick={() => saveKey(key)} disabled={!key || busy}>{busy ? <Spinner /> : 'Probar y guardar'}</Button>
        {settings.anthropicKeySet && <Button variant="ghost" onClick={() => saveKey('')}>Quitar</Button>}
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <label className="block"><div className="mb-1 text-xs text-white/60">Modelo</div>
          <select className="input" value={settings.assistant.model} onChange={e => update({ model: e.target.value })}>
            {settings.assistantModels.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <div className="mt-1 text-[11px] text-white/40">Haiku cuesta fracciones de centavo por pregunta y basta para explicar ajustes. Opus razona mejor pero cuesta más (unos centavos por pregunta).</div>
        </label>
        <div className="text-xs leading-relaxed text-white/45">Cómo conseguir la clave: entra a <button className="inline-flex items-center gap-1 text-violet-300" onClick={() => api('app.openExternal', { url: 'https://console.anthropic.com/' })}>console.anthropic.com <ExternalLink size={11} /></button> → crea una cuenta → añade saldo en <i>Billing</i> → <i>API Keys</i> → <i>Create Key</i>. La clave se guarda cifrada en esta computadora y solo se usa para el chat.</div>
      </div>
    </Card>
  );
}

function Sports() {
  const { settings, setSettings, toast } = useStore();
  const [s, setS] = useState<Settings | null>(settings);
  useEffect(() => setS(settings), [settings]);
  if (!s) return null;
  const save = async (patch: Partial<Settings>) => { try { setSettings(await api('settings.update', patch)); } catch (e: any) { toast('error', e.message); } };
  return (
    <Card className="p-5">
      <div className="mb-3 font-display text-xl">Deportes y mercados</div>
      <div className="grid gap-2 md:grid-cols-3 lg:grid-cols-5">
        {Object.keys(LEAGUE_NAMES).map(k => (
          <div key={k} className="flex items-center justify-between rounded-xl border border-white/10 px-3 py-2"><span className="text-sm">{LEAGUE_NAMES[k]}</span><Toggle checked={!!s.sports[k]} onChange={v => save({ sports: { ...s.sports, [k]: v } })} /></div>
        ))}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-4">
        {[['moneyline', 'Ganador / 1X2'], ['spreads', 'Hándicap (NBA/NFL)'], ['totals', 'Totales (NBA/NFL)']].map(([k, l]) => (
          <div key={k} className="flex items-center justify-between rounded-xl border border-white/10 px-3 py-2"><span className="text-sm">{l}</span><Toggle checked={!!s.marketTypes[k]} onChange={v => save({ marketTypes: { ...s.marketTypes, [k]: v } })} /></div>
        ))}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <NumField label="Ventana de partidos (horas hacia adelante)" value={s.hoursAhead} onChange={v => save({ hoursAhead: v })} suffix="h" hint="Cuántas horas hacia adelante se analizan partidos. Más horas = más mercados donde buscar oportunidades (48 h es un buen valor)." />
        <NumField label="Actualizar The Odds API cada" value={s.oddsApiRefreshMin} onChange={v => save({ oddsApiRefreshMin: v })} suffix="min" hint="Cada cuánto se piden cuotas nuevas a The Odds API. Más bajo = más preciso pero gasta más créditos del plan (gratis: ~500 al mes)." />
      </div>
    </Card>
  );
}

function SourcesStatus() {
  const [st, setSt] = useState<any>(null);
  useEffect(() => { const load = () => api('data.sources').then(setSt).catch(() => {}); load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []);
  if (!st) return null;
  return (
    <Card className="p-5">
      <div className="mb-3 font-display text-xl">Estado de las fuentes de datos</div>
      <div className="grid gap-2 text-sm md:grid-cols-2">
        <div className="flex justify-between rounded-lg bg-white/[0.03] px-3 py-2"><span>Libro de órdenes en vivo (WebSocket)</span><span className={st.feed.status === 'en vivo' ? 'text-up' : 'text-amber-300'}>{st.feed.status} · {st.feed.tokens} activos{st.feed.lastMsg ? ` · ${timeAgo(st.feed.lastMsg)}` : ''}</span></div>
        <div className="flex justify-between rounded-lg bg-white/[0.03] px-3 py-2"><span>The Odds API</span><span className={st.odds.enabled ? (st.odds.error ? 'text-down' : 'text-up') : 'text-white/45'}>{st.odds.enabled ? st.odds.error || `ok · ${st.odds.remaining ?? '?'} créditos` : 'sin clave'}</span></div>
        <div className="flex justify-between rounded-lg bg-white/[0.03] px-3 py-2"><span>Restricción geográfica</span><span className={st.geo?.blocked ? 'text-down' : 'text-up'}>{st.geo ? (st.geo.blocked ? `bloqueado (${st.geo.country})` : `permitido (${st.geo.country ?? '?'})`) : '…'}</span></div>
        <div className="flex justify-between rounded-lg bg-white/[0.03] px-3 py-2"><span>Catálogo actualizado</span><span className="text-white/70">{st.catalogUpdatedAt ? timeAgo(st.catalogUpdatedAt) : '…'}</span></div>
        {Object.entries(st.sources as Record<string, any>).sort().map(([k, v]) => (
          <div key={k} className="flex justify-between rounded-lg bg-white/[0.03] px-3 py-2"><span className="text-white/70">{k.replace('poly:', 'Polymarket · ').replace('espn:', 'ESPN · ').toUpperCase()}</span><span className={v.ok ? 'text-up' : 'text-down'} title={v.error}>{v.ok ? `ok${v.games != null ? ` · ${v.games} partidos` : ''}` : 'error'}</span></div>
        ))}
      </div>
    </Card>
  );
}

function Security() {
  const { toast } = useStore();
  const [f, setF] = useState({ oldPassword: '', newPassword: '', confirm: '' });
  const [dir, setDir] = useState('');
  useEffect(() => { api<string>('app.dataDir').then(setDir).catch(() => {}); }, []);
  const change = async () => {
    if (f.newPassword !== f.confirm) return toast('error', 'Las contraseñas nuevas no coinciden');
    try { await api('auth.changePassword', f); toast('ok', 'Contraseña cambiada'); setF({ oldPassword: '', newPassword: '', confirm: '' }); } catch (e: any) { toast('error', e.message); }
  };
  return (
    <Card className="p-5">
      <div className="mb-3 font-display text-xl">Seguridad y datos</div>
      <div className="grid gap-3 md:grid-cols-4">
        <input className="input" type="password" placeholder="Contraseña actual" value={f.oldPassword} onChange={e => setF({ ...f, oldPassword: e.target.value })} />
        <input className="input" type="password" placeholder="Nueva contraseña" value={f.newPassword} onChange={e => setF({ ...f, newPassword: e.target.value })} />
        <input className="input" type="password" placeholder="Repite la nueva" value={f.confirm} onChange={e => setF({ ...f, confirm: e.target.value })} />
        <Button onClick={change} disabled={!f.oldPassword || !f.newPassword}>Cambiar contraseña</Button>
      </div>
      <div className="mt-3 text-xs text-white/45">Tus datos (usuarios, ajustes, historial y claves cifradas) se guardan solo en esta computadora: <span className="font-mono text-white/60">{dir}</span></div>
    </Card>
  );
}
