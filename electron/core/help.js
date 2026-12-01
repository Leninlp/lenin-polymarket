// Explicaciones de cada ajuste y perfiles rápidos. Lo usan la interfaz (texto bajo cada campo)
// y el asistente con IA (como conocimiento de la app). Sin dependencias: se importa desde ambos lados.

export const BOT_HELP = {
  budgetSim: { label: 'Presupuesto (simulación)', text: 'Dinero ficticio con el que juega el bot en modo simulación. Es lo máximo que puede tener invertido a la vez. Cambiarlo no reinicia la simulación: usa "Reiniciar simulación" para empezar de cero con este monto.' },
  budgetReal: { label: 'Presupuesto (real)', text: 'Dinero REAL de tu cuenta de Polymarket que el bot puede tener invertido a la vez. Aunque tengas más saldo, nunca usará más que esto. Empieza con poco.' },
  maxPerTrade: { label: 'Límite por operación', text: 'Lo máximo que el bot gasta en una sola compra (incluida la comisión). Con presupuestos pequeños, ponlo en 20-25% del presupuesto para poder tener varias posiciones.' },
  maxPerEvent: { label: 'Máximo por partido', text: 'Lo máximo que el bot invertirá en un mismo partido, sumando todos sus mercados (ganador, hándicap, totales). Evita que un solo juego decida tu día.' },
  dailyLossLimit: { label: 'Pérdida diaria máxima', text: 'Si las operaciones cerradas hoy suman esta pérdida, el bot deja de comprar hasta mañana (sigue vigilando las ventas). Es tu freno de seguridad.' },
  minEdge: { label: 'Ventaja neta mínima', text: 'Cuánto tiene que superar la probabilidad del modelo al precio de compra más la comisión, en puntos porcentuales. Ej.: modelo 55% y precio 51¢ + 1¢ de comisión = 3 pp de ventaja. Más bajo = más compras pero de menor calidad; por debajo de 2 pp suele ser ruido.' },
  minConfidence: { label: 'Confianza mínima', text: 'Qué tan respaldada debe estar la probabilidad. Alta: hay casas profesionales (Pinnacle/Betfair, requiere The Odds API) y las fuentes coinciden. Media: al menos una casa de apuestas (ej. DraftKings). Baja: solo el modelo propio por récord, poco fiable.' },
  kellyFraction: { label: 'Fracción de Kelly', text: 'El criterio de Kelly calcula qué parte del presupuesto apostar según la ventaja: más ventaja = apuesta más grande. Usar el Kelly completo es muy arriesgado si el modelo se equivoca, por eso se usa una fracción: 25% es conservador, 50% es moderado. Siempre respeta el límite por operación.' },
  minOrderFallback: { label: 'Comprar el mínimo si Kelly da menos', text: 'Polymarket exige al menos 5 acciones por orden. Con presupuestos pequeños, Kelly suele dar menos que eso y el bot no compraría nunca. Activado: compra el mínimo permitido (sin pasar tus otros límites).' },
  maxOpenPositions: { label: 'Posiciones abiertas máx.', text: 'Cuántas apuestas puede tener abiertas a la vez. Con $20 y $5 por operación, 4 es el máximo útil.' },
  takeProfit: { label: 'Take-profit', text: 'Vende automáticamente cuando la posición gana este porcentaje (ya descontada la comisión de venta). Más bajo = ventas más frecuentes y dinero libre antes para nuevas compras.' },
  stopLoss: { label: 'Stop-loss', text: 'Vende automáticamente si la posición pierde este porcentaje, para cortar pérdidas. Muy bajo = vende por movimientos normales del precio; muy alto = arriesga más.' },
  exitAtFairValue: { label: 'Vender al alcanzar el valor justo', text: 'Si el precio de venta llega a la probabilidad que calculó el modelo, la ventaja ya se capturó y el bot vende con ganancia.' },
  exitBeforeStart: { label: 'Cerrar antes del inicio del partido', text: 'Vende las posiciones unos minutos antes de que empiece el juego. Evita el riesgo en vivo y libera dinero, pero renuncia a cobrar el resultado completo.' },
  minPrice: { label: 'Precio mínimo', text: 'No compra resultados más baratos que esto. Los muy baratos (ej. 5¢) son apuestas improbables con mucho riesgo.' },
  maxPrice: { label: 'Precio máximo', text: 'No compra resultados más caros que esto. Los muy caros (ej. 95¢) ganan poco y una sorpresa cuesta mucho.' },
  minLiquidityUsd: { label: 'Liquidez mínima cerca del precio', text: 'Dólares disponibles a la venta cerca del mejor precio. Mercados con poca liquidez tienen precios poco fiables y es difícil salir. Con órdenes de $5, $100-150 es suficiente.' },
  maxSpread: { label: 'Spread máximo', text: 'Diferencia entre el mejor precio de compra y de venta. Si es grande, pierdes ese margen solo con entrar y salir.' },
  slippage: { label: 'Deslizamiento', text: 'Cuánto peor que el precio visto se acepta pagar (o recibir) si el precio se mueve al ejecutar la orden. Protege de pagar de más.' },
  minMinutesBeforeStart: { label: 'No comprar a menos de', text: 'No abre posiciones cuando falta menos de este tiempo para el partido (las cuotas cambian mucho con alineaciones de última hora).' },
  scanIntervalSec: { label: 'Escanear cada', text: 'Cada cuántos segundos el bot revisa las oportunidades. Los precios llegan en tiempo real igual; esto solo controla cada cuánto decide comprar.' },
};

