const mongoose = require('mongoose');
const Sale = require('../models/Sale');
const Client = require('../models/Client');
const Product = require('../models/Product');
const Setting = require('../models/Setting');
const { applySaleItems } = require('../services/stock');
const { asyncHandler, httpError } = require('../utils/asyncHandler');

const { taxBreakdown, lineAmounts, computeInvoiceNumber, dueDateFor, creditNoteNumber } = require('../services/invoicing');

const MAX_CREDIT_DAYS = 3650;
const MAX_QUANTITY = 1000000;

/**
 * Las ventas y las anulaciones se registran de a una. MongoDB instalado en un solo equipo no tiene
 * transacciones, y así ningún consecutivo se salta ni se pide dos veces. El índice único de la base
 * cubre el caso de que haya más de un servidor.
 */
let queue = Promise.resolve();
const oneAtATime = (fn) => {
  const result = queue.then(fn);
  queue = result.catch(() => undefined);
  return result;
};

const isDuplicate = (error, field) => error.code === 11000 && field in (error.keyPattern || error.keyValue || {});

/** Fecha recibida en la petición: válida y no futura. Sin fecha, la actual. */
const pastDate = (value, message) => {
  if (!value) return new Date();
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 5 * 60000) throw httpError(400, message);
  return date;
};

/** Da a la venta la forma que espera el frontend, completando datos de ventas antiguas. */
const toDTO = (sale) => {
  const ref = sale.client?.id;
  const populated = ref && typeof ref === 'object' && ref.name !== undefined;
  const snapshot = sale.customer && sale.customer.name ? sale.customer : null;
  const items = (sale.items || []).map((item) => {
    const p = item.productId;
    const isPop = p && typeof p === 'object' && p.name !== undefined;
    const taxRate = item.taxRate ?? sale.taxRate ?? 0;
    const taxAmount = item.taxAmount ?? Math.round((item.subtotal * taxRate) / 100);
    return {
      productId: isPop ? p._id.toString() : p ? p.toString() : null,
      productName: item.productName || (isPop ? p.name : null) || 'Producto eliminado',
      sku: item.sku || (isPop ? p.sku : '') || '',
      unit: item.unit || 'UND',
      quantity: item.quantity,
      price: item.price,
      subtotal: item.subtotal,
      taxRate,
      taxAmount,
      total: item.total || item.subtotal + taxAmount
    };
  });
  return {
    id: sale._id.toString(),
    number: sale.number || null,
    client: {
      id: populated ? ref._id.toString() : ref ? ref.toString() : null,
      name: snapshot?.name || (populated ? ref.name : null) || sale.client?.name || 'Cliente eliminado',
      email: populated ? ref.email : undefined,
      phone: populated ? ref.phone : undefined
    },
    customer: snapshot || {
      name: (populated ? ref.name : null) || sale.client?.name,
      documentType: populated ? ref.documentType || 'CC' : undefined,
      document: populated ? ref.document : undefined,
      checkDigit: populated ? ref.checkDigit : undefined,
      email: populated ? ref.email : undefined,
      phone: populated ? ref.phone : undefined,
      address: populated ? ref.address : undefined,
      city: populated ? ref.city : undefined
    },
    items,
    subtotal: sale.subtotal ?? items.reduce((s, i) => s + i.subtotal, 0),
    taxes: sale.taxes?.length ? sale.taxes : taxBreakdown(items).filter((t) => t.amount > 0),
    taxAmount: sale.taxAmount || 0,
    total: sale.total,
    paymentForm: sale.paymentForm || (sale.status === 'pending' ? 'credito' : 'contado'),
    paymentMethod: sale.paymentMethod || null,
    dueDate: sale.dueDate || null,
    paidAt: sale.paidAt || null,
    notes: sale.notes || '',
    status: sale.status,
    creditNote: sale.creditNote?.number ? sale.creditNote : null,
    date: (sale.date || sale.createdAt || new Date()).toISOString(),
    createdBy: sale.createdBy,
    createdAt: sale.createdAt,
    updatedAt: sale.updatedAt
  };
};

const populateSale = (query) =>
  query.populate('items.productId', 'name price sku').populate('client.id', 'name email phone documentType document checkDigit address city');

