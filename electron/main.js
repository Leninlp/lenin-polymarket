// LENIN Polymarket — ventana de escritorio (Electron). El motor corre en este proceso y la
// interfaz habla con él solo a través de un puente IPC con métodos permitidos.
import { app, BrowserWindow, Menu, shell, ipcMain } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Core } from './core/core.js';
import { buildApi, callApi } from './api.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEV = !!process.env.LENIN_DEV;

let win = null;
let core = null;

const API = buildApi({ openExternal: url => shell.openExternal(url) });

function push(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send('push', channel, data);
}

ipcMain.handle('api', (_e, method, args) => callApi(API, core, method, args));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    core = new Core(path.join(app.getPath('userData'), 'data'), push);
    Menu.setApplicationMenu(null);
    win = new BrowserWindow({
      width: 1500, height: 950, minWidth: 1100, minHeight: 700, backgroundColor: '#0b0614', title: 'LENIN Polymarket',
      icon: path.join(__dirname, '..', 'assets', 'icon.png'), autoHideMenuBar: true, show: false,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
    });
    win.once('ready-to-show', () => { win.maximize(); win.show(); });
    if (DEV) win.loadURL('http://localhost:5173');
    else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    // Diagnóstico: errores de la interfaz al archivo de registro.
    win.webContents.on('did-finish-load', () => core.log.info('Interfaz cargada'));
    win.webContents.on('did-fail-load', (_e, code, desc) => core.log.error('Fallo al cargar la interfaz', code, desc));
    win.webContents.on('render-process-gone', (_e, d) => core.log.error('Proceso de interfaz terminado', d.reason));
    win.webContents.on('console-message', e => { if (e.level === 'error' || e.level === 3) core.log.warn('Consola UI:', e.message); });
    win.webContents.on('will-navigate', (e, url) => {
      if (DEV && url.startsWith('http://localhost:5173')) return;
      if (!url.startsWith('file://')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); }
    });
  });
  app.on('window-all-closed', () => { core?.shutdown(); app.quit(); });
}
