const jwt = require('jsonwebtoken');

const getSecret = () => process.env.JWT_SECRET || 'battiolab-dev-secret';

// Cuentas desactivadas o con contraseña restablecida en esta ejecución del servidor:
// sus sesiones abiertas dejan de valer de inmediato (al reiniciar, /auth/me lo vuelve a verificar).
const revoked = new Map();
const revokeSessions = (userId) => revoked.set(String(userId), Date.now());

/** Exige un token JWT válido en la cabecera Authorization: Bearer <token>. */
const requireAuth = (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ message: 'Inicia sesión para continuar' });
  }
  try {
    const payload = jwt.verify(token, getSecret());
    const cutoff = revoked.get(String(payload.id));
    const issuedAt = payload.ts || payload.iat * 1000;
    if (cutoff !== undefined && issuedAt < cutoff) {
      return res.status(401).json({ message: 'La sesión se cerró porque la cuenta cambió. Inicia sesión de nuevo' });
    }
    req.user = payload;
    return next();
  } catch (error) {
    return res.status(401).json({ message: 'Tu sesión expiró. Inicia sesión de nuevo' });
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
  jwt.sign({ id: user._id, email: user.email, role: user.role, ts: Date.now() }, getSecret(), { expiresIn: '24h' });

module.exports = { requireAuth, requireAdmin, signToken, getSecret, revokeSessions };
