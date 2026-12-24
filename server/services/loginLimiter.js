/**
 * Límite de intentos fallidos de inicio de sesión y de registro, en memoria.
 * Cuenta por correo y dirección, y con un tope más alto por dirección.
 */
const WINDOW = 15 * 60 * 1000;
const PER_ACCOUNT = 8;
const PER_ADDRESS = 40;

const createLimiter = ({ now = Date.now } = {}) => {
  const failures = new Map();
  const recent = (key) => (failures.get(key) || []).filter((t) => now() - t < WINDOW);
  const keys = (address, email) => [[`${address}|${email}`, PER_ACCOUNT], [address, PER_ADDRESS]];
  return {
    blocked: (address, email) => keys(address, email).some(([key, max]) => recent(key).length >= max),
    fail: (address, email) => {
      if (failures.size > 5000) [...failures.keys()].forEach((k) => recent(k).length || failures.delete(k));
      keys(address, email).forEach(([key]) => failures.set(key, [...recent(key), now()]));
    },
    clear: (address, email) => failures.delete(`${address}|${email}`)
  };
};

module.exports = { createLimiter, PER_ACCOUNT, PER_ADDRESS, WINDOW };
