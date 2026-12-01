// Métodos del motor que la interfaz puede llamar (compartido por Electron y el servidor local).
export function buildApi({ openExternal } = {}) {
  return {
    'auth.status': c => c.authStatus(),
    'auth.register': (c, a) => c.register(a),
    'auth.login': (c, a) => c.login(a),
    'auth.logout': c => c.logout(),
    'auth.changePassword': (c, a) => c.changePassword(a),
    'settings.get': c => c.getSettings(),
    'settings.update': (c, a) => c.updateSettings(a),
    'settings.setOddsKey': (c, a) => c.setOddsKey(a),
    'settings.setAnthropicKey': (c, a) => c.setAnthropicKey(a),
    'settings.presets': c => c.presets(),
    'settings.applyPreset': (c, a) => c.applyPreset(a),
    'assistant.ask': (c, a) => c.askAssistant(a),
    'accounts.list': c => c.listAccounts(),
    'accounts.add': (c, a) => c.addAccount(a),
    'accounts.remove': (c, a) => c.removeAccount(a),
    'accounts.select': (c, a) => c.selectAccount(a),
    'accounts.verify': c => c.verifyAccount(),
    'accounts.setupApprovals': c => c.setupApprovals(),
    'data.catalog': c => c.catalogSnapshot(),
    'data.refresh': async c => { await c.refreshCatalog(); return c.catalogSnapshot(); },
    'data.opportunities': c => c.opportunities().slice(0, 300),
    'data.game': (c, a) => c.gameDetail(a),
    'data.history': (c, a) => c.priceHistory(a),
    'data.portfolio': c => c.portfolioSummary(),
    'data.refreshAccount': async c => { await c.refreshAccount(); return c.portfolioSummary(); },
    'data.activity': (c, a) => c.activity(a),
    'data.predictions': c => c.predictionStats(),
    'data.sources': c => c.sourcesStatus(),
    'bot.status': c => c.bot.status(),
    'bot.setEnabled': (c, a) => { c.updateSettings({ bot: { enabled: !!a.enabled } }); c.bot.activity('info', a.enabled ? 'Bot ENCENDIDO' : 'Bot apagado'); return c.bot.status(); },
    'bot.kill': async c => { await c.bot.killSwitch(); return c.bot.status(); },
    'bot.resetSim': c => { c.bot.resetSim(); return c.portfolioSummary(); },
    'trade.buy': (c, a) => c.manualBuy(a),
    'trade.sell': (c, a) => c.manualSell(a),
    'trade.sellExternal': (c, a) => c.sellExternal(a),
    'app.openExternal': (_c, a) => { if (openExternal && /^https:\/\//.test(a.url)) openExternal(a.url); return true; },
    'app.dataDir': c => c.dataDir,
  };
}

export async function callApi(api, core, method, args) {
  const fn = api[method];
  if (!fn) return { ok: false, error: 'Método no permitido: ' + method };
  try {
    return { ok: true, data: await fn(core, args || {}) };
  } catch (e) {
    core?.log.warn(`API ${method}:`, e.message);
    return { ok: false, error: e.message || String(e) };
  }
}
