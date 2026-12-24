// package.json llama a Jest con --experimental-vm-modules: el controlador de MongoDB carga un módulo con import(),
// que Jest bloquea sin esa opción, y entonces se conecta sin identificarse y MongoDB lo rechaza.
module.exports = {
  roots: ['<rootDir>/tests'],
  testEnvironment: 'node',
  transform: {},
  moduleFileExtensions: ['js', 'jsx', 'ts', 'tsx', 'json', 'node']
};