/** Valida cliente y productos y calcula subtotales e IVA por línea en el servidor. */
const buildSaleData = async (body, settings) => {
  const clientId = body.client?.id || body.clientId;
  if (!clientId || !mongoose.isValidObjectId(clientId)) throw httpError(400, 'Selecciona un cliente válido');
  const client = await Client.findById(clientId).lean();
  if (!client) throw httpError(400, 'El cliente seleccionado no existe');
  if (!client.status) throw httpError(400, 'El cliente está inactivo. Actívalo antes de venderle');

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) throw httpError(400, 'Agrega al menos un producto a la venta');

  const merged = new Map();
  for (const item of rawItems) {
    if (!mongoose.isValidObjectId(item.productId)) throw httpError(400, 'Hay un producto no válido en la venta');
    const productId = String(item.productId);
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty < 1) throw httpError(400, 'Las cantidades deben ser números enteros mayores a 0');
    if (qty > MAX_QUANTITY) throw httpError(400, 'Hay una cantidad demasiado grande en la venta');
    const prev = merged.get(productId);
    // El mismo producto dos veces con precios distintos no se puede unir en una línea sin cambiar el total
    if (prev && Number(prev.price ?? NaN) !== Number(item.price ?? NaN) && (prev.price !== undefined || item.price !== undefined)) {
      throw httpError(400, 'El mismo producto aparece dos veces con precios distintos');
    }
    merged.set(productId, { productId, quantity: (prev?.quantity || 0) + qty, price: item.price });
  }

  const products = await Product.find({ _id: { $in: [...merged.keys()] } }).lean();
  const byId = new Map(products.map((p) => [p._id.toString(), p]));
  const items = [...merged.values()].map((item) => {
    const product = byId.get(item.productId);
    if (!product) throw httpError(400, 'Uno de los productos ya no existe');
    if (product.status === 'discontinued') throw httpError(400, `"${product.name}" está descontinuado y no se puede vender`);
    const price = item.price !== undefined && item.price !== null && item.price !== '' ? Math.round(Number(item.price)) : product.price;
    if (!Number.isFinite(price) || price < 0) throw httpError(400, 'Los precios deben ser valores positivos');
    const taxRate = product.taxRate ?? 19;
    const { subtotal, taxAmount, unitPrice } = lineAmounts({ price, quantity: item.quantity, taxRate, priceIncludesTax: product.priceIncludesTax });
    return {
      productId: product._id,
      productName: product.name,
      sku: product.sku,
      unit: product.unit || 'UND',
      quantity: item.quantity,
      price: unitPrice, // valor unitario antes de IVA
      subtotal,
      taxRate,
      taxAmount,
      total: subtotal + taxAmount
    };
  });

  const subtotal = items.reduce((s, i) => s + i.subtotal, 0);
  const taxAmount = items.reduce((s, i) => s + i.taxAmount, 0);
  if (!Number.isSafeInteger(subtotal + taxAmount)) throw httpError(400, 'El total de la venta es demasiado grande');
  const date = pastDate(body.date, 'La fecha de la venta no es válida o está en el futuro');
  const paymentForm = body.paymentForm === 'credito' ? 'credito' : 'contado';
  const creditDays = Number(body.creditDays ?? settings.defaultCreditDays ?? 30);
  if (paymentForm === 'credito' && !(creditDays >= 0 && creditDays <= MAX_CREDIT_DAYS)) {
    throw httpError(400, 'El plazo del crédito debe ser un número de días');
  }
  if (paymentForm === 'credito' && client.isFinalConsumer) {
    throw httpError(400, 'Las ventas a crédito requieren un cliente identificado');
  }
  const paymentMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod.trim() : '';
  if (paymentForm === 'contado' && !paymentMethod) throw httpError(400, 'Indica el medio de pago');

  return {
    client: { id: client._id, name: client.name },
    customer: {
      name: client.name,
      documentType: client.documentType || 'CC',
      document: client.document,
      checkDigit: client.checkDigit,
      email: client.email,
      phone: client.isFinalConsumer ? undefined : client.phone,
      address: client.address,
      city: client.city
    },
    items,
    subtotal,
    taxes: taxBreakdown(items),
    taxAmount,
    total: subtotal + taxAmount,
    paymentForm,
    paymentMethod: paymentForm === 'contado' ? paymentMethod : undefined,
    dueDate: paymentForm === 'credito' ? dueDateFor(date, creditDays) : undefined,
    paidAt: paymentForm === 'contado' ? date : undefined,
    notes: String(body.notes || '').trim() || undefined,
    status: paymentForm === 'contado' ? 'completed' : 'pending',
    date
  };
};

