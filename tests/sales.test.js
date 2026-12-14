/* eslint-disable @typescript-eslint/no-var-requires */
/**
 * Anulación con nota crédito e inmutabilidad de facturas, con modelos simulados (sin MongoDB).
 */
const mockState = { sale: null, creditNotes: 0 };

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
  find: jest.fn(() => query([])),
  countDocuments: jest.fn(async () => mockState.creditNotes)
}));
jest.mock('../server/models/Client', () => ({ findByIdAndUpdate: jest.fn(async () => null) }));
jest.mock('../server/models/Product', () => ({}));
jest.mock('../server/models/Setting', () => ({ get: jest.fn(async () => ({ creditNotePrefix: 'NC-' })) }));
jest.mock('../server/services/stock', () => ({ applySaleItems: jest.fn(async () => undefined) }));

const { applySaleItems } = require('../server/services/stock');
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

beforeEach(() => {
  mockState.creditNotes = 0;
  applySaleItems.mockClear();
});

describe('anulación con nota crédito', () => {
  test('anula, repone inventario y asigna consecutivo de nota crédito', async () => {
    mockState.sale = makeSale();
    mockState.creditNotes = 4;
    const sale = mockState.sale;
    const res = await run(c.cancelSale, { params: { id: 's1' }, body: { reason: 'Devolución del cliente' }, user: { email: 'a@b.co' } });
    expect(res.statusCode).toBe(200);
    expect(sale.status).toBe('cancelled');
    expect(sale.stockApplied).toBe(false);
    expect(sale.creditNote).toMatchObject({ number: 'NC-00005', reason: 'Devolución del cliente', user: 'a@b.co' });
    expect(applySaleItems).toHaveBeenCalledWith(expect.objectContaining({ sign: 1, reason: 'sale_cancelled', reference: 'NC-00005' }));
  });

  test('exige un motivo', async () => {
    mockState.sale = makeSale();
    const res = await run(c.cancelSale, { params: { id: 's1' }, body: { reason: 'no' } });
    expect(res.statusCode).toBe(400);
    expect(mockState.sale.status).toBe('completed');
  });

  test('no anula dos veces', async () => {
    mockState.sale = makeSale({ status: 'cancelled' });
    const res = await run(c.cancelSale, { params: { id: 's1' }, body: { reason: 'Devolución del cliente' } });
    expect(res.statusCode).toBe(400);
    expect(applySaleItems).not.toHaveBeenCalled();
  });

  test('no repone inventario que nunca se descontó', async () => {
    mockState.sale = makeSale({ stockApplied: false });
    await run(c.cancelSale, { params: { id: 's1' }, body: { reason: 'Error de digitación' } });
    expect(applySaleItems).not.toHaveBeenCalled();
  });
});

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
