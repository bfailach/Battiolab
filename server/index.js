require('dotenv').config();
const { start } = require('./start');

if (!process.env.JWT_SECRET) {
  console.warn('JWT_SECRET no está definido: se usa una clave de desarrollo. Defínelo en server/.env antes de usar en producción.');
}

start().catch((err) => {
  console.error('No se pudo iniciar el servidor:', err.message);
  process.exit(1);
});