/**
 * Siguiente número de factura. Con resolución DIAN configurada usa su prefijo y rango
 * y se niega a facturar fuera de él o con la resolución vencida. El último consecutivo se busca
 * dentro de esa resolución: una nueva empieza en su propio "desde", no donde iba la anterior.
 */
const nextNumber = async (company, settings) => {
  const hasResolution = Boolean(company.resolutionNumber && company.resolutionTo);
  const within = hasResolution
    ? {
        sequence: { $gte: Number(company.resolutionFrom) || 1, $lte: Number(company.resolutionTo) },
        number: { $regex: `^${String(company.resolutionPrefix || '').replace(/[^A-Z0-9]/gi, '')}\\d+$` }
      }
    : { sequence: { $exists: true } };
  const last = await Sale.findOne(within).sort({ sequence: -1 }).select('sequence').lean();
  const legacyCount = hasResolution ? 0 : await Sale.countDocuments();
  return computeInvoiceNumber({ company, settings, lastSequence: last?.sequence || 0, legacyCount });
};

/** Recalcula compras acumuladas del cliente a partir de sus ventas no anuladas. */
const refreshClientStats = async (clientId) => {
  if (!clientId) return;
  // Es un resumen que se recalcula en cada venta: si falla, la venta ya está registrada y no debe darse por fallida
  try {
    await recalculateClient(clientId);
  } catch (error) {
    console.error('No se actualizó el resumen del cliente:', error.message);
  }
};

const recalculateClient = async (clientId) => {
  const sales = await Sale.find({ 'client.id': clientId, status: { $ne: 'cancelled' } }, 'total date').lean();
  const stats = sales.reduce(
    (acc, s) => ({ total: acc.total + (s.total || 0), last: !acc.last || s.date > acc.last ? s.date : acc.last }),
    { total: 0, last: null }
  );
  await Client.findByIdAndUpdate(clientId, { totalPurchases: sales.length, totalSpent: stats.total, lastPurchase: stats.last });
};

const sendSale = async (res, id, status = 200) => {
  const full = await populateSale(Sale.findById(id)).lean();
  res.status(status).json(toDTO(full));
};

const getSales = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.clientId && mongoose.isValidObjectId(req.query.clientId)) filter['client.id'] = req.query.clientId;
  if (req.query.status) filter.status = String(req.query.status);
  const sales = await populateSale(Sale.find(filter).sort({ date: -1 })).lean();
  res.json(sales.map(toDTO));
});

const getSaleById = asyncHandler(async (req, res) => {
  const sale = await populateSale(Sale.findById(req.params.id)).lean();
  if (!sale) throw httpError(404, 'Venta no encontrada');
  res.json(toDTO(sale));
});

/** Descuenta el inventario y guarda la factura. Si no se puede guardar, devuelve las unidades. */
const registerSale = async (body, user) => {
  const requestId = typeof body.requestId === 'string' && /^[\w-]{8,64}$/.test(body.requestId) ? body.requestId : undefined;
  const previous = requestId && (await Sale.findOne({ requestId }).select('_id').lean());
  if (previous) return { id: previous._id, repeated: true };

  const [settings, company] = await Promise.all([Setting.get('sales'), Setting.get('company')]);
  const data = await buildSaleData(body, settings);
  for (let attempt = 1; ; attempt += 1) {
    const { number, sequence } = await nextNumber(company, settings);
    await applySaleItems({ items: data.items, sign: -1, reason: 'sale', reference: number, user, allowNegative: settings.allowNegativeStock });
    try {
      const sale = await Sale.create({ ...data, number, sequence, stockApplied: true, createdBy: user, requestId });
      await refreshClientStats(data.client.id);
      return { id: sale._id };
    } catch (error) {
      await applySaleItems({ items: data.items, sign: 1, reason: 'manual', reference: number, user, note: 'Reversión automática' });
      // Otro servidor tomó el mismo consecutivo: se intenta con el siguiente
      if (!isDuplicate(error, 'number') || attempt === 5) throw error;
    }
  }
};

const createSale = asyncHandler(async (req, res) => {
  const { id, repeated } = await oneAtATime(() => registerSale(req.body, req.user?.email));
  await sendSale(res, id, repeated ? 200 : 201);
});

