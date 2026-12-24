/**
 * Reglas de administración de cuentas, sin acceso a la base de datos.
 */
const { httpError } = require('../utils/asyncHandler');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

const validatePassword = (password) => {
  const p = String(password || '');
  if (p.length < MIN_PASSWORD) throw httpError(400, `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres`);
  if (Buffer.byteLength(p) > 72) throw httpError(400, 'La contraseña es demasiado larga (máximo 72 caracteres)');
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) throw httpError(400, 'La contraseña debe combinar letras y números');
  return p;
};

const validateEmail = (email) => {
  const e = String(email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(e)) throw httpError(400, 'El correo no tiene un formato válido');
  return e;
};

/**
 * Valida un cambio de rol o de estado. Nadie se quita a sí mismo el rol de administrador
 * ni se desactiva, y siempre debe quedar al menos un administrador activo.
 */
const checkAccountChange = ({ actorId, target, changes, activeAdmins }) => {
  const self = String(actorId) === String(target._id);
  const losesAdmin =
    target.role === 'admin' && target.active !== false && ((changes.role && changes.role !== 'admin') || changes.active === false);
  if (changes.role !== undefined && !['admin', 'user'].includes(changes.role)) throw httpError(400, 'El rol no es válido');
  if (self && changes.active === false) throw httpError(400, 'No puedes desactivar tu propia cuenta');
  if (self && changes.role && changes.role !== 'admin') throw httpError(400, 'No puedes quitarte el rol de administrador');
  if (losesAdmin && activeAdmins <= 1) throw httpError(400, 'Debe quedar al menos un administrador activo');
};

module.exports = { validatePassword, validateEmail, checkAccountChange, MIN_PASSWORD };
