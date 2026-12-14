/* eslint-disable @typescript-eslint/no-var-requires */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadConfig, parseEnv } = require('../electron/config');

describe('configuración de la aplicación instalada', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'battiolab-'));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  test('el primer arranque crea config.env con una clave aleatoria', () => {
    const { file, env } = loadConfig(dir);
    expect(fs.existsSync(file)).toBe(true);
    expect(env.JWT_SECRET).toMatch(/^[0-9a-f]{96}$/);
    expect(env.MONGODB_URI).toBe('mongodb://127.0.0.1:27017/battiolab');
    expect(env.UPLOAD_DIR).toBe(path.join(dir, 'uploads'));
    expect(env.BACKUP_DIR).toBe(path.join(dir, 'backups'));
  });

  test('los arranques siguientes conservan la clave y los cambios del usuario', () => {
    const first = loadConfig(dir).env.JWT_SECRET;
    const file = path.join(dir, 'config.env');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^MONGODB_URI=.*$/m, 'MONGODB_URI="mongodb+srv://x@y/battiolab"'));
    const { env } = loadConfig(dir);
    expect(env.JWT_SECRET).toBe(first);
    expect(env.MONGODB_URI).toBe('mongodb+srv://x@y/battiolab');
  });

  test('ignora comentarios y líneas vacías', () => {
    expect(parseEnv('# A=1\n\nB=2\r\n  C = tres \n')).toEqual({ B: '2', C: 'tres' });
  });
});
