/* eslint-disable @typescript-eslint/no-var-requires */
/**
 * El API completo, con Mongoose y el controlador de MongoDB de verdad. Usa el servidor en memoria de
 * tests/helpers/mongo-double.js o, con TEST_MONGODB_URI, un MongoDB real (que se vacía).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'battiolab-'));
Object.assign(process.env, { NODE_ENV: 'test', JWT_SECRET: 'test-secret', UPLOAD_DIR: path.join(dir, 'uploads'), BACKUP_DIR: path.join(dir, 'backups') });
delete process.env.SITE_CODE;

const request = require('supertest');
const mongoose = require(require.resolve('mongoose', { paths: [path.join(__dirname, '..', 'server')] }));
const { startMongoDouble } = require('./helpers/mongo-double');
const app = require('../server/app');
const { start } = require('../server/start');
const { serialize, writeBackupFile } = require('../server/services/backup');
const model = (name) => mongoose.model(name);

// Con un MongoDB real, conectar y crear los índices puede tardar más que los 5 segundos que da Jest
jest.setTimeout(60000);

let double;
let server;
let admin;
let clerk;
let clientId;
let n = 0;

const call = (token) => (method, url, body) => {
  const r = request(app)[method](`/api${url}`);
  if (token) r.set('Authorization', `Bearer ${token}`);
  return body === undefined ? r : r.send(body);
};
const anonymous = call();
const PASSWORD = 'clave-segura-1';

const newProduct = async (over = {}) => {
  n += 1;
  const res = await admin('post', '/products', { name: `Batería ${n}`, sku: `BAT-${n}`, category: 'Baterías', price: 100000, stock: 10, ...over });
  expect(res.status).toBe(201);
  return res.body;
};
const sell = (items, over = {}) => clerk('post', '/sales', { client: { id: clientId }, items, paymentForm: 'contado', paymentMethod: 'Efectivo', ...over });
const stockOf = async (id) => (await model('Product').findById(id).lean()).stock;
const movements = (id, reason) => model('StockMovement').countDocuments({ product: id, reason });

beforeAll(async () => {
  if (!process.env.TEST_MONGODB_URI) double = await startMongoDouble();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  server = await start({ port: 0, mongoUri: process.env.TEST_MONGODB_URI || double.uri, backups: false });
  for (const name of Object.keys(mongoose.models)) await model(name).deleteMany({});

  const first = await anonymous('post', '/auth/register', { email: 'jefe@taller.co', password: PASSWORD, siteCode: 'principal', name: 'Jefa' });
  expect(first.body.user.role).toBe('admin');
  admin = call(first.body.token);
  await admin('post', '/users', { email: 'ventas@taller.co', password: PASSWORD, role: 'user' });
  const login = await anonymous('post', '/auth/login', { email: 'ventas@taller.co', password: PASSWORD });
  clerk = call(login.body.token);
  const client = await clerk('post', '/clients', { name: 'Ana Pérez', documentType: 'CC', document: '1020304050', phone: '3001234567' });
  clientId = client.body._id;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (double) await double.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('cuentas y sesiones', () => {
  test('después de la primera cuenta, el registro queda cerrado', async () => {
    expect((await anonymous('get', '/auth/registration')).body).toEqual({ needsSetup: false, open: false });
    const res = await anonymous('post', '/auth/register', { email: 'intruso@x.co', password: PASSWORD, siteCode: 'principal' });
    expect(res.status).toBe(403);
  });

  test('con código de sede en el servidor se abre solo para quien lo conoce, y como usuario', async () => {
    process.env.SITE_CODE = 'riohacha-01';
    try {
      expect((await anonymous('post', '/auth/register', { email: 'x@x.co', password: PASSWORD, siteCode: 'otra' })).status).toBe(400);
      const ok = await anonymous('post', '/auth/register', { email: 'ventas@otra.co', password: PASSWORD, siteCode: 'riohacha-01', role: 'admin' });
      expect(ok.status).toBe(201);
      expect(ok.body.user.role).toBe('user');
    } finally {
      delete process.env.SITE_CODE;
    }
  });

  test('desactivar una cuenta y cambiar su rol surten efecto en la sesión abierta, también tras reiniciar', async () => {
    const { body: account } = await admin('post', '/users', { email: 'temporal@taller.co', password: PASSWORD, role: 'admin' });
    const login = () => anonymous('post', '/auth/login', { email: 'temporal@taller.co', password: PASSWORD });
    const temporal = call((await login()).body.token);
    expect((await temporal('get', '/users')).status).toBe(200);

    // El rol viene de la base, no del token
    await model('User').updateOne({ _id: account.id }, { $set: { role: 'user' } });
    expect((await temporal('get', '/users')).status).toBe(403);

    await new Promise((r) => setTimeout(r, 5));
    await admin('patch', `/users/${account.id}`, { active: false });
    expect((await temporal('get', '/products')).status).toBe(401);
    expect((await model('User').findById(account.id).lean()).sessionsFrom).toBeInstanceOf(Date);
    expect((await login()).status).toBe(403);
  });

  test('un token firmado con las claves de ejemplo no sirve', async () => {
    const jwt = require('jsonwebtoken');
    const user = await model('User').findOne({ role: 'admin' }).lean();
    for (const secret of ['battiolab-dev-secret', 'cambia-esta-clave']) {
      const forged = jwt.sign({ id: user._id, role: 'admin', ts: Date.now() }, secret);
      expect((await call(forged)('get', '/users')).status).toBe(401);
      // Tampoco si el servidor quedó configurado con el valor de ejemplo
      process.env.JWT_SECRET = secret;
      try {
        expect((await call(forged)('get', '/users')).status).toBe(401);
      } finally {
        process.env.JWT_SECRET = 'test-secret';
      }
    }
  });

  test('bloquea los intentos repetidos sobre una cuenta, exista o no, sin afectar a las demás', async () => {
    for (const email of ['ventas@taller.co', 'nadie@taller.co']) {
      const codes = [];
      for (let i = 0; i < 9; i += 1) codes.push((await anonymous('post', '/auth/login', { email, password: 'incorrecta1' })).status);
      expect(codes).toEqual([...Array(8).fill(400), 429]);
    }
    expect((await anonymous('post', '/auth/login', { email: 'ventas@taller.co', password: PASSWORD })).status).toBe(429);
    expect((await anonymous('post', '/auth/login', { email: 'jefe@taller.co', password: PASSWORD })).status).toBe(200);
  });

  test('un filtro enviado como objeto no se interpreta como consulta', async () => {
    const res = await anonymous('post', '/auth/login', { email: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(400);
    expect((await clerk('get', '/products?category[$ne]=x')).body).toEqual([]);
  });

  test('una página web cualquiera no puede leer el API', async () => {
    const from = (origin) => request(app).get('/api/health').set('Origin', origin);
    for (const origin of ['null', 'https://ejemplo.com', 'file://']) expect((await from(origin)).headers['access-control-allow-origin']).toBeUndefined();
    expect((await from('app://battiolab')).headers['access-control-allow-origin']).toBe('app://battiolab');
  });
});

describe('permisos', () => {
  test('los salarios y datos del personal son solo de los administradores', async () => {
    const person = { name: 'Luis Gómez', documentType: 'CC', document: '79123456', email: 'luis@taller.co', phone: '3019876543', position: 'Técnico', department: 'Taller', hireDate: '2025-03-01', salary: 2500000 };
    const { body } = await admin('post', '/employees', person);
    for (const [method, url, data] of [['get', '/employees'], ['get', `/employees/${body._id}`], ['post', '/employees', person], ['put', `/employees/${body._id}`, { salary: 1 }], ['post', `/employees/${body._id}/terminate`, {}]]) {
      const res = await clerk(method, url, data);
      expect(res.status).toBe(403);
      expect(JSON.stringify(res.body)).not.toContain('2500000');
    }
    expect((await admin('get', '/employees')).body).toHaveLength(1);
  });

  test('configuración, cuentas y respaldos exigen administrador', async () => {
    for (const [method, url] of [['put', '/settings/company'], ['get', '/users'], ['post', '/users'], ['get', '/backup'], ['post', '/backup/restore']]) {
      expect((await clerk(method, url, method === 'get' ? undefined : {})).status).toBe(403);
    }
  });
});

describe('ventas', () => {
  test('calcula totales e IVA en el servidor y descuenta el inventario', async () => {
    const a = await newProduct({ price: 100000 });
    const b = await newProduct({ price: 119000, priceIncludesTax: true, stock: 3 });
    const c = await newProduct({ price: 33333, taxRate: 5 });
    const { status, body } = await sell([{ productId: a._id, quantity: 2 }, { productId: b._id, quantity: 1 }, { productId: c._id, quantity: 1, price: 33333 }], { total: 1, subtotal: 1 });
    expect(status).toBe(201);
    expect(body).toMatchObject({ subtotal: 333333, taxAmount: 58667, total: 392000, status: 'completed' });
    expect(body.taxes).toEqual([{ rate: 19, base: 300000, amount: 57000 }, { rate: 5, base: 33333, amount: 1667 }]);
    expect(await stockOf(a._id)).toBe(8);
    expect(await stockOf(b._id)).toBe(2);
  });

  test('ventas simultáneas: consecutivos seguidos, sin repetir, y sin vender lo que no hay', async () => {
    const p = await newProduct({ stock: 5 });
    const results = await Promise.all(Array.from({ length: 12 }, () => sell([{ productId: p._id, quantity: 1 }])));
    const ok = results.filter((r) => r.status === 201);
    expect(ok).toHaveLength(5);
    results.filter((r) => r.status !== 201).forEach((r) => expect(r.body.message).toMatch(/Stock insuficiente/));
    const sequence = ok.map((r) => Number(r.body.number.replace(/\D/g, ''))).sort((x, y) => x - y);
    expect(sequence).toEqual(sequence.map((_, i) => sequence[0] + i));
    expect(await stockOf(p._id)).toBe(0);
    expect(await movements(p._id, 'sale')).toBe(5);
  });

  test('repetir la misma petición devuelve la misma factura', async () => {
    const p = await newProduct();
    const requestId = 'b7c1a9f0-1111-4222-8333-abcdefabcdef';
    const results = await Promise.all([1, 2, 3].map(() => sell([{ productId: p._id, quantity: 2 }], { requestId })));
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 201]);
    expect(await stockOf(p._id)).toBe(8);
  });

  test('si un producto no alcanza, no queda nada descontado', async () => {
    const [a, b] = [await newProduct(), await newProduct({ stock: 1 })];
    const before = await model('Sale').countDocuments();
    expect((await sell([{ productId: a._id, quantity: 4 }, { productId: b._id, quantity: 2 }])).status).toBe(400);
    expect(await stockOf(a._id)).toBe(10);
    expect(await stockOf(b._id)).toBe(1);
    expect(await model('Sale').countDocuments()).toBe(before);
  });

  test('rechaza datos imposibles', async () => {
    const p = await newProduct();
    const line = { productId: p._id, quantity: 1 };
    const bad = [
      [[], {}],
      [[{ ...line, quantity: 0 }], {}],
      [[{ ...line, quantity: 1.5 }], {}],
      [[{ ...line, quantity: 1e9 }], {}],
      [[{ ...line, price: -1 }], {}],
      [[{ ...line, price: 'gratis' }], {}],
      [[{ productId: { $ne: null }, quantity: 1 }], {}],
      [[{ ...line, price: 1 }, { ...line, price: 2 }], {}],
      [[line], { paymentMethod: '' }],
      [[line], { paymentMethod: { a: 1 } }],
      [[line], { date: 'ayer' }],
      [[line], { date: '2999-01-01' }],
      [[line], { paymentForm: 'credito', creditDays: 1e9 }],
      [[line], { client: { id: 'x' } }]
    ];
    for (const [items, over] of bad) expect([(await sell(items, over)).status, over, items]).toEqual([400, over, items]);
    expect(await stockOf(p._id)).toBe(10);
  });

  test('la base rechaza un consecutivo repetido aunque lo intente otro servidor', async () => {
    const [last] = await model('Sale').find().sort({ sequence: -1 }).limit(1).lean();
    const copy = { ...last, _id: new mongoose.Types.ObjectId() };
    delete copy.requestId;
    await expect(model('Sale').create(copy)).rejects.toMatchObject({ code: 11000 });
  });

  const only = process.env.TEST_MONGODB_URI ? test.skip : test;
  only('si la factura no se puede guardar, devuelve el inventario', async () => {
    const p = await newProduct();
    jest.spyOn(console, 'error').mockImplementationOnce(() => undefined);
    double.failOnce((name, cmd) => name === 'insert' && cmd.insert === 'sales');
    expect((await sell([{ productId: p._id, quantity: 3 }])).status).toBe(500);
    expect(await stockOf(p._id)).toBe(10);
    expect((await sell([{ productId: p._id, quantity: 3 }])).status).toBe(201);
  });
});

describe('numeración con resolución', () => {
  const company = (over) => admin('put', '/settings/company', over);
  afterAll(() => company({ resolutionNumber: '', resolutionPrefix: '', resolutionFrom: 0, resolutionTo: 0, resolutionValidUntil: '' }));

  test('cada resolución empieza en su propio rango y no se sale de él', async () => {
    const p = await newProduct({ stock: 50 });
    const numbers = async (k) => {
      const out = [];
      for (let i = 0; i < k; i += 1) out.push((await sell([{ productId: p._id, quantity: 1 }])).body.number);
      return out;
    };
    await company({ resolutionNumber: '18764000001', resolutionPrefix: 'FE', resolutionFrom: 990, resolutionTo: 991, resolutionValidUntil: '2999-12-31' });
    expect(await numbers(3)).toEqual(['FE990', 'FE991', undefined]);

    // La nueva resolución trae otro prefijo y vuelve a empezar en 1
    await company({ resolutionNumber: '18764000002', resolutionPrefix: 'SETP', resolutionFrom: 1, resolutionTo: 500 });
    expect(await numbers(2)).toEqual(['SETP1', 'SETP2']);

    await company({ resolutionValidUntil: '2020-01-01' });
    const expired = await sell([{ productId: p._id, quantity: 1 }]);
    expect(expired.status).toBe(409);
    expect(expired.body.message).toMatch(/vencida/);
  });

  test('revisa el rango completo aunque llegue un solo extremo', async () => {
    await company({ resolutionFrom: 100, resolutionTo: 200, resolutionValidUntil: '' });
    expect((await company({ resolutionTo: 50 })).status).toBe(400);
    expect((await company({ resolutionFrom: 300 })).status).toBe(400);
    expect((await company({ resolutionValidUntil: 'mañana' })).status).toBe(400);
  });
});

describe('cartera y anulaciones', () => {
  const credit = async (product, quantity = 2) => (await sell([{ productId: product._id, quantity }], { paymentForm: 'credito', paymentMethod: undefined, creditDays: 30 })).body;

  test('una venta a crédito se cobra una sola vez', async () => {
    const p = await newProduct();
    const sale = await credit(p);
    expect(sale).toMatchObject({ status: 'pending', paidAt: null });
    expect(new Date(sale.dueDate) - new Date(sale.date)).toBe(30 * 86400000);

    expect((await clerk('post', `/sales/${sale.id}/pay`, {})).status).toBe(400);
    for (const date of ['nunca', '2999-01-01', '2020-01-01']) expect((await clerk('post', `/sales/${sale.id}/pay`, { paymentMethod: 'Efectivo', date })).status).toBe(400);

    const pays = await Promise.all(['Efectivo', 'Tarjeta', 'Transferencia'].map((paymentMethod) => clerk('post', `/sales/${sale.id}/pay`, { paymentMethod })));
    expect(pays.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await clerk('get', `/sales/${sale.id}`)).body).toMatchObject({ status: 'completed' });
  });

  test('el consumidor final no compra a crédito', async () => {
    const p = await newProduct();
    const { body: final } = await clerk('get', '/clients/final-consumer');
    const res = await sell([{ productId: p._id, quantity: 1 }], { client: { id: final._id }, paymentForm: 'credito' });
    expect(res.status).toBe(400);
    expect(await stockOf(p._id)).toBe(10);
  });

  test('anular repone el inventario una sola vez y numera la nota crédito', async () => {
    const p = await newProduct();
    const sale = (await sell([{ productId: p._id, quantity: 4 }])).body;
    const cancel = () => clerk('post', `/sales/${sale.id}/cancel`, { reason: 'Devolución del cliente' });
    expect((await clerk('post', `/sales/${sale.id}/cancel`, { reason: 'no' })).status).toBe(400);
    const results = await Promise.all([cancel(), cancel(), cancel()]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await stockOf(p._id)).toBe(10);
    expect(await movements(p._id, 'sale_cancelled')).toBe(1);
    const { body } = await clerk('get', `/sales/${sale.id}`);
    expect(body).toMatchObject({ status: 'cancelled', number: sale.number, creditNote: { reason: 'Devolución del cliente', user: 'ventas@taller.co' } });
    expect((await clerk('post', `/sales/${sale.id}/pay`, { paymentMethod: 'Efectivo' })).status).toBe(400);
  });

  test('anulaciones simultáneas: una nota crédito distinta para cada una', async () => {
    const p = await newProduct();
    const sales = [];
    for (let i = 0; i < 4; i += 1) sales.push((await sell([{ productId: p._id, quantity: 1 }])).body);
    const notes = await Promise.all(sales.map((s) => clerk('post', `/sales/${s.id}/cancel`, { reason: 'Error de digitación' })));
    expect(new Set(notes.map((r) => r.body.creditNote.number)).size).toBe(4);
    expect(await stockOf(p._id)).toBe(10);
  });

  test('el resumen del cliente cuenta solo las ventas vigentes', async () => {
    const sales = await model('Sale').find({ 'client.id': clientId, status: { $ne: 'cancelled' } }).lean();
    const client = await model('Client').findById(clientId).lean();
    expect(client.totalPurchases).toBe(sales.length);
    expect(client.totalSpent).toBe(sales.reduce((t, s) => t + s.total, 0));
  });
});

describe('inventario', () => {
  test('un conteo físico simultáneo con ventas no pierde movimientos', async () => {
    const p = await newProduct({ stock: 20 });
    await Promise.all([...Array.from({ length: 6 }, () => sell([{ productId: p._id, quantity: 1 }])), clerk('patch', `/products/${p._id}/stock`, { stock: 50 })]);
    const all = await model('StockMovement').find({ product: p._id }).lean();
    const total = all.reduce((t, m) => t + (m.type === 'out' ? -m.quantity : m.quantity), 0);
    expect(total).toBe(await stockOf(p._id));
    for (const stock of [-1, 1.5, '5', null]) expect((await clerk('patch', `/products/${p._id}/stock`, { stock })).status).toBe(400);
  });

  test('un lote suma al recibirse y resta una sola vez al eliminarse', async () => {
    const p = await newProduct({ stock: 0 });
    const lot = await clerk('post', '/lots', { productId: p._id, lotNumber: 'L-1', quantity: 5, unitCost: 1000 });
    expect(lot.status).toBe(201);
    expect((await clerk('post', '/lots', { productId: p._id, lotNumber: 'L-1', quantity: 5 })).status).toBe(400);
    expect(await stockOf(p._id)).toBe(5);
    expect((await clerk('delete', `/lots/${lot.body.id}`)).status).toBe(403);
    const gone = await Promise.all([1, 2].map(() => admin('delete', `/lots/${lot.body.id}`)));
    expect(gone.map((r) => r.status).sort()).toEqual([200, 404]);
    expect(await stockOf(p._id)).toBe(0);
  });

  test('no elimina un lote cuyas unidades ya se vendieron', async () => {
    const p = await newProduct({ stock: 0 });
    const { body: lot } = await clerk('post', '/lots', { productId: p._id, lotNumber: 'L-2', quantity: 3 });
    await sell([{ productId: p._id, quantity: 2 }]);
    expect((await admin('delete', `/lots/${lot.id}`)).status).toBe(400);
    expect((await clerk('get', `/lots?productId=${p._id}`)).body).toHaveLength(1);
    expect(await stockOf(p._id)).toBe(1);
  });

  test('un producto con ventas no se elimina', async () => {
    const p = await newProduct();
    await sell([{ productId: p._id, quantity: 1 }]);
    expect((await admin('delete', `/products/${p._id}`)).status).toBe(409);
  });
});

describe('respaldos', () => {
  const restore = (text) => admin('post', '/backup/restore?confirm=REEMPLAZAR').set('Content-Type', 'text/plain').send(text);
  const count = () => model('Sale').countDocuments();

  test('los automáticos se guardan uno por día', async () => {
    for (const iso of ['2026-01-01T08:00:00Z', '2026-01-02T08:00:00Z', '2026-01-02T12:00:00Z', '2026-01-02T18:00:00Z']) await writeBackupFile('auto', new Date(iso));
    const files = fs.readdirSync(process.env.BACKUP_DIR).filter((f) => f.includes('-auto-')).sort();
    expect(files).toEqual(['battiolab-auto-2026-01-01T08-00-00.json', 'battiolab-auto-2026-01-02T18-00-00.json']);
    if (process.platform !== 'win32') expect(fs.statSync(path.join(process.env.BACKUP_DIR, files[0])).mode & 0o077).toBe(0);
  });

  const only = process.env.TEST_MONGODB_URI ? test.skip : test;
  only('si la restauración falla a la mitad, vuelven los datos anteriores', async () => {
    const { text } = await admin('get', '/backup').buffer(true).parse((res, cb) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => cb(null, data));
    }).then((r) => ({ text: r.body }));
    const before = await count();
    jest.spyOn(console, 'error').mockImplementationOnce(() => undefined);
    double.failOnce((name, cmd) => name === 'insert' && cmd.insert === 'sales');
    const res = await restore(text);
    expect(res.status).toBe(500);
    expect(res.body.message).toMatch(/siguen como estaban/);
    expect(await count()).toBe(before);
  });

  test('restaura todo, conserva los tipos y cierra las sesiones', async () => {
    const login = await anonymous('post', '/auth/login', { email: 'jefe@taller.co', password: PASSWORD });
    admin = call(login.body.token);
    const backup = await require('../server/services/backup').createBackup();
    const text = serialize(backup);
    const before = await count();
    const p = await newProduct();
    await sell([{ productId: p._id, quantity: 1 }]);
    expect(await count()).toBe(before + 1);

    await new Promise((r) => setTimeout(r, 5));
    expect((await restore(text)).status).toBe(200);
    expect(await count()).toBe(before);
    const sale = await model('Sale').findOne().lean();
    expect(sale.date).toBeInstanceOf(Date);
    expect((await admin('get', '/users')).status).toBe(401);
    const again = await anonymous('post', '/auth/login', { email: 'jefe@taller.co', password: PASSWORD });
    expect(again.status).toBe(200);
  });
});
