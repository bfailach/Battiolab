/**
 * Reglas de facturación sin acceso a la base de datos: IVA por línea, IVA discriminado,
 * numeración con resolución DIAN, vencimiento de ventas a crédito y consecutivo de notas crédito.
 */
const { httpError } = require('../utils/asyncHandler');

const DAY = 86400000;

/** Agrupa el IVA por tarifa, como exige la factura (IVA discriminado). */
const taxBreakdown = (items) => {
  const map = new Map();
  items.forEach((i) => {
    const b = map.get(i.taxRate) || { rate: i.taxRate, base: 0, amount: 0 };
    b.base += i.subtotal;
    b.amount += i.taxAmount;
    map.set(i.taxRate, b);
  });
  return [...map.values()].sort((a, b) => b.rate - a.rate);
};

/**
 * Base, IVA y total de una línea. Si el precio incluye IVA se desagrega la base
 * para que el total coincida exactamente con el precio al público.
 */
const lineAmounts = ({ price, quantity, taxRate = 19, priceIncludesTax = false }) => {
  let subtotal;
  let taxAmount;
  if (priceIncludesTax) {
    const total = price * quantity;
    subtotal = Math.round(total / (1 + taxRate / 100));
    taxAmount = total - subtotal;
  } else {
    subtotal = price * quantity;
    taxAmount = Math.round((subtotal * taxRate) / 100);
  }
  return {
    subtotal,
    taxAmount,
    total: subtotal + taxAmount,
    unitPrice: Math.round((subtotal / quantity) * 100) / 100 // valor unitario antes de IVA
  };
};

/**
 * Siguiente número de factura. Con resolución DIAN configurada usa su prefijo y rango
 * y se niega a facturar fuera de él o con la resolución vencida.
 */
const computeInvoiceNumber = ({ company = {}, settings = {}, lastSequence = 0, legacyCount = 0, now = new Date() }) => {
  const hasResolution = Boolean(company.resolutionNumber && company.resolutionTo);
  if (hasResolution) {
    const from = Number(company.resolutionFrom) || 1;
    const to = Number(company.resolutionTo);
    const sequence = Math.max(from, (lastSequence || 0) + 1);
    if (sequence > to) {
      throw httpError(409, `Se agotó el rango de numeración autorizado (${from} a ${to}). Solicita una nueva resolución a la DIAN y regístrala en Empresa.`);
    }
    if (company.resolutionValidUntil && new Date(`${company.resolutionValidUntil}T23:59:59`) < now) {
      throw httpError(409, 'La resolución de facturación está vencida. Registra la nueva resolución en Empresa.');
    }
    return { sequence, number: `${company.resolutionPrefix || ''}${sequence}` };
  }
  // Sin resolución: numeración interna consecutiva
  const sequence = Math.max((lastSequence || 0) + 1, (legacyCount || 0) + 1);
  return { sequence, number: `${settings.invoicePrefix || ''}${String(sequence).padStart(5, '0')}` };
};

/** Fecha de vencimiento de una venta a crédito (mínimo un día). */
const dueDateFor = (date, creditDays) => new Date(date.getTime() + Math.max(1, Number(creditDays) || 0) * DAY);

/** Consecutivo de la nota crédito a partir de cuántas se han emitido. */
const creditNoteNumber = (issued, prefix) => `${prefix || 'NC-'}${String(issued + 1).padStart(5, '0')}`;

module.exports = { taxBreakdown, lineAmounts, computeInvoiceNumber, dueDateFor, creditNoteNumber, DAY };
