/* eslint-disable @typescript-eslint/no-var-requires */
/**
 * Inmutabilidad de facturas, con modelos simulados. Las ventas, los pagos y las anulaciones completas
 * se prueban en api.test.js.
 */
const mockState = { sale: null };

const query = (value) => {
  const q = {
    populate: () => q,
    sort: () => q,
    select: () => q,
    lean: async () => value,
    then: (ok, ko) => Promise.resolve(value).then(ok, ko)
  };
  return q;
};

jest.mock('../server/models/Sale', () => ({
  findById: jest.fn(() => query(mockState.sale)),
  find: jest.fn(() => query([]))
}));
jest.mock('../server/models/Client', () => ({ findByIdAndUpdate: jest.fn(async () => null) }));
jest.mock('../server/models/Product', () => ({}));
jest.mock('../server/models/Setting', () => ({ get: jest.fn(async () => ({ creditNotePrefix: 'NC-' })) }));
jest.mock('../server/services/stock', () => ({ applySaleItems: jest.fn(async () => undefined) }));

const c = require('../server/controllers/sales.controller');

const makeSale = (overrides = {}) => ({
  _id: { toString: () => 's1' },
  number: 'FE1000',
  status: 'completed',
  stockApplied: true,
  client: { id: 'c1', name: 'Ana' },
  items: [{ productId: 'p1', quantity: 2, subtotal: 200, taxRate: 19, taxAmount: 38 }],
  total: 238,
  date: new Date('2026-01-01'),
  save: jest.fn(async () => undefined),
  ...overrides
});

const run = async (handler, req) => {
  const res = { statusCode: 200 };
  res.status = jest.fn((s) => {
    res.statusCode = s;
    return res;
  });
  res.json = jest.fn((b) => {
    res.body = b;
    return res;
  });
  await handler(req, res, (err) => {
    res.statusCode = err.status || 500;
    res.body = { message: err.message };
  });
  return res;
};

describe('facturas inmutables', () => {
  test.each(['items', 'total', 'client', 'status', 'date'])('no permite cambiar %s', async (field) => {
    mockState.sale = makeSale();
    const res = await run(c.updateSale, { params: { id: 's1' }, body: { [field]: 1 } });
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/nota crédito/);
  });

  test('permite editar las observaciones internas', async () => {
    mockState.sale = makeSale();
    const res = await run(c.updateSale, { params: { id: 's1' }, body: { notes: '  entregar el lunes ' } });
    expect(res.statusCode).toBe(200);
    expect(mockState.sale.notes).toBe('entregar el lunes');
  });

  test('solo se cobran ventas pendientes', async () => {
    mockState.sale = makeSale({ status: 'completed' });
    const res = await run(c.paySale, { params: { id: 's1' }, body: { paymentMethod: 'Efectivo' } });
    expect(res.statusCode).toBe(400);
  });
});
