/**
 * Configuración de la aplicación instalada. Vive en la carpeta de datos del usuario
 * (en Windows, %APPDATA%\Battiolab ERP\config.env) y se crea en el primer arranque.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TEMPLATE = (secret) => `# Configuración de Battiolab ERP
# Después de cambiar algo, cierra y vuelve a abrir la aplicación.

# Base de datos. Con MongoDB instalado en este equipo no hace falta cambiarla.
# Para una base remota (por ejemplo MongoDB Atlas) pega aquí su cadena de conexión.
MONGODB_URI=mongodb://127.0.0.1:27017/battiolab

# Clave para firmar las sesiones. Se generó sola: no la compartas.
JWT_SECRET=${secret}

# Opcional: código de sede que se pide al crear cuentas desde la pantalla de registro
SITE_CODE=

# Opcional: carpetas de imágenes y respaldos (por defecto, junto a este archivo)
UPLOAD_DIR=
BACKUP_DIR=
`;

/** Lee un archivo KEY=valor ignorando comentarios y líneas vacías. */
const parseEnv = (text) => {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
};

/** Crea config.env si no existe y devuelve su ruta y sus valores, con las carpetas por defecto resueltas. */
const loadConfig = (dataDir) => {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'config.env');
  if (!fs.existsSync(file)) fs.writeFileSync(file, TEMPLATE(crypto.randomBytes(48).toString('hex')), { mode: 0o600 });
  const values = parseEnv(fs.readFileSync(file, 'utf8'));
  return {
    file,
    env: {
      ...values,
      UPLOAD_DIR: values.UPLOAD_DIR || path.join(dataDir, 'uploads'),
      BACKUP_DIR: values.BACKUP_DIR || path.join(dataDir, 'backups')
    }
  };
};

module.exports = { loadConfig, parseEnv, TEMPLATE };
