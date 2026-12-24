/** Hace que la verificación de sesión encuentre estas cuentas, sin base de datos. */
const mockAccounts = (accounts) => {
  const User = require('../../server/models/User');
  jest.spyOn(User, 'findById').mockImplementation((id) => ({
    select: () => ({ lean: async () => accounts[id] || null })
  }));
  return accounts;
};

module.exports = { mockAccounts };
