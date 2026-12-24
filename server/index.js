require('dotenv').config();
const { start } = require('./start');

if (!require('./middleware/auth').hasOwnSecret()) {
  console.warn('JWT_SECRET no está definido o tiene el valor de ejemplo: se usa una clave temporal y las sesiones se cierran al reiniciar. Define una propia en server/.env.');
}

start().catch((err) => {
  console.error('No se pudo iniciar el servidor:', err.message);
  process.exit(1);
});
