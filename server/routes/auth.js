const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const router = require('express').Router();
const User = require('../models/User');
const { requireAuth, signToken, revokeSessions } = require('../middleware/auth');
const { createLimiter } = require('../services/loginLimiter');
const { validatePassword } = require('../services/users');
const { asyncHandler, httpError } = require('../utils/asyncHandler');

const limiter = createLimiter();
const tooMany = () => httpError(429, 'Demasiados intentos fallidos. Espera 15 minutos e inténtalo de nuevo');
// Se compara también cuando la cuenta no existe, para que la respuesta tarde lo mismo
const NO_ACCOUNT_HASH = bcrypt.hashSync(crypto.randomBytes(12).toString('hex'), 10);

/** La primera cuenta se crea libremente; las siguientes, solo con un código de sede configurado en el servidor. */
const registration = async () => {
  const needsSetup = (await User.estimatedDocumentCount()) === 0;
  return { needsSetup, open: needsSetup || Boolean(process.env.SITE_CODE) };
};

const publicUser = (user) => ({
  id: user._id,
  email: user.email,
  name: user.name || user.username,
  role: user.role,
  siteCode: user.siteCode
});

/** Le dice a la pantalla de acceso si puede ofrecer el registro. */
router.get('/registration', asyncHandler(async (req, res) => res.json(await registration())));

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

    const { needsSetup, open } = await registration();
    if (!open) throw httpError(403, 'El registro está cerrado. Pide a un administrador que cree tu cuenta en Empresa → Usuarios');
    if (process.env.SITE_CODE && siteCode !== process.env.SITE_CODE) {
      if (limiter.blocked(req.ip, 'registro')) throw tooMany();
      limiter.fail(req.ip, 'registro');
      throw httpError(400, 'El código de sede no es válido');
    }
    if (await User.findOne({ email })) throw httpError(400, 'Ya existe una cuenta con ese correo');

    const user = await User.create({
      email,
      name,
      username: email,
      password,
      siteCode,
      role: needsSetup ? 'admin' : 'user'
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

    if (limiter.blocked(req.ip, email)) throw tooMany();
    const user = await User.findOne({ email });
    const valid = await bcrypt.compare(password, user ? user.password : NO_ACCOUNT_HASH);
    // Mismo mensaje en ambos casos para no revelar qué cuentas existen
    if (!user || !valid) {
      limiter.fail(req.ip, email);
      throw httpError(400, 'Correo o contraseña incorrectos');
    }
    limiter.clear(req.ip, email);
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
    revokeSessions(user);
    await user.save();
    // Token nuevo para esta sesión, emitido después del corte
    res.json({ token: signToken(user), user: publicUser(user) });
  })
);

module.exports = router;
