import { useState } from 'react';
import { api } from '../api';
import { useStore } from '../store';
import { Button, Spinner } from '../ui';

export default function Login() {
  const { auth, setAuth } = useStore();
  const [mode, setMode] = useState<'login' | 'register'>(auth.hasUsers ? 'login' : 'register');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'register' && password !== confirm) return setError('Las contraseñas no coinciden.');
    setBusy(true);
    try {
      const u = await api<{ username: string }>(mode === 'login' ? 'auth.login' : 'auth.register', { username, password });
      setAuth({ loading: false, hasUsers: true, user: { username: u.username } });
    } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="grid w-full max-w-4xl items-center gap-10 md:grid-cols-2">
        <div className="text-center md:text-left">
          <img src="./assets/logo.png" alt="LENIN" className="mx-auto w-64 drop-shadow-[0_0_35px_rgba(168,85,247,0.6)] md:mx-0" />
          <h1 className="font-display glow-text mt-6 text-4xl font-bold">Tu Analizador Polymarket</h1>
          <p className="mt-2 text-white/60">Predicciones con cuotas profesionales, oportunidades en tiempo real y un bot con take-profit y stop-loss.</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-7">
          <div className="font-display text-2xl font-semibold">{mode === 'login' ? 'Iniciar sesión' : 'Crear tu usuario'}</div>
          {mode === 'register' && <p className="text-sm text-white/55">Este usuario es local, de esta computadora. Tu contraseña también cifra las claves de tus cuentas de Polymarket: si la olvidas, tendrás que volver a añadirlas.</p>}
          <label className="block"><div className="mb-1 text-xs text-white/60">Usuario</div><input className="input" value={username} onChange={e => setUsername(e.target.value)} autoFocus /></label>
          <label className="block"><div className="mb-1 text-xs text-white/60">Contraseña</div><input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} /></label>
          {mode === 'register' && <label className="block"><div className="mb-1 text-xs text-white/60">Repite la contraseña</div><input className="input" type="password" value={confirm} onChange={e => setConfirm(e.target.value)} /></label>}
          {error && <div className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</div>}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? <Spinner /> : mode === 'login' ? 'Entrar' : 'Crear y entrar'}</Button>
          <button type="button" className="w-full text-center text-sm text-violet-300 hover:text-violet-200" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
            {mode === 'login' ? '¿Primera vez? Crea un usuario' : '¿Ya tienes usuario? Inicia sesión'}
          </button>
        </form>
      </div>
    </div>
  );
}
