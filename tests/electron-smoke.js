/* eslint-disable @typescript-eslint/no-var-requires, no-console */
/**
 * Abre la aplicación de verdad, como la instalada: Electron, la interfaz compilada y el API dentro del
 * mismo proceso, con datos en memoria. Comprueba el aislamiento de la ventana y que puede usar el API.
 *
 *   npm run build && npm run test:electron      (en Linux sin pantalla: xvfb-run -a npm run test:electron)
 *
 * Con CAPTURAS=carpeta guarda además imágenes de las pantallas principales.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const { startMongoDouble } = require('./helpers/mongo-double');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'battiolab-electron-'));
app.setPath('userData', dir);
process.env.BATTIOLAB_EMBEDDED_API = 'true';
delete process.env.ELECTRON_IS_DEV;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (what, fn) => {
  for (let i = 0; i < 100; i += 1) {
    if (await fn()) return;
    await wait(150);
  }
  throw new Error(`No ocurrió a tiempo: ${what}`);
};

const run = async () => {
  const double = await startMongoDouble();
  process.env.MONGODB_URI = double.uri;
  require('../main');
  await until('abrir la ventana', () => BrowserWindow.getAllWindows()[0]);
  const win = BrowserWindow.getAllWindows()[0];
  const page = (fn, ...args) => win.webContents.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`);
  const text = () => page(() => document.body.innerText);
  const open = async (hash, expected) => {
    await page((h) => void (location.hash = h), hash);
    await until(`mostrar "${expected}"`, async () => (await text()).includes(expected));
  };
  const shot = async (name) => {
    if (!process.env.CAPTURAS) return;
    await wait(900); // animaciones
    fs.mkdirSync(process.env.CAPTURAS, { recursive: true });
    fs.writeFileSync(path.join(process.env.CAPTURAS, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  const step = async (name, fn) => {
    await fn();
    console.log(`ok  ${name}`);
  };

  await step('la interfaz carga desde app://battiolab', async () => {
    await until('mostrar el acceso', async () => (await text()).includes('Inicia sesión'));
    assert.strictEqual(await page(() => location.origin), 'app://battiolab');
  });
  await step('la página no tiene acceso a Node ni a Electron', async () => {
    assert.deepStrictEqual(await page(() => [typeof window.require, typeof window.process, typeof window.module, typeof window.electron]), Array(4).fill('undefined'));
    const prefs = win.webContents.getLastWebPreferences();
    assert.deepStrictEqual([prefs.nodeIntegration, prefs.contextIsolation, prefs.sandbox], [false, true, true]);
  });
  await step('la política de contenido impide ejecutar texto y conectarse a otros sitios', async () => {
    const blocked = await page(async () => {
      const out = {};
      const script = document.createElement('script');
      script.textContent = 'window.inyectado = true';
      document.body.append(script);
      out.inline = window.inyectado === undefined;
      out.fetch = await fetch('https://example.com').then(() => false, () => true);
      return out;
    });
    assert.deepStrictEqual(blocked, { inline: true, fetch: true });
  });
  await step('no se leen archivos fuera de la carpeta de la interfaz', async () => {
    const status = await page(async () => Promise.all(['/../package.json', '/%2e%2e/package.json', '/..%2fmain.js', '/no-existe.js'].map((u) => fetch(u).then((r) => r.status, () => 0))));
    assert.ok(status.every((s) => s !== 200), String(status));
    assert.strictEqual(await page(() => fetch('file:///etc/hosts').then(() => 'abierto', () => 'bloqueado')), 'bloqueado');
  });
  await step('la ventana no navega a otros sitios ni concede permisos', async () => {
    await page(() => void (location.href = 'https://example.com/'));
    await wait(500);
    assert.ok(win.webContents.getURL().startsWith('app://battiolab/'));
    assert.strictEqual(await page(() => navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'concedido', () => 'negado')), 'negado');
    assert.strictEqual(await page(() => window.open('app://battiolab/')), null);
  });
  await step('crea la cuenta administradora y entra desde la interfaz', async () => {
    await open('#/register', 'Crea la cuenta del administrador');
    await page(() => {
      const values = { name: 'Ana Ruiz', email: 'ana@taller.co', 'new-password': 'clave-segura-1' };
      const set = (input, value) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      document.querySelectorAll('form input').forEach((input) => set(input, values[input.autocomplete] || 'principal'));
      document.querySelector('form button[type=submit]').click();
    });
    await until('entrar', async () => /Buen(os|as)/.test(await text()));
  });
  await step('registra una venta y muestra su documento', async () => {
    const sale = await page(async () => {
      const { token } = JSON.parse(localStorage.getItem('user'));
      const api = async (method, url, body) => {
        const r = await fetch(`http://localhost:3006/api${url}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (!r.ok) throw new Error((await r.json()).message);
        return r.json();
      };
      await api('PUT', '/settings/company', { legalName: 'Movilidad Eléctrica del Caribe S.A.S.', tradeName: 'Battiolab', nit: '901234567', address: 'Calle 7 # 12-34', city: 'Riohacha', phone: '3005551234', email: 'ventas@example.com', resolutionNumber: '18764000001234', resolutionDate: '2026-01-15', resolutionPrefix: 'FE', resolutionFrom: 1, resolutionTo: 5000, resolutionValidUntil: '2028-01-15' });
      const client = await api('POST', '/clients', { name: 'María Epiayú', documentType: 'CC', document: '1118800123', phone: '3015559876', email: 'maria@example.com', address: 'Carrera 15 # 8-20', city: 'Riohacha' });
      const scooter = await api('POST', '/products', { name: 'Scooter eléctrico urbano 500 W', sku: 'SC-500', category: 'Scooters', price: 3490000, priceIncludesTax: true, stock: 6, minStock: 2 });
      const battery = await api('POST', '/products', { name: 'Batería de litio 48 V 15 Ah', sku: 'BAT-4815', category: 'Baterías', price: 1150000, stock: 4, minStock: 5 });
      return api('POST', '/sales', { client: { id: client._id }, items: [{ productId: scooter._id, quantity: 1 }, { productId: battery._id, quantity: 2 }], paymentForm: 'contado', paymentMethod: 'Transferencia' });
    });
    assert.strictEqual(sale.number, 'FE1');
    await open('#/dashboard/sales/list', 'FE1');
    await shot('facturas');
    await page(() => [...document.querySelectorAll('tbody tr, [role=row]')].find((r) => r.innerText.includes('FE1')).click());
    await until('abrir el detalle', () => page(() => [...document.querySelectorAll('button')].some((b) => /factura/i.test(b.innerText) && /ver|imprimir/i.test(b.innerText))));
    await page(() => [...document.querySelectorAll('button')].find((b) => /factura/i.test(b.innerText) && /ver|imprimir/i.test(b.innerText)).click());
    await until('mostrar el documento', () => page(() => document.querySelector('iframe')?.contentDocument?.body?.innerText.includes('FE1')));
    const doc = await page(() => document.querySelector('iframe').contentDocument.body.innerText);
    assert.match(doc, /no se ha transmitido a la DIAN/);
    await shot('factura');
  });
  await step('guarda la configuración y un respaldo en la carpeta de datos', async () => {
    assert.match(fs.readFileSync(path.join(dir, 'config.env'), 'utf8'), /JWT_SECRET=[0-9a-f]{96}/);
    await until('crear el respaldo', () => fs.existsSync(path.join(dir, 'backups')) && fs.readdirSync(path.join(dir, 'backups')).some((f) => f.endsWith('.json')));
  });
};

const finish = (code) => {
  BrowserWindow.getAllWindows().forEach((w) => w.destroy());
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Electron puede tener archivos abiertos; es una carpeta temporal
  }
  app.exit(code);
};
run().then(
  () => finish(0),
  (error) => {
    console.error(error);
    finish(1);
  }
);
