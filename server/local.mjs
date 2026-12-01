// Servidor local sin Electron (modo desarrollo/navegador y base para un futuro VPS).
// Escucha SOLO en 127.0.0.1 y acepta peticiones únicamente desde la interfaz de Vite.
//   node server/local.mjs            -> API en http://127.0.0.1:5174
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { WebSocketServer } from 'ws';
import { Core } from '../electron/core/core.js';
import { buildApi, callApi } from '../electron/api.js';

const PORT = Number(process.env.LENIN_PORT || 5174);
const ALLOWED_ORIGINS = new Set(['http://localhost:5173', 'http://127.0.0.1:5173']);
const dataDir = process.env.LENIN_DATA || path.join(os.homedir(), '.lenin-polymarket-dev', 'data');

const clients = new Set();
const core = new Core(dataDir, (channel, data) => {
  const msg = JSON.stringify({ channel, data });
  for (const ws of clients) if (ws.readyState === 1) ws.send(msg);
});
const API = buildApi();

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  if (!ALLOWED_ORIGINS.has(origin)) { res.writeHead(403); return res.end('Origen no permitido'); }
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.method !== 'POST' || req.url !== '/api') { res.writeHead(404); return res.end(); }
  let body = '';
  req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
  req.on('end', async () => {
    let parsed;
    try { parsed = JSON.parse(body || '{}'); } catch { res.writeHead(400); return res.end(); }
    const out = await callApi(API, core, parsed.method, parsed.args);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(out));
  });
});

const wss = new WebSocketServer({ server, path: '/events', verifyClient: info => ALLOWED_ORIGINS.has(info.origin) });
wss.on('connection', ws => { clients.add(ws); ws.on('close', () => clients.delete(ws)); });

server.listen(PORT, '127.0.0.1', () => console.log(`LENIN motor local en http://127.0.0.1:${PORT} (datos: ${dataDir})`));
process.on('SIGINT', () => { core.shutdown(); process.exit(0); });
