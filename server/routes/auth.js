const router = require('express').Router();
const User = require('../models/User');
const { requireAuth, signToken, revokeSessions } = require('../middleware/auth');
const { validatePassword } = require('../services/users');
const { asyncHandler, httpError } = require('../utils/asyncHandler');

const publicUser = (user) => ({
  id: user._id,
  email: user.email,
  name: user.name || user.username,
  role: user.role,
  siteCode: user.siteCode
});

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const siteCode = String(req.body.siteCode || '').trim();
    const name = req.body.name ? String(req.body.name).trim() : undefined;

    if (!email || !password || !siteCode) throw httpError(400, 'Completa correo, contraseña y código de sede');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'El correo no tiene un formato válido');
    validatePassword(password);
    if (process.env.SITE_CODE && siteCode !== process.env.SITE_CODE) {
      throw httpError(400, 'El código de sede no es válido');
    }
    if (await User.findOne({ email })) throw httpError(400, 'Ya existe una cuenta con ese correo');

    // La primera cuenta creada administra el sistema; las siguientes son usuarios normales
    const isFirst = (await User.estimatedDocumentCount()) === 0;
    const user = await User.create({
      email,
      name,
      username: email.split('@')[0],
      password,
      siteCode,
      role: isFirst ? 'admin' : 'user'
    });

    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) throw httpError(400, 'Ingresa tu correo y contraseña');

    const user = await User.findOne({ email });
    // Mismo mensaje en ambos casos para no revelar qué cuentas existen
    if (!user || !(await user.comparePassword(password))) {
      throw httpError(400, 'Correo o contraseña incorrectos');
    }
    if (user.active === false) throw httpError(403, 'Esta cuenta está desactivada. Pide a un administrador que la active.');
    user.lastLoginAt = new Date();
    await user.save();
    res.json({ token: signToken(user), user: publicUser(user) });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id);
    if (!user) throw httpError(401, 'La cuenta ya no existe');
    if (user.active === false) throw httpError(401, 'Esta cuenta está desactivada');
    res.json(publicUser(user));
  })
);

/** Cambio de la contraseña propia: exige la actual y cierra las demás sesiones. */
router.post(
  '/password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id);
    if (!user || user.active === false) throw httpError(401, 'La cuenta ya no existe');
    if (!(await user.comparePassword(String(req.body.currentPassword || '')))) {
      throw httpError(400, 'La contraseña actual no es correcta');
    }
    user.password = validatePassword(req.body.newPassword);
    await user.save();
    revokeSessions(user._id);
    // Token nuevo para esta sesión, emitido después del corte
    res.json({ token: signToken(user), user: publicUser(user) });
  })
);

module.exports = router;
