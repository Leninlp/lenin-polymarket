// Asistente con IA (Claude) dentro de la app. Responde dudas sobre la app y la situación actual
// del usuario. NO ejecuta compras ni cambia ajustes: solo puede PROPONER cambios, que el usuario aplica.
import Anthropic from '@anthropic-ai/sdk';
import { BOT_HELP, GENERAL_HELP, PRESETS, ASSISTANT_MODELS } from './help.js';

const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);
const EDITABLE = new Set(Object.keys(BOT_HELP));

// Prompt de sistema estable (se guarda en caché): conocimiento de la app.
const SYSTEM = `Eres el asistente integrado en "LENIN Polymarket", una app de escritorio que analiza mercados deportivos de Polymarket y tiene un bot que compra y vende (en simulación o con dinero real).

Responde SIEMPRE en español, de forma clara, breve y amable, para alguien sin formación técnica. Usa ejemplos con números cuando ayuden.

Cómo funciona la app:
- Mercados: partidos de NBA, NFL, fútbol europeo, MLS y tenis ATP de Polymarket, con precios en vivo (WebSocket).
- Probabilidad justa (modelo): ${GENERAL_HELP.fair} En la NFL los hándicaps/totales solo se valoran en la misma línea que la casa. Si no hay ninguna casa, se usa un modelo por récord (confianza baja).
- ${GENERAL_HELP.edgeNet}
- ${GENERAL_HELP.fee}
- ${GENERAL_HELP.actions}
- ${GENERAL_HELP.brier}
- ${GENERAL_HELP.modeSim}
- ${GENERAL_HELP.modeReal}
- ${GENERAL_HELP.oddsApi}
- Las órdenes reales son a mercado con precio límite (FAK), nunca quedan colgadas. El bot solo funciona con la app abierta.

Ajustes del bot (nombre interno: explicación):
${Object.entries(BOT_HELP).map(([k, v]) => `- ${k} ("${v.label}"): ${v.text}`).join('\n')}

Perfiles rápidos: ${Object.values(PRESETS).map(p => `${p.label}: ${p.text}`).join(' | ')}

Reglas:
- Usa los datos del bloque "Estado actual" para responder sobre la situación del usuario (no inventes cifras).
- Si recomiendas cambiar ajustes del bot, llama a la herramienta proponer_ajustes con los valores exactos; el usuario verá un botón para aplicarlos. Usa decimales para porcentajes (ej. 0.03 = 3 pp, 0.25 = 25%). Nunca propongas cambiar el modo (simulación/real) ni encender el bot.
- Sé honesto: ningún modelo garantiza ganancias; Polymarket suele estar bien calibrado; operar sin ventaja real solo paga comisiones. Recomienda probar en simulación y revisar "Análisis → Rendimiento del modelo" antes de usar dinero real.
- No eres un asesor financiero licenciado: explica opciones y riesgos, y deja la decisión de cuánto dinero arriesgar al usuario.
- Nunca pidas ni repitas claves privadas o claves de API.`;

const TOOLS = [{
  name: 'proponer_ajustes',
  description: 'Propone al usuario cambios en los ajustes del bot. No los aplica: la app muestra un botón para que el usuario confirme. Úsala solo cuando recomiendes valores concretos.',
  input_schema: {
    type: 'object',
    properties: {
      cambios: { type: 'object', description: `Objeto con los ajustes a cambiar. Claves permitidas: ${[...EDITABLE].join(', ')}. Porcentajes en decimales.` },
      motivo: { type: 'string', description: 'Explicación breve de por qué se recomiendan estos valores.' },
    },
    required: ['cambios', 'motivo'],
  },
}];

function cleanProposal(input) {
  const out = {};
  for (const [k, v] of Object.entries(input?.cambios || {})) {
    if (!EDITABLE.has(k)) continue;
    if (k === 'minConfidence') { if (['baja', 'media', 'alta'].includes(v)) out[k] = v; continue; }
    if (typeof v === 'boolean') { out[k] = v; continue; }
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) out[k] = n;
  }
  return Object.keys(out).length ? { changes: out, reason: String(input?.motivo || '') } : null;
}