export const GENERAL_HELP = {
  modeSim: 'Simulación: el bot opera contra los precios y el libro reales de Polymarket, pero con dinero ficticio. Sirve para probar reglas sin riesgo.',
  modeReal: 'Real: el bot usa dinero de tu cuenta de Polymarket. Requiere una cuenta con clave privada y escribir ACEPTO.',
  fair: 'Probabilidad justa (modelo): se calcula quitando el margen ("vig") a las cuotas de casas de apuestas y combinándolas; las casas profesionales pesan más.',
  edgeNet: 'Ventaja neta = probabilidad del modelo − (precio de compra + comisión taker de Polymarket).',
  fee: 'Comisión de Polymarket al comprar/vender contra el libro: tasa × precio × (1 − precio) por acción. En deportes la tasa es 5%.',
  actions: 'Señales: Comprar (cumple todas las reglas), Vigilar (tiene ventaja pero falla alguna regla), Evitar (sin ventaja), Sin datos (no hay fuente externa).',
  brier: 'Brier score: mide la calidad de las probabilidades (más bajo = mejor). Se compara el del modelo con el del mercado para saber si el modelo aporta algo.',
  hoursAhead: 'Ventana de partidos: cuántas horas hacia adelante se analizan partidos.',
  oddsApi: 'The Odds API: clave gratuita (500 créditos/mes) que añade cuotas de Pinnacle y Betfair, las fuentes más fiables.',
};

// Perfiles rápidos. Los montos se calculan sobre el presupuesto del modo activo.
const r2 = x => Math.round(x * 100) / 100;
export const PRESETS = {
  conservador: {
    label: 'Conservador',
    text: 'Pocas compras y muy seleccionadas. Ideal para dinero real al empezar.',
    build: B => ({ maxPerTrade: r2(Math.max(3, B * 0.15)), maxPerEvent: r2(Math.max(3, B * 0.15)), dailyLossLimit: r2(Math.max(2, B * 0.2)), minEdge: 0.04, minConfidence: 'media', kellyFraction: 0.25, minOrderFallback: true, maxOpenPositions: 4, takeProfit: 0.25, stopLoss: 0.3, exitAtFairValue: true, exitBeforeStart: true, minPrice: 0.2, maxPrice: 0.8, minLiquidityUsd: 200, maxSpread: 0.03, slippage: 0.01, minMinutesBeforeStart: 15, scanIntervalSec: 10 }),
  },
  equilibrado: {
    label: 'Equilibrado',
    text: 'Punto medio entre cantidad y calidad de las compras.',
    build: B => ({ maxPerTrade: r2(Math.max(3, B * 0.2)), maxPerEvent: r2(Math.max(3, B * 0.2)), dailyLossLimit: r2(Math.max(3, B * 0.25)), minEdge: 0.03, minConfidence: 'media', kellyFraction: 0.35, minOrderFallback: true, maxOpenPositions: 5, takeProfit: 0.2, stopLoss: 0.3, exitAtFairValue: true, exitBeforeStart: false, minPrice: 0.15, maxPrice: 0.85, minLiquidityUsd: 150, maxSpread: 0.03, slippage: 0.01, minMinutesBeforeStart: 10, scanIntervalSec: 10 }),
  },
  activo: {
    label: 'Activo',
    text: 'Más movimiento: compra con ventajas desde 2 pp y vende antes. Más operaciones, cada una con menos ventaja.',
    build: B => ({ maxPerTrade: r2(Math.max(5, B * 0.25)), maxPerEvent: r2(Math.max(5, B * 0.25)), dailyLossLimit: r2(Math.max(3, B * 0.3)), minEdge: 0.02, minConfidence: 'media', kellyFraction: 0.5, minOrderFallback: true, maxOpenPositions: 4, takeProfit: 0.15, stopLoss: 0.25, exitAtFairValue: true, exitBeforeStart: true, minPrice: 0.2, maxPrice: 0.8, minLiquidityUsd: 100, maxSpread: 0.03, slippage: 0.01, minMinutesBeforeStart: 10, scanIntervalSec: 5 }),
  },
};

export const ASSISTANT_MODELS = [
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 — económico (recomendado)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 — equilibrado' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 — más capaz, más caro' },
];