/** Una factura emitida no se modifica: solo se pueden cambiar las observaciones internas. */
const updateSale = asyncHandler(async (req, res) => {
  const sale = await Sale.findById(req.params.id);
  if (!sale) throw httpError(404, 'Venta no encontrada');
  const forbidden = ['items', 'client', 'total', 'status', 'date'].filter((k) => req.body[k] !== undefined);
  if (forbidden.length) {
    throw httpError(400, 'Una factura emitida no se puede modificar. Para corregirla, anúlala con nota crédito y emite una nueva.');
  }
  if (req.body.notes !== undefined) sale.notes = String(req.body.notes).trim() || undefined;
  await sale.save();
  await sendSale(res, sale._id);
});

/** Registrar el pago de una venta a crédito. */
const paySale = asyncHandler(async (req, res) => {
  const sale = await Sale.findById(req.params.id).lean();
  if (!sale) throw httpError(404, 'Venta no encontrada');
  if (sale.status !== 'pending') throw httpError(400, 'Solo se pueden registrar pagos de ventas por cobrar');
  const paymentMethod = typeof req.body.paymentMethod === 'string' ? req.body.paymentMethod.trim() : '';
  if (!paymentMethod) throw httpError(400, 'Indica el medio de pago');
  const paidAt = pastDate(req.body.date, 'La fecha del pago no es válida o está en el futuro');
  if (paidAt < sale.date) throw httpError(400, 'La fecha del pago no puede ser anterior a la venta');
  // El estado se comprueba y se cambia en un solo paso: ni dos pagos ni un pago de una venta recién anulada
  const paid = await Sale.findOneAndUpdate({ _id: sale._id, status: 'pending' }, { $set: { status: 'completed', paymentMethod, paidAt } }).lean();
  if (!paid) throw httpError(409, 'La venta cambió mientras registrabas el pago. Actualiza la lista');
  await sendSale(res, sale._id);
});

/** Marca la venta como anulada con el siguiente consecutivo de nota crédito. Devuelve cómo estaba antes. */
const markCancelled = async (id, reason, user) => {
  const settings = await Setting.get('sales');
  for (let attempt = 0; ; attempt += 1) {
    const issued = await Sale.countDocuments({ 'creditNote.number': { $exists: true } });
    const creditNote = { number: creditNoteNumber(issued + attempt, settings.creditNotePrefix), date: new Date(), reason, user };
    try {
      const before = await Sale.findOneAndUpdate(
        { _id: id, status: { $ne: 'cancelled' } },
        { $set: { status: 'cancelled', stockApplied: false, creditNote } },
        { returnDocument: 'before' }
      ).lean();
      return { before, creditNote };
    } catch (error) {
      if (!isDuplicate(error, 'creditNote.number') || attempt === 5) throw error;
    }
  }
};

/** Anular con nota crédito: repone el inventario y deja el motivo y el consecutivo de la nota. */
const cancelSale = asyncHandler(async (req, res) => {
  const reason = String(req.body.reason || '').trim();
  const sale = await Sale.findById(req.params.id).lean();
  if (!sale) throw httpError(404, 'Venta no encontrada');
  if (sale.status === 'cancelled') throw httpError(400, 'La venta ya está anulada');
  if (reason.length < 5) throw httpError(400, 'Explica el motivo de la anulación (mínimo 5 caracteres)');

  await oneAtATime(async () => {
    const { before, creditNote } = await markCancelled(sale._id, reason, req.user?.email);
    if (!before) throw httpError(400, 'La venta ya está anulada');
    if (!before.stockApplied) return;
    try {
      await applySaleItems({
        items: before.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        sign: 1,
        reason: 'sale_cancelled',
        reference: creditNote.number,
        user: req.user?.email
      });
    } catch (error) {
      // Sin reposición no hay anulación: la venta vuelve a como estaba
      await Sale.updateOne({ _id: sale._id }, { $set: { status: before.status, stockApplied: true }, $unset: { creditNote: '' } });
      throw error;
    }
  });
  await refreshClientStats(sale.client.id);
  await sendSale(res, sale._id);
});

const deleteSale = (req, res) =>
  res.status(405).json({ message: 'Las facturas no se eliminan. Anúlala con nota crédito para conservar el consecutivo.' });

module.exports = { getSales, getSaleById, createSale, updateSale, paySale, cancelSale, deleteSale, toDTO };