export class Assistant {
  constructor(log) { this.log = log; this.client = null; }

  setKey(key) { this.client = key ? new Anthropic({ apiKey: key, maxRetries: 2, timeout: 120_000 }) : null; }
  get ready() { return !!this.client; }

  async test(model) {
    if (!this.client) throw new Error('Falta la clave de Anthropic.');
    try {
      await this.client.models.retrieve(model);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error('la clave no es válida (revísala en console.anthropic.com).');
      if (e instanceof Anthropic.PermissionDeniedError) throw new Error('la clave no tiene permiso para este modelo.');
      if (e instanceof Anthropic.APIConnectionError) throw new Error('no hay conexión con Anthropic.');
      throw e;
    }
    return true;
  }

  // history: [{role:'user'|'assistant', text}] ; context: objeto con el estado actual de la app.
  async chat({ history, context, model }) {
    if (!this.client) throw new Error('El asistente no está activado. Pega tu clave de Anthropic en Ajustes.');
    if (!ASSISTANT_MODELS.some(m => m.id === model)) model = ASSISTANT_MODELS[0].id;
    const msgs = history.slice(-12).map(m => ({ role: m.role, content: String(m.text || '').slice(0, 4000) })).filter(m => m.content);
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') throw new Error('Escribe una pregunta.');
    while (msgs.length && msgs[0].role !== 'user') msgs.shift();
    // El estado actual (cambia en cada pregunta) va en el último mensaje, después del prefijo en caché.
    const last = msgs[msgs.length - 1];
    last.content = [
      { type: 'text', text: `Estado actual de la app (JSON):\n${JSON.stringify(context)}` },
      { type: 'text', text: last.content },
    ];

    const proposals = [];
    let text = '';
    for (let i = 0; i < 3; i++) {
      const params = {
        model,
        max_tokens: 16000,
        system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
        tools: TOOLS,
        output_config: { effort: 'low' },
        messages: msgs,
      };
      if (FALLBACK_MODELS.has(model)) { params.betas = ['server-side-fallback-2026-07-01']; params.fallbacks = 'default'; }
      let res;
      try {
        res = await this.client.beta.messages.create(params);
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError) throw new Error('La clave de Anthropic no es válida.');
        if (e instanceof Anthropic.PermissionDeniedError) throw new Error('Tu clave de Anthropic no tiene permiso para este modelo.');
        if (e instanceof Anthropic.RateLimitError) throw new Error('Demasiadas preguntas seguidas o sin saldo en Anthropic. Intenta en un momento.');
        if (e instanceof Anthropic.BadRequestError) throw new Error('Petición rechazada por Anthropic: ' + e.message);
        if (e instanceof Anthropic.APIError) throw new Error(`Error de Anthropic (${e.status ?? 'red'}): ${e.message}`);
        throw e;
      }
      if (res.stop_reason === 'refusal') return { text: 'No puedo ayudar con esa pregunta. Prueba a reformularla.', proposals };
      for (const b of res.content) if (b.type === 'text') text += (text ? '\n\n' : '') + b.text;
      const uses = res.content.filter(b => b.type === 'tool_use');
      if (res.stop_reason !== 'tool_use' || !uses.length) break;
      msgs.push({ role: 'assistant', content: res.content });
      msgs.push({
        role: 'user',
        content: uses.map(u => {
          const p = u.name === 'proponer_ajustes' ? cleanProposal(u.input) : null;
          if (p) proposals.push(p);
          return { type: 'tool_result', tool_use_id: u.id, content: p ? 'Propuesta mostrada al usuario con un botón para aplicarla.' : 'Propuesta inválida: revisa las claves y valores.', ...(p ? {} : { is_error: true }) };
        }),
      });
    }
    return { text: text || 'Listo.', proposals };
  }
}
