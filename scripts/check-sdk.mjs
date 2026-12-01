// Verifica que las lecturas públicas del SDK funcionan (sin credenciales).
import { Trader } from '../electron/core/polymarket/trader.js';
const t = new Trader({ warn: console.warn, info() {}, error: console.error });
await t.connect({ wallet: '0x0000000000000000000000000000000000000001' });
console.log('identidad', t.identity);
console.log('posiciones', (await t.positions()).length);
console.log('valor', await t.portfolioValue());
