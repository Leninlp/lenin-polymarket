# LENIN Polymarket 🔮

Analizador y bot de trading para los **mercados deportivos de Polymarket**. Hace cuatro cosas:

- Calcula la probabilidad justa de cada resultado a partir de cuotas profesionales sin margen.
- La compara con el precio que de verdad se puede ejecutar en el libro de órdenes, en vivo.
- Detecta oportunidades con ventaja neta después de comisiones.
- Opera solo, en **simulación** o con **dinero real**, con take-profit, stop-loss y límites de riesgo.

**Deportes de la fase 1:** NBA · NFL · Premier League · LaLiga · Champions League · Serie A · Bundesliga · Ligue 1 · MLS · Tenis ATP

> ⚠️ Ningún modelo garantiza ganancias. Usa primero el modo simulación. Revisa en **Análisis → Rendimiento del modelo** que el modelo supere al mercado antes de arriesgar dinero real. Respeta las condiciones de Polymarket y las leyes de tu país.

## ⬇️ Instalar (usuarios)

Descarga de **Releases** el archivo que prefieras:

- `LENIN-Polymarket-Instalador-X.X.X.exe`: se instala con acceso directo. Es la opción recomendada.
- `LENIN-Polymarket-Portable-X.X.X.exe`: se abre sin instalar.

La primera vez Windows puede decir "Windows protegió su PC", porque la app no está firmada. Pulsa **Más información → Ejecutar de todas formas**.

## 🚀 Primeros pasos

1. **Crea tu usuario.** Es local, solo existe en tu computadora. Tu contraseña cifra las claves de tus cuentas.
2. Ve a **Ajustes → Cuentas de Polymarket → Añadir cuenta**:
   - **Dirección de depósito:** en polymarket.com, perfil → *Deposit*. Es la dirección donde está tu saldo, **no** la "dirección del firmante".
   - **Clave privada:** polymarket.com → Ajustes → *Export Private Key*. Es opcional: sin ella la cuenta queda en solo lectura.
   - **No** hace falta crear "claves API del relayer". La app genera sola sus credenciales de trading.
   - Puedes añadir varias cuentas y cambiar entre ellas.
3. Opcional, pero recomendado: pega tu clave gratuita de **The Odds API** en Ajustes. La consigues en [the-odds-api.com](https://the-odds-api.com) → *Get API Key* → plan Starter. Añade Pinnacle y Betfair, que son las fuentes más fiables.
4. En **Bot Automatizado** elige un **perfil rápido** (Conservador, Equilibrado o Activo) o ajusta cada regla a mano. Cada ajuste tiene debajo una explicación de qué hace. Luego enciende el bot en **Simulación**.
   - La simulación y el modo real tienen **presupuestos separados**. Por ejemplo, $100 para probar y $20 de dinero real.
   - Con presupuestos pequeños, la opción **"Comprar el mínimo si Kelly da menos"** permite comprar las 5 acciones mínimas que exige Polymarket.
5. Opcional: activa el **Asistente** (Ajustes → Asistente con IA) con tu clave de [Anthropic](https://console.anthropic.com). Es un chat que explica cada ajuste, revisa tu simulación y sugiere configuraciones. Nunca compra ni cambia nada sin que tú lo confirmes.
6. Cuando los resultados lo justifiquen, cambia a **Real**. Te pide escribir `ACEPTO`.

## 🧠 Cómo decide

| Paso | Qué hace |
| --- | --- |
| Datos | Polymarket da los partidos y mercados (Gamma API) y el libro de órdenes en vivo por WebSocket, sin consultar cada X segundos. ESPN da DraftKings y los récords. The Odds API añade Pinnacle, Betfair y otras casas. |
| Probabilidad justa | Quita el margen de cada casa (método de potencia) y combina las casas ponderando más a las "sharp". Para hándicaps y totales de la NBA usa una distribución normal del margen. En la NFL solo valora la misma línea que la casa, porque los marcadores se concentran en 3 y 7. |
| Ventaja neta | `probabilidad − (precio de compra + comisión taker)`. La comisión real de cada mercado es `tasa × p × (1−p)`. |
| Filtros | Confianza de las fuentes, liquidez cerca del precio, spread, rango de precio y minutos antes del inicio. Si algo falla, explica por qué **no** compra. |
| Tamaño | Fracción de Kelly, con topes por operación, por partido y presupuesto total. |
| Venta | Take-profit, stop-loss, venta al alcanzar el valor justo del modelo, cierre opcional antes del inicio y liquidación al resolverse el mercado. |
| Seguridad | Pérdida diaria máxima, botón de parada de emergencia, comprobación geográfica oficial de Polymarket, órdenes FAK con precio límite (nunca quedan colgadas), reconciliación con la cuenta y registro de cada acción. |
| Evaluación | Al empezar cada partido guarda la probabilidad del modelo y la del mercado. Al resolverse calcula el Brier score y la calibración, para saber si la ventaja es real. |

## 🔐 Privacidad y seguridad

- Las claves privadas se guardan **cifradas con AES-256-GCM**. La llave se deriva de tu contraseña con scrypt.
- Todo queda en `%APPDATA%\LENIN Polymarket\data`, **fuera** de este repositorio.
- Cada persona que use la app tiene su propio usuario, sus cuentas y su historial.
- La interfaz no tiene acceso directo a Node. Solo puede llamar a una lista cerrada de funciones del motor.

## 🛠️ Desarrollo

Requisitos: **Node.js 24+** y **Git**.

```powershell
npm install
npm start          # compila la interfaz y abre la app
npm run dev        # modo desarrollo con recarga en caliente
npm test           # pruebas del motor (probabilidades, comisiones, simulación de órdenes)
npm run build      # genera el instalador y el portable en release/
```

Para probar sin Electron, ejecuta `npm run motor` (API local en `127.0.0.1:5174`) y `npx vite`, y abre `http://localhost:5173`.

### Estructura

```
electron/
  main.js            ventana de escritorio + puente IPC
  api.js             lista de métodos permitidos del motor
  core/
    core.js          orquestador (sesión, catálogo, oportunidades, portafolio)
    store.js         usuarios, bóveda cifrada, ajustes
    leagues.js       ligas y su mapeo entre fuentes
    polymarket/      Gamma, WebSocket de precios y marcadores, cuenta/órdenes (SDK oficial)
    data/            ESPN y The Odds API
    models/prob.js   de-vig, normal, Kelly, comisiones
    engine/          pricing (probabilidad justa), opportunities, bot
server/local.mjs     el mismo motor sin Electron (para desarrollo y un futuro servidor/VPS)
src/                 interfaz React + Tailwind
tests/               pruebas unitarias
```

## 🗺️ Próximas fases

- Servidor pequeño (VPS) para que el bot funcione 24/7 con la laptop apagada.
- Más modelos propios: Elo por deporte y Poisson/Dixon-Coles para goles y hándicaps de fútbol.
- Mercados de cripto (sube/baja), finanzas y otras categorías de Polymarket.
- Canje automático de posiciones ganadoras y alertas al móvil.
