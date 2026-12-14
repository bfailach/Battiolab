/* eslint-disable @typescript-eslint/no-var-requires */
/**
 * Inventario y anulaciones con modelos simulados en memoria (sin MongoDB).
 */
const mockDb = { products: new Map(), movements: [] };

jest.mock('../server/models/Product', () => ({
  findOneAndUpdate: jest.fn(async (filter, update) => {
    const p = mockDb.products.get(String(filter._id));
    if (!p) return null;
    if (filter.stock && p.stock < filter.stock.$gte) return null;
    p.stock += update.$inc.stock;
    return { ...p };
  }),
  findById: jest.fn((id) => {
    const p = mockDb.products.get(String(id));
    const value = p ? { ...p } : null;
    return { lean: async () => value, then: (ok, ko) => Promise.resolve(value).then(ok, ko) };
  })
}));
jest.mock('../server/models/StockMovement', () => ({
  create: jest.fn(async (m) => {
    mockDb.movements.push(m);
    return m;
  })
}));

const { changeStock, applySaleItems } = require('../server/services/stock');

const seed = (products) => {
  mockDb.products.clear();
  mockDb.movements.length = 0;
  products.forEach((p) => mockDb.products.set(p._id, { ...p }));
};
const stockOf = (id) => mockDb.products.get(id).stock;

describe('movimientos de stock', () => {
  beforeEach(() => seed([{ _id: 'a', name: 'Patineta', stock: 5 }, { _id: 'b', name: 'Casco', stock: 1 }]));

  test('una venta descuenta stock y deja el movimiento en el historial', async () => {
    await changeStock({ productId: 'a', delta: -2, reason: 'sale', reference: 'FE1' });
    expect(stockOf('a')).toBe(3);
    expect(mockDb.movements).toEqual([expect.objectContaining({ type: 'out', quantity: 2, stockAfter: 3, reason: 'sale', reference: 'FE1' })]);
  });

  test('bloquea la venta sin existencias', async () => {
    await expect(changeStock({ productId: 'b', delta: -2, reason: 'sale' })).rejects.toThrow(/Stock insuficiente para "Casco"/);
    expect(stockOf('b')).toBe(1);
    expect(mockDb.movements).toHaveLength(0);
  });

  test('permite stock negativo si se habilita en la configuración', async () => {
    await changeStock({ productId: 'b', delta: -3, reason: 'sale', allowNegative: true });
    expect(stockOf('b')).toBe(-2);
  });

  test('producto inexistente responde 404', async () => {
    await expect(changeStock({ productId: 'zz', delta: -1 })).rejects.toMatchObject({ status: 404 });
  });

  test('si una línea de la venta falla, revierte las anteriores', async () => {
    const items = [
      { productId: 'a', quantity: 2 },
      { productId: 'b', quantity: 5 }
    ];
    await expect(applySaleItems({ items, sign: -1, reason: 'sale', reference: 'FE2' })).rejects.toThrow(/Stock insuficiente/);
    expect(stockOf('a')).toBe(5);
    expect(stockOf('b')).toBe(1);
    expect(mockDb.movements.map((m) => m.note)).toContain('Reversión automática');
  });

  test('la reposición (anulación) siempre se permite', async () => {
    await applySaleItems({ items: [{ productId: 'b', quantity: 4 }], sign: 1, reason: 'sale_cancelled', reference: 'NC-00001' });
    expect(stockOf('b')).toBe(5);
    expect(mockDb.movements[0]).toMatchObject({ type: 'in', reason: 'sale_cancelled' });
  });
});
