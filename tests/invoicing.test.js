/* eslint-disable @typescript-eslint/no-var-requires */
const {
  taxBreakdown,
  lineAmounts,
  computeInvoiceNumber,
  dueDateFor,
  creditNoteNumber,
  DAY
} = require('../server/services/invoicing');

describe('IVA por línea', () => {
  test('precio sin IVA: el IVA se suma sobre la base', () => {
    expect(lineAmounts({ price: 100000, quantity: 2, taxRate: 19 })).toEqual({
      subtotal: 200000,
      taxAmount: 38000,
      total: 238000,
      unitPrice: 100000
    });
  });

  test('precio con IVA incluido: el total es exactamente el precio al público', () => {
    const r = lineAmounts({ price: 119000, quantity: 3, taxRate: 19, priceIncludesTax: true });
    expect(r.total).toBe(357000);
    expect(r.subtotal).toBe(300000);
    expect(r.taxAmount).toBe(57000);
  });

  test('precio con IVA incluido y redondeo: base + IVA siempre suma el total', () => {
    const r = lineAmounts({ price: 9999, quantity: 7, taxRate: 5, priceIncludesTax: true });
    expect(r.subtotal + r.taxAmount).toBe(9999 * 7);
    expect(Number.isInteger(r.subtotal)).toBe(true);
  });

  test('producto excluido no genera IVA', () => {
    const r = lineAmounts({ price: 50000, quantity: 1, taxRate: 0 });
    expect(r.taxAmount).toBe(0);
    expect(r.total).toBe(50000);
  });

  test('tarifa por defecto del 19 %', () => {
    expect(lineAmounts({ price: 1000, quantity: 1 }).taxAmount).toBe(190);
  });
});

describe('IVA discriminado', () => {
  test('agrupa por tarifa, de mayor a menor', () => {
    const items = [
      { taxRate: 5, subtotal: 1000, taxAmount: 50 },
      { taxRate: 19, subtotal: 2000, taxAmount: 380 },
      { taxRate: 19, subtotal: 1000, taxAmount: 190 },
      { taxRate: 0, subtotal: 500, taxAmount: 0 }
    ];
    expect(taxBreakdown(items)).toEqual([
      { rate: 19, base: 3000, amount: 570 },
      { rate: 5, base: 1000, amount: 50 },
      { rate: 0, base: 500, amount: 0 }
    ]);
  });
});

describe('numeración de facturas', () => {
  const company = {
    resolutionNumber: '18764000001',
    resolutionPrefix: 'FE',
    resolutionFrom: 1000,
    resolutionTo: 1002,
    resolutionValidUntil: '2030-12-31'
  };
  const now = new Date('2026-06-01T12:00:00');

  test('la primera factura empieza en el inicio del rango', () => {
    expect(computeInvoiceNumber({ company, lastSequence: 0, now })).toEqual({ sequence: 1000, number: 'FE1000' });
  });

  test('continúa el consecutivo', () => {
    expect(computeInvoiceNumber({ company, lastSequence: 1001, now }).number).toBe('FE1002');
  });

  test('rechaza facturar fuera del rango autorizado', () => {
    expect(() => computeInvoiceNumber({ company, lastSequence: 1002, now })).toThrow(/rango de numeración/);
    try {
      computeInvoiceNumber({ company, lastSequence: 1002, now });
    } catch (e) {
      expect(e.status).toBe(409);
    }
  });

  test('rechaza facturar con la resolución vencida', () => {
    const expired = { ...company, resolutionValidUntil: '2026-05-31' };
    expect(() => computeInvoiceNumber({ company: expired, lastSequence: 0, now })).toThrow(/vencida/);
  });

  test('el último día de vigencia todavía permite facturar', () => {
    const today = { ...company, resolutionValidUntil: '2026-06-01' };
    expect(computeInvoiceNumber({ company: today, lastSequence: 0, now }).sequence).toBe(1000);
  });

  test('sin resolución usa numeración interna con prefijo y ceros', () => {
    expect(computeInvoiceNumber({ settings: { invoicePrefix: 'V-' }, lastSequence: 41, legacyCount: 0, now })).toEqual({
      sequence: 42,
      number: 'V-00042'
    });
  });

  test('sin resolución no repite números de ventas antiguas sin consecutivo', () => {
    expect(computeInvoiceNumber({ lastSequence: 0, legacyCount: 10, now }).sequence).toBe(11);
  });
});

describe('crédito y notas crédito', () => {
  test('el vencimiento suma los días de crédito', () => {
    const d = new Date('2026-01-01T00:00:00Z');
    expect(dueDateFor(d, 30).getTime() - d.getTime()).toBe(30 * DAY);
  });

  test('el crédito dura al menos un día', () => {
    const d = new Date('2026-01-01T00:00:00Z');
    expect(dueDateFor(d, 0).getTime() - d.getTime()).toBe(DAY);
    expect(dueDateFor(d, 'abc').getTime() - d.getTime()).toBe(DAY);
  });

  test('consecutivo de nota crédito', () => {
    expect(creditNoteNumber(0)).toBe('NC-00001');
    expect(creditNoteNumber(41, 'NCE')).toBe('NCE00042');
  });
});
