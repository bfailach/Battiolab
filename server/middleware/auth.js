const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Valores de ejemplo que han estado publicados: cualquiera podría firmar una sesión con ellos
const PUBLIC_SECRETS = ['cambia-esta-clave', 'battiolab-dev-secret'];
const hasOwnSecret = () => Boolean(process.env.JWT_SECRET) && !PUBLIC_SECRETS.includes(process.env.JWT_SECRET);
let temporary;

/** Clave de firma. Sin una propia se usa una aleatoria, que dura lo que dure el servidor encendido. */
const getSecret = () => {
  if (hasOwnSecret()) return process.env.JWT_SECRET;
  temporary = temporary || crypto.randomBytes(48).toString('hex');
  return temporary;
};

/**
 * Cierra las sesiones abiertas de una cuenta: los tokens emitidos antes de esta fecha dejan de valer.
 * Queda en la base, así que reiniciar el servidor no los revive. Hay que guardar la cuenta después.
 */
const revokeSessions = (user) => {
  user.sessionsFrom = new Date();
};

/**
 * Exige un token JWT válido en la cabecera Authorization: Bearer <token>.
 * El rol y el estado se leen de la base en cada petición: un cambio se aplica de inmediato.
 */
const requireAuth = async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ message: 'Inicia sesión para continuar' });
  }
  let payload;
  try {
    payload = jwt.verify(token, getSecret(), { algorithms: ['HS256'] });
  } catch (error) {
    return res.status(401).json({ message: 'Tu sesión expiró. Inicia sesión de nuevo' });
  }
  try {
    const user = await User.findById(String(payload.id)).select('email role active sessionsFrom').lean();
    const issuedAt = payload.ts || payload.iat * 1000;
    if (!user || user.active === false || (user.sessionsFrom && issuedAt < new Date(user.sessionsFrom).getTime())) {
      return res.status(401).json({ message: 'La sesión se cerró porque la cuenta cambió. Inicia sesión de nuevo' });
    }
    req.user = { id: String(payload.id), email: user.email, role: user.role };
    return next();
  } catch (error) {
    if (error.name === 'CastError') return res.status(401).json({ message: 'Tu sesión expiró. Inicia sesión de nuevo' });
    console.error('No se pudo verificar la sesión:', error.message);
    return res.status(503).json({ message: 'No hay conexión con la base de datos. Inténtalo de nuevo' });
  }
};

/** Solo permite continuar a usuarios con rol admin. */
const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ message: 'Esta acción requiere permisos de administrador' });
  }
  return next();
};

const signToken = (user) =>
  jwt.sign({ id: user._id, email: user.email, role: user.role, ts: Date.now() }, getSecret(), { algorithm: 'HS256', expiresIn: '24h' });

module.exports = { requireAuth, requireAdmin, signToken, getSecret, hasOwnSecret, revokeSessions };
