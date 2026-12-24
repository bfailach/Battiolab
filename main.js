const { app, BrowserWindow, dialog, protocol, session, shell } = require('electron');
const path = require('path');
const { ORIGIN, handleUi } = require('./electron/ui');
// Prefer environment-based detection to avoid loading ESM-only modules during tests
const isDev = (process.env.ELECTRON_IS_DEV === 'true') || (process.env.NODE_ENV === 'development');

function getStartUrl() {
  return isDev ? 'http://localhost:3000' : `${ORIGIN}/`;
}

// Hay que declararlo antes de que la aplicación esté lista
if (protocol) {
  protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
}

/** La ventana solo muestra la interfaz de Battiolab: nada más puede navegar en ella ni pedir permisos del equipo. */
function protect(contents) {
  const home = new URL(getStartUrl()).origin === 'null' ? ORIGIN : new URL(getStartUrl()).origin;
  const block = (event, url) => {
    if (!String(url).startsWith(`${home}/`)) event.preventDefault();
  };
  contents.on('will-navigate', (event, url) => block(event, event.url || url));
  contents.on('will-attach-webview', (event) => event.preventDefault());
  // Los enlaces externos se abren en el navegador, no dentro de la aplicación
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

/**
 * La aplicación instalada trae su propio API: lo inicia dentro de Electron con la
 * configuración de la carpeta de datos del usuario. En desarrollo y con `npm run app`
 * el API corre aparte, como siempre.
 */
const embeddedApi = () => Boolean(app && app.isPackaged) || process.env.BATTIOLAB_EMBEDDED_API === 'true';

async function startApi() {
  const { loadConfig } = require('./electron/config');
  const { file, env } = loadConfig(app.getPath('userData'));
  Object.entries(env).forEach(([k, v]) => {
    if (v !== '' && process.env[k] === undefined) process.env[k] = v;
  });

  for (;;) {
    try {
      await require('./server/start').start({ port: 3006, host: '127.0.0.1' });
      return true;
    } catch (error) {
      const portBusy = error && error.code === 'EADDRINUSE';
      const { response } = await dialog.showMessageBox({
        type: 'error',
        title: 'Battiolab ERP',
        message: portBusy ? 'El puerto 3006 ya está en uso' : 'No se pudo conectar con la base de datos',
        detail: portBusy
          ? 'Otra aplicación (o el servidor de Battiolab abierto con npm) está usando el puerto 3006. Ciérrala y reintenta.'
          : `Battiolab guarda los datos en MongoDB. Revisa que MongoDB esté instalado y en ejecución en este equipo, o escribe la cadena de conexión de tu base de datos en el archivo de configuración.\n\nArchivo: ${file}\n\nDetalle: ${error.message}`,
        buttons: ['Reintentar', 'Abrir configuración', 'Salir'],
        defaultId: 0,
        cancelId: 2,
        noLink: true
      });
      if (response === 2) return false;
      if (response === 1) {
        await shell.openPath(file);
        await dialog.showMessageBox({
          type: 'info',
          title: 'Battiolab ERP',
          message: 'Guarda el archivo de configuración y pulsa Aceptar para reintentar.',
          buttons: ['Aceptar']
        });
        // La nueva cadena de conexión se toma al reintentar
        Object.entries(loadConfig(app.getPath('userData')).env).forEach(([k, v]) => {
          if (v !== '') process.env[k] = v;
        });
      }
    }
  }
}

async function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#121029',
    title: 'Battiolab ERP',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      // La interfaz no usa APIs de Node: se aísla para reducir riesgos
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  });

  protect(mainWindow.webContents);

  const startUrl = getStartUrl();

  await mainWindow.loadURL(startUrl);

  if (isDev) {
    mainWindow.webContents.openDevTools();
  }
}

if (app && typeof app.whenReady === 'function') {
  // Una sola copia abierta: la segunda enfoca la ventana existente
  if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      const [win] = BrowserWindow.getAllWindows();
      if (win) {
        if (win.isMinimized()) win.restore();
        win.focus();
      }
    });

    app.whenReady().then(async () => {
      if (!isDev) protocol.handle('app', handleUi(path.join(__dirname, 'build')));
      // Cámara, micrófono, ubicación, notificaciones…: la interfaz no los usa
      session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => callback(false));
      if (embeddedApi() && !(await startApi())) {
        app.quit();
        return;
      }
      await createWindow();
    });
  }

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}

module.exports = { getStartUrl };
