/* eslint-disable @typescript-eslint/no-var-requires */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';

const request = require('supertest');
// El mismo mongoose que usa el servidor (server/node_modules si existe, si no el de la raíz)
const { ObjectId } = require(require.resolve('mongoose', { paths: [require('path').join(__dirname, '..', 'server')] })).mongo;
const app = require('../server/app');
const { signToken } = require('../server/middleware/auth');
const { mockAccounts } = require('./helpers/accounts');
const { serialize, parseBackup, summarize, FORMAT } = require('../server/services/backup');

const sample = (users = [{ _id: new ObjectId(), email: 'a@b.co', role: 'admin', active: true }]) => ({
  format: FORMAT,
  version: 1,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  collections: { users, sales: [{ _id: new ObjectId(), total: 1000, date: new Date('2026-11-30T00:00:00Z') }] },
  uploads: { 'a.webp': 'AAAA' }
});

describe('respaldos', () => {
  beforeAll(() => mockAccounts({ u1: { role: 'user' }, a1: { role: 'admin' } }));

  test('conserva fechas e identificadores al ida y vuelta', () => {
    const original = sample();
    const back = parseBackup(serialize(original));
    expect(back.collections.sales[0].date).toBeInstanceOf(Date);
    expect(back.collections.sales[0]._id).toBeInstanceOf(ObjectId);
    expect(back.collections.sales[0]._id.equals(original.collections.sales[0]._id)).toBe(true);
  });

  test('resume el contenido', () => {
    expect(summarize(sample())).toMatchObject({ counts: { users: 1, sales: 1 }, images: 1 });
  });

  test('rechaza archivos que no son respaldos', () => {
    expect(() => parseBackup('hola')).toThrow(/no es un respaldo válido/);
    expect(() => parseBackup('{"a":1}')).toThrow(/no es un respaldo de Battiolab/);
  });

  test('rechaza respaldos con registros dañados', () => {
    for (const sales of [null, 'x', [null], [{ total: 1 }]]) {
      const broken = sample();
      broken.collections.sales = sales;
      expect(() => parseBackup(serialize(broken))).toThrow(/dañado/);
    }
    expect(() => parseBackup(JSON.stringify({ format: FORMAT, version: 1, collections: null }))).toThrow(/no es un respaldo de Battiolab/);
  });

  test('rechaza respaldos sin administrador activo', () => {
    const noAdmin = sample([{ _id: new ObjectId(), email: 'u@b.co', role: 'user' }]);
    expect(() => parseBackup(serialize(noAdmin))).toThrow(/administrador/);
  });

  test('rechaza respaldos de una versión más nueva', () => {
    expect(() => parseBackup(serialize({ ...sample(), version: 99 }))).toThrow(/más nueva/);
  });

  test('solo los administradores acceden', async () => {
    const token = signToken({ _id: 'u1', email: 'u@b.co', role: 'user' });
    const res = await request(app).get('/api/backup').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  test('inspeccionar no toca la base de datos', async () => {
    const token = signToken({ _id: 'a1', email: 'a@b.co', role: 'admin' });
    const res = await request(app)
      .post('/api/backup/inspect')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'text/plain')
      .send(serialize(sample()));
    expect(res.status).toBe(200);
    expect(res.body.counts.sales).toBe(1);
  });

  test('restaurar exige confirmación explícita', async () => {
    const token = signToken({ _id: 'a1', email: 'a@b.co', role: 'admin' });
    const res = await request(app)
      .post('/api/backup/restore')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'text/plain')
      .send(serialize(sample()));
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Confirma/);
  });
});
