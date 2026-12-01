// Prueba manual contra datos reales (no opera): node scripts/smoke-live.mjs <carpeta-temporal>
import { Core } from '../electron/core/core.js';
const dir = process.argv[2];
const core = new Core(dir, (ch, d) => { if (ch === 'toast') console.log('TOAST', d); });
await core.register({ username: 'prueba', password: 'clave-segura-123' });
core.updateSettings({ hoursAhead: 48 });
await new Promise(r => setTimeout(r, 25000));
const snap = core.catalogSnapshot();
console.log('juegos', snap.games.length, 'feed', core.feed.status, 'tokens', core.feed.wanted.size);
console.log('fuentes', JSON.stringify(snap.sources));
const byLeague = {};
for (const g of snap.games) byLeague[g.league] = (byLeague[g.league] || 0) + 1;
console.log(byLeague);
const withFair = snap.games.filter(g => g.markets.some(m => m.fair));
console.log('juegos con prob justa', withFair.length);
for (const g of withFair.slice(0, 4)) {
  console.log('---', g.title, new Date(g.startTime).toISOString(), g.sources.join(', '));
  for (const m of g.markets.slice(0, 4)) console.log('   ', m.type, m.line ?? '', m.outcomes.map((o, i) => `${o.label}: fair ${m.fair ? (m.fair.p[i] * 100).toFixed(1) : '-'}% conf ${m.fair?.confidence} bid ${o.top?.bid} ask ${o.top?.ask}`).join(' | '));
}
const opps = core.opportunities();
console.log('opps', opps.length, 'comprar', opps.filter(o => o.action === 'comprar').length, 'vigilar', opps.filter(o => o.action === 'vigilar').length);
for (const o of opps.slice(0, 8)) console.log(o.action, o.leagueName, o.label, '|', o.gameTitle, 'fair', (o.fair * 100).toFixed(1), 'ask', o.ask, 'edgeNet', o.edgeNet?.toFixed(3), o.confidence, o.reasons.join('; '));
core.shutdown();
process.exit(0);
