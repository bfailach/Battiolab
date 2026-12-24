/* eslint-disable @typescript-eslint/no-var-requires */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';

const request = require('supertest');
const app = require('../server/app');
const { signToken, revokeSessions } = require('../server/middleware/auth');
const { mockAccounts } = require('./helpers/accounts');
const { validatePassword, validateEmail, checkAccountChange } = require('../server/services/users');

describe('contraseñas y correos', () => {
  test('exige 8 caracteres con letras y números', () => {
    expect(() => validatePassword('abc12')).toThrow(/8 caracteres/);
    expect(() => validatePassword('abcdefgh')).toThrow(/letras y números/);
    expect(() => validatePassword('12345678')).toThrow(/letras y números/);
    expect(validatePassword('battio2026')).toBe('battio2026');
  });

  test('normaliza el correo', () => {
    expect(validateEmail('  Ana@Battiolab.CO ')).toBe('ana@battiolab.co');
    expect(() => validateEmail('ana@')).toThrow(/correo/);
  });
});

describe('cambios de cuenta', () => {
  const admin = { _id: 'a1', role: 'admin', active: true };
  const other = { _id: 'a2', role: 'admin', active: true };
  const user = { _id: 'u1', role: 'user', active: true };

  test('nadie se desactiva a sí mismo', () => {
    expect(() => checkAccountChange({ actorId: 'a1', target: admin, changes: { active: false }, activeAdmins: 2 })).toThrow(/propia cuenta/);
  });

  test('nadie se quita el rol de administrador', () => {
    expect(() => checkAccountChange({ actorId: 'a1', target: admin, changes: { role: 'user' }, activeAdmins: 2 })).toThrow(/quitarte/);
  });

  test('siempre queda un administrador activo', () => {
    expect(() => checkAccountChange({ actorId: 'x', target: other, changes: { active: false }, activeAdmins: 1 })).toThrow(/al menos un administrador/);
    expect(() => checkAccountChange({ actorId: 'a1', target: other, changes: { active: false }, activeAdmins: 2 })).not.toThrow();
  });

  test('rol desconocido', () => {
    expect(() => checkAccountChange({ actorId: 'a1', target: user, changes: { role: 'root' }, activeAdmins: 1 })).toThrow(/rol/);
  });

  test('un administrador puede ascender y desactivar usuarios', () => {
    expect(() => checkAccountChange({ actorId: 'a1', target: user, changes: { role: 'admin' }, activeAdmins: 1 })).not.toThrow();
    expect(() => checkAccountChange({ actorId: 'a1', target: user, changes: { active: false }, activeAdmins: 1 })).not.toThrow();
  });
});

describe('acceso a la administración de cuentas', () => {
  const accounts = { u9: { role: 'user' }, a9: { role: 'admin' }, r1: { role: 'admin' } };
  beforeAll(() => mockAccounts(accounts));

  test('un usuario normal no puede ver las cuentas', async () => {
    const token = signToken({ _id: 'u9', email: 'u@b.co', role: 'user' });
    const res = await request(app).get('/api/users').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  test('las cuentas no se eliminan', async () => {
    const token = signToken({ _id: 'a9', email: 'a@b.co', role: 'admin' });
    const res = await request(app).delete('/api/users/abc').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(405);
  });

  test('revocar cierra las sesiones emitidas antes, no las nuevas', async () => {
    const before = signToken({ _id: 'r1', email: 'r@b.co', role: 'admin' });
    await new Promise((r) => setTimeout(r, 5));
    revokeSessions(accounts.r1);
    await new Promise((r) => setTimeout(r, 5));
    const after = signToken({ _id: 'r1', email: 'r@b.co', role: 'admin' });
    const old = await request(app).delete('/api/users/x').set('Authorization', `Bearer ${before}`);
    const fresh = await request(app).delete('/api/users/x').set('Authorization', `Bearer ${after}`);
    expect(old.status).toBe(401);
    expect(fresh.status).toBe(405);
  });
});
