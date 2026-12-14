const router = require('express').Router();
const User = require('../models/User');
const { revokeSessions } = require('../middleware/auth');
const { asyncHandler, httpError } = require('../utils/asyncHandler');
const { validatePassword, validateEmail, checkAccountChange } = require('../services/users');

/** Cuenta tal como la ve la administración (nunca incluye la contraseña). */
const toDTO = (u) => ({
  id: u._id.toString(),
  email: u.email,
  name: u.name || u.username || u.email.split('@')[0],
  role: u.role,
  active: u.active !== false,
  siteCode: u.siteCode,
  lastLoginAt: u.lastLoginAt || null,
  createdAt: u.createdAt
});

router.get('/', asyncHandler(async (req, res) => {
  const users = await User.find().sort({ createdAt: 1 }).lean();
  res.json(users.map(toDTO));
}));

/** El administrador crea cuentas para su equipo con una contraseña temporal. */
router.post('/', asyncHandler(async (req, res) => {
  const email = validateEmail(req.body.email);
  const password = validatePassword(req.body.password);
  const role = req.body.role === 'admin' ? 'admin' : 'user';
  if (await User.findOne({ email }).lean()) throw httpError(400, 'Ya existe una cuenta con ese correo');
  const admin = await User.findById(req.user.id).lean();
  const user = await User.create({
    email,
    name: String(req.body.name || '').trim() || undefined,
    username: email,
    password,
    role,
    siteCode: admin?.siteCode || process.env.SITE_CODE || 'principal'
  });
  res.status(201).json(toDTO(user));
}));

/** Cambia nombre, rol o estado. Desactivar cierra las sesiones abiertas de la cuenta. */
router.patch('/:id', asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw httpError(404, 'Cuenta no encontrada');
  const changes = {};
  if (req.body.role !== undefined) changes.role = req.body.role;
  if (req.body.active !== undefined) changes.active = Boolean(req.body.active);
  const activeAdmins = await User.countDocuments({ role: 'admin', active: { $ne: false } });
  checkAccountChange({ actorId: req.user.id, target: user, changes, activeAdmins });

  if (req.body.name !== undefined) user.name = String(req.body.name).trim() || undefined;
  if (changes.role) user.role = changes.role;
  if (changes.active !== undefined) user.active = changes.active;
  await user.save();
  if (changes.active === false || changes.role) revokeSessions(user._id);
  res.json(toDTO(user));
}));

/** Restablece la contraseña de otra cuenta y cierra sus sesiones abiertas. */
router.post('/:id/password', asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw httpError(404, 'Cuenta no encontrada');
  user.password = validatePassword(req.body.password);
  await user.save();
  revokeSessions(user._id);
  res.json({ ok: true });
}));

router.delete('/:id', (req, res) =>
  res.status(405).json({ message: 'Las cuentas no se eliminan. Desactívala para conservar el historial de quién facturó.' })
);

module.exports = router;
