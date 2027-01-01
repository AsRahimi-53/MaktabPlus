const { app, BrowserWindow, Menu, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const FIXED_PORT = 41955;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

let staticServer = null;
let mainWindow = null;

function createDistServer(distDir) {
  const resolvedDist = path.resolve(distDir);
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://localhost:${FIXED_PORT}`);
    let relPath = '/';
    try {
      relPath = decodeURIComponent(reqUrl.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }
    if (relPath === '/') relPath = '/index.html';

    const safeRel = path.normalize(relPath).replace(/^([/\\]|(\.\.[/\\]))+/, '');
    let filePath = path.resolve(resolvedDist, safeRel);
    const isInsideDist = filePath === resolvedDist || filePath.startsWith(resolvedDist + path.sep);

    if (!isInsideDist || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(resolvedDist, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const baseName = path.basename(filePath).toLowerCase();
    const noCache = ext === '.html' || ext === '.webmanifest' || baseName === 'sw.js' || baseName.startsWith('workbox-');
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': noCache ? 'no-cache' : 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function startDistServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = createDistServer(distDir);

    server.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        const fallbackServer = createDistServer(distDir);
        fallbackServer.on('error', reject);
        fallbackServer.listen(0, 'localhost', () => {
          const addr = fallbackServer.address();
          const port = typeof addr === 'object' && addr ? addr.port : FIXED_PORT;
          staticServer = fallbackServer;
          resolve(`http://localhost:${port}`);
        });
        return;
      }
      reject(err);
    });

    server.listen(FIXED_PORT, 'localhost', () => {
      staticServer = server;
      resolve(`http://localhost:${FIXED_PORT}`);
    });
  });
}

async function createMainWindow() {
  const iconPath = fs.existsSync(path.join(__dirname, '..', 'dist', 'pwa-512x512.png'))
    ? path.join(__dirname, '..', 'dist', 'pwa-512x512.png')
    : path.join(__dirname, '..', 'public', 'pwa-512x512.png');

  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'MaktabPlus — د ښوونځيو او مدرسو مديريتي سيستم',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#EEF4F3',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) {
      mainWindow.maximize();
      mainWindow.show();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.startsWith('http://localhost:') ||
      url.startsWith('http://127.0.0.1:') ||
      url.startsWith('https://accounts.google.com/') ||
      url.startsWith('https://decoded-reality-jn2tx.firebaseapp.com/') ||
      url.startsWith('blob:') ||
      url === 'about:blank'
    ) {
      return { action: 'allow' };
    }
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    const distDir = path.join(__dirname, '..', 'dist');
    const url = await startDistServer(distDir);
    await mainWindow.loadURL(url);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    void createMainWindow();
  });

  app.on('window-all-closed', () => {
    if (staticServer) {
      staticServer.close();
      staticServer = null;
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
}
