// Almacenamiento local: usuarios, sesión, bóveda cifrada (claves privadas) y datos por usuario.
// Todo vive en la carpeta de datos de la app (fuera del repositorio).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { uid } from './util.js';

const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function scrypt(password, salt) {
  return crypto.scryptSync(String(password).normalize('NFKC'), salt, 32, SCRYPT);
}

function encrypt(key, obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return { v: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}

function decrypt(key, box) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
  d.setAuthTag(Buffer.from(box.tag, 'base64'));
  const out = Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]);
  return JSON.parse(out.toString('utf8'));
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

// Escritura atómica: primero a un temporal y luego renombrar, para no corromper datos si se cierra la app.
function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, file);
}

export const DEFAULT_SETTINGS = {
  sports: { nba: true, nfl: true, epl: true, lal: true, ucl: true, sea: true, bun: true, fl1: true, mls: true, atp: true },
  marketTypes: { moneyline: true, spreads: true, totals: true },
  hoursAhead: 36,
  // Asistente con IA (Claude). Se activa cuando el usuario pega su clave de Anthropic.
  assistant: { enabled: false, model: 'claude-haiku-5-5' },
  oddsApiRefreshMin: 60,
  bot: {
    enabled: false,
    mode: 'sim', // 'sim' | 'real'
    budgetSim: 100, // presupuesto del modo simulación
    budgetReal: 20, // presupuesto del modo real
    minOrderFallback: true, // comprar el mínimo de Polymarket si Kelly da menos
    preset: 'personalizado',
    maxPerTrade: 50,
    minEdge: 0.03, // ventaja neta mínima (3 puntos) tras comisión y spread
    minConfidence: 'media', // 'baja' | 'media' | 'alta'
    kellyFraction: 0.25,
    takeProfit: 0.25, // vender si la ganancia es >= 25%
    stopLoss: 0.35, // vender si la pérdida es >= 35%
    exitAtFairValue: true, // vender cuando el precio alcanza la probabilidad justa del modelo
    exitBeforeStart: false, // cerrar posiciones antes de que empiece el partido
    minMinutesBeforeStart: 10,
    maxOpenPositions: 10,
    maxPerEvent: 100,
    dailyLossLimit: 100,
    minPrice: 0.08,
    maxPrice: 0.92,
    minLiquidityUsd: 300,
    maxSpread: 0.04,
    slippage: 0.01,
    scanIntervalSec: 10,
  },
};

function deepMerge(base, over) {
  if (!over || typeof over !== 'object') return structuredClone(base);
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const k of Object.keys(over)) {
    if (base && typeof base[k] === 'object' && !Array.isArray(base[k]) && base[k] !== null) out[k] = deepMerge(base[k], over[k]);
    else out[k] = over[k];
  }
  return out;
}

export class Store {
  constructor(root) {
    this.root = root;
    this.usersFile = path.join(root, 'users.json');
    this.session = null; // { userId, username, key }
  }

  // ---------- Usuarios ----------
  listUsers() { return readJson(this.usersFile, []); }
  hasUsers() { return this.listUsers().length > 0; }

  register(username, password) {
    username = String(username || '').trim();
    if (!/^[\p{L}\p{N}_.\- ]{3,32}$/u.test(username)) throw new Error('Usuario inválido (3-32 caracteres, letras, números, punto, guion).');
    if (String(password || '').length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
    const users = this.listUsers();
    if (users.some(u => u.username.toLowerCase() === username.toLowerCase())) throw new Error('Ese usuario ya existe.');
    const user = {
      id: uid(),
      username,
      authSalt: crypto.randomBytes(16).toString('base64'),
      vaultSalt: crypto.randomBytes(16).toString('base64'),
      createdAt: new Date().toISOString(),
    };
    user.authHash = scrypt(password, Buffer.from(user.authSalt, 'base64')).toString('base64');
    users.push(user);
    writeJson(this.usersFile, users);
    const key = scrypt(password, Buffer.from(user.vaultSalt, 'base64'));
    this.session = { userId: user.id, username: user.username, key };
    this.saveVault({ accounts: [], oddsApiKey: '' });
    this.saveSettings(DEFAULT_SETTINGS);
    return { id: user.id, username: user.username };
  }

  login(username, password) {
    const user = this.listUsers().find(u => u.username.toLowerCase() === String(username || '').trim().toLowerCase());
    if (!user) throw new Error('Usuario o contraseña incorrectos.');
    const h = scrypt(password, Buffer.from(user.authSalt, 'base64'));
    if (!crypto.timingSafeEqual(h, Buffer.from(user.authHash, 'base64'))) throw new Error('Usuario o contraseña incorrectos.');
    const key = scrypt(password, Buffer.from(user.vaultSalt, 'base64'));
    this.session = { userId: user.id, username: user.username, key };
    this.loadVault(); // valida que la bóveda se puede abrir
    return { id: user.id, username: user.username };
  }

  changePassword(oldPassword, newPassword) {
    this.requireSession();
    if (String(newPassword || '').length < 8) throw new Error('La nueva contraseña debe tener al menos 8 caracteres.');
    const users = this.listUsers();
    const user = users.find(u => u.id === this.session.userId);
    const h = scrypt(oldPassword, Buffer.from(user.authSalt, 'base64'));
    if (!crypto.timingSafeEqual(h, Buffer.from(user.authHash, 'base64'))) throw new Error('La contraseña actual no es correcta.');
    const vault = this.loadVault();
    user.authSalt = crypto.randomBytes(16).toString('base64');
    user.vaultSalt = crypto.randomBytes(16).toString('base64');
    user.authHash = scrypt(newPassword, Buffer.from(user.authSalt, 'base64')).toString('base64');
    writeJson(this.usersFile, users);
    this.session.key = scrypt(newPassword, Buffer.from(user.vaultSalt, 'base64'));
    this.saveVault(vault);
  }

  logout() {
    if (this.session?.key) this.session.key.fill(0);
    this.session = null;
  }

  requireSession() {
    if (!this.session) throw new Error('Sesión no iniciada.');
    return this.session;
  }

  userDir() { return path.join(this.root, 'users', this.requireSession().userId); }
  file(name) { return path.join(this.userDir(), name); }

  // ---------- Bóveda cifrada ----------
  loadVault() {
    const s = this.requireSession();
    const box = readJson(this.file('vault.enc.json'), null);
    if (!box) return { accounts: [], oddsApiKey: '' };
    try { return decrypt(s.key, box); } catch { throw new Error('No se pudo abrir la bóveda cifrada (contraseña incorrecta o archivo dañado).'); }
  }
  saveVault(v) { writeJson(this.file('vault.enc.json'), encrypt(this.requireSession().key, v)); }

  // ---------- Ajustes ----------
  loadSettings() { return deepMerge(DEFAULT_SETTINGS, readJson(this.file('settings.json'), {})); }
  saveSettings(s) { writeJson(this.file('settings.json'), deepMerge(DEFAULT_SETTINGS, s)); }

  // ---------- Datos genéricos por usuario ----------
  load(name, fallback) { return readJson(this.file(name), fallback); }
  save(name, obj) { writeJson(this.file(name), obj); }
  append(name, line) {
    fs.mkdirSync(this.userDir(), { recursive: true });
    fs.appendFileSync(this.file(name), JSON.stringify(line) + '\n');
  }
  readLines(name, limit = 500) {
    try {
      const lines = fs.readFileSync(this.file(name), 'utf8').trim().split('\n').filter(Boolean);
      return lines.slice(-limit).map(l => JSON.parse(l));
    } catch { return []; }
  }
}
