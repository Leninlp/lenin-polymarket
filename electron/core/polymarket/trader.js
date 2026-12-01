// Conexión con la cuenta de Polymarket mediante el SDK oficial (@polymarket/client).
// La clave privada solo vive en memoria mientras la sesión está abierta; en disco va cifrada.
import { createSecureClient, createPublicClient, OrderSide, OrderType, AssetType } from '@polymarket/client';
import { privateKey as pkSigner } from '@polymarket/client/viem';

const toNum = v => (v == null ? 0 : Number(typeof v === 'bigint' ? v.toString() : String(v)));

function errMsg(e) {
  const m = e?.message || String(e);
  if (/insufficient/i.test(m)) return 'Saldo o liquidez insuficiente: ' + m;
  if (/geoblock|restricted|region/i.test(m)) return 'Operación bloqueada por restricción geográfica: ' + m;
  return m;
}

export function normalizeKey(k) {
  const s = String(k || '').trim();
  if (!s) return '';
  const hex = s.startsWith('0x') ? s.slice(2) : s;
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error('La clave privada debe tener 64 caracteres hexadecimales (con o sin 0x).');
  return '0x' + hex.toLowerCase();
}

export function normalizeAddress(a) {
  const s = String(a || '').trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(s)) throw new Error('Dirección inválida: debe empezar con 0x y tener 42 caracteres.');
  return s;
}

const publicClient = createPublicClient();

export class Trader {
  constructor(log) {
    this.log = log;
    this.client = null;
    this.account = null; // cuenta de la bóveda {id,name,wallet,privateKey?}
    this.identity = null;
  }

  get canTrade() { return !!this.client; }

  // Conecta una cuenta. Si no tiene clave privada queda en modo "solo lectura".
  async connect(account) {
    this.disconnect();
    this.account = account;
    if (!account.privateKey) {
      this.identity = { wallet: account.wallet, signer: null, walletType: 'solo lectura' };
      return this.identity;
    }
    try {
      this.client = await createSecureClient({
        signer: pkSigner(account.privateKey),
        ...(account.wallet ? { wallet: account.wallet } : {}),
      });
      const a = this.client.account || {};
      this.identity = { wallet: String(a.wallet || account.wallet), signer: String(a.signer || ''), walletType: String(a.walletType ?? '') };
      return this.identity;
    } catch (e) {
      this.client = null;
      throw new Error('No se pudo conectar con Polymarket: ' + errMsg(e));
    }
  }

  disconnect() { this.client = null; this.identity = null; this.account = null; }

  get wallet() { return this.identity?.wallet || this.account?.wallet || null; }

  async balance() {
    if (!this.client) return null;
    const r = await this.client.fetchBalanceAllowance({ assetType: AssetType.COLLATERAL });
    return toNum(r.balance) / 1e6;
  }

  async approvals() {
    if (!this.client?.fetchTradingApprovalsState) return null;
    try {
      const s = await this.client.fetchTradingApprovalsState({});
      return { ok: !!s.isFullyApproved, missing: s.missing };
    } catch (e) { return { ok: null, error: errMsg(e) }; }
  }

  async setupApprovals() {
    if (!this.client) throw new Error('La cuenta no tiene clave privada.');
    const r = await this.client.setupTradingApprovals();
    if (r?.wait) await r.wait();
    return true;
  }

  // Posiciones abiertas (también funciona en cuentas de solo lectura).
  async positions() {
    const user = this.wallet;
    if (!user) return [];
    const client = this.client || publicClient;
    const page = await client.listPositions({ user, pageSize: 200 }).firstPage();
    return (page.items || []).map(p => ({
      assetId: String(p.assetId),
      conditionId: String(p.conditionId),
      title: p.title || '',
      slug: p.eventSlug || p.slug || '',
      outcome: p.outcome || '',
      size: toNum(p.currentSize),
      avgPrice: toNum(p.avgPrice),
      cost: toNum(p.totalCostUsdc),
      currentPrice: toNum(p.currentPrice),
      value: toNum(p.currentValue),
      pnl: toNum(p.unrealizedPnl),
      pnlPct: toNum(p.percentPnl),
      realizedPnl: toNum(p.realizedPnl),
      redeemable: !!p.redeemable,
      status: String(p.status || ''),
      icon: p.icon || '',
      endDate: p.endDate || null,
    })).filter(p => p.size > 0.0001);
  }

  async portfolioValue() {
    const user = this.wallet;
    if (!user) return null;
    try {
      const r = await (this.client || publicClient).fetchPortfolioValue({ user });
      return toNum(r?.value ?? r);
    } catch { return null; }
  }

  // Compra a mercado (FAK) gastando "usd", sin pagar más de maxPrice por acción.
  async buy({ assetId, usd, maxPrice }) {
    if (!this.client) throw new Error('Cuenta sin clave privada: no puede operar.');
    const r = await this.client.placeMarketOrder({
      assetId, side: OrderSide.BUY, amount: usd.toFixed(2), maxSpend: usd.toFixed(2), maxPrice: String(maxPrice), orderType: OrderType.FAK,
    });
    return this.parseOrder(r, 'BUY');
  }

  // Venta a mercado (FAK) de "shares" acciones, sin vender por debajo de minPrice.
  async sell({ assetId, shares, minPrice }) {
    if (!this.client) throw new Error('Cuenta sin clave privada: no puede operar.');
    const r = await this.client.placeMarketOrder({
      assetId, side: OrderSide.SELL, shares: (Math.floor(shares * 100) / 100).toFixed(2), minPrice: String(minPrice), orderType: OrderType.FAK,
    });
    return this.parseOrder(r, 'SELL');
  }

  parseOrder(r, side) {
    if (!r?.ok) return { ok: false, error: `${r?.code || 'RECHAZADA'}: ${r?.message || 'orden rechazada'}` };
    let making = toNum(r.makingAmount), taking = toNum(r.takingAmount);
    // Por seguridad: si vinieran en unidades base (6 decimales) se convierten a unidades normales.
    if (making > 1e6 && taking > 1e6) { making /= 1e6; taking /= 1e6; }
    // BUY: entregamos USD (making) y recibimos acciones (taking). SELL: al revés.
    const shares = side === 'BUY' ? taking : making;
    const usd = side === 'BUY' ? making : taking;
    return { ok: true, orderId: r.orderId, status: r.status, shares, usd, price: shares > 0 ? usd / shares : null };
  }

  async cancelAll() {
    if (!this.client) return null;
    try { return await this.client.cancelAll(); } catch (e) { this.log.warn('cancelAll:', e.message); return null; }
  }
}

export { errMsg };
