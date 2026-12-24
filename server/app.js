const express = require('express');
const cors = require('cors');
const { requireAuth, requireAdmin } = require('./middleware/auth');

const app = express();
app.disable('x-powered-by');

// La interfaz de escritorio se sirve desde app://battiolab (main.js); en desarrollo, desde localhost:3000.
// "null" no se admite: es el origen que tiene cualquier página web dentro de un iframe aislado.
const allowedOrigins = ['app://battiolab']
  .concat((process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000').split(','))
  .map((o) => o.trim())
  .filter((o) => o && o !== 'null');
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer'
  });
  next();
});

// El respaldo lee su propio cuerpo (puede superar el límite general)
app.use('/api/backup', requireAuth, requireAdmin, require('./routes/backup.routes'));

app.use(express.json({ limit: '5mb' }));

// Errores de JSON mal formado
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'El cuerpo de la petición no es JSON válido' });
  return next(err);
});

// Registro de peticiones (sin cuerpos, para no exponer contraseñas)
if (process.env.NODE_ENV !== 'test') {
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`));
    next();
  });
}

// Imágenes de productos (públicas: se cargan con <img>, sin cabecera de autenticación)
const uploads = require('./routes/uploads.routes');
app.use('/uploads', express.static(uploads.UPLOAD_DIR, { maxAge: '30d', immutable: true }));

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/clients', requireAuth, require('./routes/clients.routes'));
app.use('/api/products', requireAuth, require('./routes/products.routes'));
// Salarios, documentos y retiros: solo administradores
app.use('/api/employees', requireAuth, requireAdmin, require('./routes/employees.routes'));
app.use('/api/sales', requireAuth, require('./routes/sales.routes'));
app.use('/api/lots', requireAuth, require('./routes/lots.routes'));
app.use('/api/settings', requireAuth, require('./routes/settings.routes'));
app.use('/api/movements', requireAuth, require('./routes/movements.routes'));
app.use('/api/uploads', requireAuth, uploads.router);
app.use('/api/users', requireAuth, requireAdmin, require('./routes/users.routes'));

app.use('/api', (req, res) => res.status(404).json({ message: 'Ruta no encontrada' }));

module.exports = app;
