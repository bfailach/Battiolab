/**
 * Arranque del API: conecta a MongoDB, ajusta índices, escucha en el puerto y programa los respaldos.
 * Lo usan `npm run server` (server/index.js) y la aplicación instalada (main.js).
 * Las variables de entorno (UPLOAD_DIR, BACKUP_DIR, JWT_SECRET…) deben estar definidas antes de llamarlo.
 */
const mongoose = require('mongoose');

const start = async ({ port = process.env.PORT || 3006, host = process.env.HOST || '127.0.0.1', mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/battiolab', backups = true } = {}) => {
  const app = require('./app');
  require('./models/Client');
  require('./models/Employee');
  require('./models/Product');
  require('./models/Sale');

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });
  console.log('Conectado a MongoDB');
  // Ajusta los índices a los modelos actuales (p. ej. el correo del cliente dejó de ser único y obligatorio)
  for (const name of ['Client', 'Employee', 'Product', 'Sale']) {
    await mongoose.model(name).syncIndexes().catch((e) => console.warn(`Índices de ${name}:`, e.message));
  }

  const server = await new Promise((resolve, reject) => {
    const s = app.listen(port, host, () => resolve(s));
    s.on('error', reject);
  });
  console.log(`Servidor corriendo en puerto ${port}`);

  if (backups && process.env.BACKUP_DISABLED !== 'true') require('./services/backup').scheduleBackups();
  return server;
};

module.exports = { start };
