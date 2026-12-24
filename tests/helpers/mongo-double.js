/**
 * Servidor de prueba que habla el protocolo de MongoDB y guarda los datos en memoria.
 *
 * Permite probar el API completo (rutas, Mongoose y el controlador oficial, sin simular modelos)
 * en equipos que no tienen MongoDB. Solo entiende las operaciones que usa este proyecto y falla
 * con un error claro ante cualquier otra. No reemplaza a MongoDB: la integración continua ejecuta
 * las mismas pruebas contra un servidor real con TEST_MONGODB_URI.
 */
const net = require('net');
const path = require('path');
// El mismo mongoose que usa el servidor (server/node_modules si existe, si no el de la raíz)
const { BSON } = require(require.resolve('mongoose', { paths: [path.join(__dirname, '..', '..', 'server')] })).mongo;

const { ObjectId, Long } = BSON;
const isPlain = (v) => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const norm = (v) => (v instanceof Date ? v.getTime() : v instanceof ObjectId ? v.toHexString() : v === undefined ? null : v);
const same = (a, b) => {
  const [x, y] = [norm(a), norm(b)];
  return x !== null && typeof x === 'object' ? JSON.stringify(x) === JSON.stringify(y) : x === y;
};
const order = (a, b) => {
  const [x, y] = [norm(a), norm(b)];
  if (x === y) return 0;
  if (x === null) return -1;
  if (y === null) return 1;
  return x < y ? -1 : 1;
};

/** Valores de una ruta con puntos. Atraviesa arreglos, como MongoDB. */
const valuesAt = (doc, dotted) => {
  let level = [doc];
  for (const key of dotted.split('.')) {
    level = level.flatMap((v) => (Array.isArray(v) ? v : [v])).filter((v) => v !== null && typeof v === 'object' && key in v).map((v) => v[key]);
  }
  return level;
};

const OPS = {
  $eq: (vals, x) => vals.some((v) => same(v, x) || (Array.isArray(v) && v.some((e) => same(e, x)))) || (x === null && vals.length === 0),
  $ne: (vals, x) => !OPS.$eq(vals, x),
  $in: (vals, xs) => xs.some((x) => OPS.$eq(vals, x)),
  $gt: (vals, x) => vals.some((v) => typeof norm(v) === typeof norm(x) && order(v, x) > 0),
  $gte: (vals, x) => vals.some((v) => typeof norm(v) === typeof norm(x) && order(v, x) >= 0),
  $lt: (vals, x) => vals.some((v) => typeof norm(v) === typeof norm(x) && order(v, x) < 0),
  $lte: (vals, x) => vals.some((v) => typeof norm(v) === typeof norm(x) && order(v, x) <= 0),
  $exists: (vals, x) => vals.length > 0 === Boolean(x),
  $type: (vals, x) => vals.some((v) => (x === 'string' ? typeof v === 'string' : unsupported(`$type ${x}`))),
  $regex: (vals, x, cond) => vals.some((v) => typeof v === 'string' && new RegExp(x.pattern ?? x, x.options ?? cond.$options ?? '').test(v)),
  $options: () => true
};
const unsupported = (what) => {
  throw new Error(`mongo-double no implementa ${what}`);
};

const matches = (doc, filter = {}) =>
  Object.entries(filter).every(([key, cond]) => {
    if (key === '$and') return cond.every((f) => matches(doc, f));
    if (key === '$or') return cond.some((f) => matches(doc, f));
    if (key.startsWith('$')) return unsupported(key);
    const vals = valuesAt(doc, key);
    if (cond instanceof BSON.BSONRegExp || cond instanceof RegExp) return OPS.$regex(vals, cond instanceof RegExp ? cond.source : cond, { $options: cond.flags });
    if (isPlain(cond) && Object.keys(cond).some((k) => k.startsWith('$'))) {
      return Object.entries(cond).every(([op, x]) => (OPS[op] || (() => unsupported(op)))(vals, x, cond));
    }
    return OPS.$eq(vals, cond);
  });

const setPath = (doc, dotted, value) => {
  const keys = dotted.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => (o[k] = o[k] ?? {}), doc);
  if (value === undefined) delete target[last];
  else target[last] = value;
};
const applyUpdate = (doc, update, inserting) => {
  const next = clone(doc);
  for (const [op, fields] of Object.entries(update)) {
    for (const [k, v] of Object.entries(fields)) {
      if (op === '$set') setPath(next, k, v);
      else if (op === '$setOnInsert') inserting && setPath(next, k, v);
      else if (op === '$unset') setPath(next, k, undefined);
      else if (op === '$inc') setPath(next, k, (valuesAt(next, k)[0] || 0) + v);
      else unsupported(op);
    }
  }
  return next;
};
const clone = (doc) => BSON.deserialize(BSON.serialize(doc), { promoteValues: true });

class DuplicateKey extends Error {
  constructor(index, keyValue) {
    super(`E11000 duplicate key error index: ${index.name} dup key: ${JSON.stringify(keyValue)}`);
    Object.assign(this, { code: 11000, codeName: 'DuplicateKey', keyPattern: index.key, keyValue });
  }
}

const startMongoDouble = async () => {
  const collections = new Map();
  let failNext = null;
  const coll = (name) => {
    if (!collections.has(name)) collections.set(name, { docs: [], indexes: [{ v: 2, key: { _id: 1 }, name: '_id_', unique: true }] });
    return collections.get(name);
  };

  const checkUnique = (c, doc, self) => {
    for (const index of c.indexes) {
      if (!index.unique) continue;
      const fields = Object.keys(index.key);
      const applies = (d) =>
        (!index.partialFilterExpression || matches(d, index.partialFilterExpression)) &&
        (!index.sparse || fields.some((f) => valuesAt(d, f).length > 0));
      if (!applies(doc)) continue;
      const clash = c.docs.find((d) => d !== self && applies(d) && fields.every((f) => same(valuesAt(d, f)[0], valuesAt(doc, f)[0])));
      if (clash) throw new DuplicateKey(index, Object.fromEntries(fields.map((f) => [f, valuesAt(doc, f)[0] ?? null])));
    }
  };
  const find = (c, { filter, sort, skip = 0, limit = 0 }) => {
    const found = c.docs.filter((d) => matches(d, filter));
    if (sort) {
      const keys = Object.entries(sort);
      found.sort((a, b) => keys.map(([k, dir]) => dir * order(valuesAt(a, k)[0], valuesAt(b, k)[0])).find((r) => r !== 0) || 0);
    }
    return found.slice(skip, limit ? skip + Math.abs(limit) : undefined);
  };
  const upsertDoc = (filter, update) => {
    const base = Object.fromEntries(Object.entries(filter).filter(([k, v]) => !k.startsWith('$') && !(isPlain(v) && Object.keys(v).some((x) => x.startsWith('$')))));
    const doc = applyUpdate(base, update, true);
    return doc._id === undefined ? { _id: new ObjectId(), ...doc } : doc;
  };
  const cursor = (name, batch) => ({ cursor: { id: Long.fromNumber(0), ns: `test.${name}`, firstBatch: batch }, ok: 1 });
  /** Las escrituras devuelven los errores por documento, no como fallo del comando. */
  const each = (list, fn) => {
    const writeErrors = [];
    list.forEach((item, index) => {
      try {
        fn(item, index);
      } catch (e) {
        if (!e.code) throw e;
        writeErrors.push({ index, code: e.code, errmsg: e.message, keyPattern: e.keyPattern, keyValue: e.keyValue });
      }
    });
    return writeErrors.length ? { writeErrors } : {};
  };

  const HELLO = { helloOk: true, ismaster: true, isWritablePrimary: true, maxBsonObjectSize: 16777216, maxMessageSizeBytes: 48000000, maxWriteBatchSize: 100000, minWireVersion: 0, maxWireVersion: 25, ok: 1 };
  const commands = {
    hello: (_, cmd) => {
      // MongoDB rechaza un saludo sin los datos del controlador
      if (cmd.client && !cmd.client.driver) throw Object.assign(new Error("Missing required sub-document 'driver' in the client metadata document"), { code: 183, codeName: 'ClientMetadataMissingField' });
      return { ...HELLO, localTime: new Date() };
    },
    ping: () => ({ ok: 1 }),
    endSessions: () => ({ ok: 1 }),
    find: (name, cmd) => cursor(name, find(coll(name), cmd)),
    aggregate: (name, { pipeline }) => {
      const match = pipeline.find((s) => s.$match)?.$match || {};
      const group = pipeline.find((s) => s.$group)?.$group;
      const known = pipeline.every((s) => s.$match || s.$group);
      if (!known || !same(group, { _id: 1, n: { $sum: 1 } })) unsupported(`aggregate ${JSON.stringify(pipeline)}`);
      const n = coll(name).docs.filter((d) => matches(d, match)).length;
      return cursor(name, n ? [{ _id: 1, n }] : []);
    },
    count: (name, { query }) => ({ n: coll(name).docs.filter((d) => matches(d, query)).length, ok: 1 }),
    insert: (name, { documents }) => {
      const c = coll(name);
      const errors = each(documents, (d) => {
        checkUnique(c, d);
        c.docs.push(d);
      });
      return { n: documents.length - (errors.writeErrors?.length || 0), ok: 1, ...errors };
    },
    update: (name, { updates }) => {
      const c = coll(name);
      let [n, nModified] = [0, 0];
      const upserted = [];
      const errors = each(updates, ({ q, u, upsert, multi }, index) => {
        const found = find(c, { filter: q, limit: multi ? 0 : 1 });
        for (const old of found) {
          const next = applyUpdate(old, u);
          checkUnique(c, next, old);
          c.docs[c.docs.indexOf(old)] = next;
          nModified += 1;
        }
        n += found.length;
        if (!found.length && upsert) {
          const doc = upsertDoc(q, u);
          checkUnique(c, doc);
          c.docs.push(doc);
          upserted.push({ index, _id: doc._id });
          n += 1;
        }
      });
      return { n, nModified, ok: 1, ...(upserted.length ? { upserted } : {}), ...errors };
    },
    delete: (name, { deletes }) => {
      const c = coll(name);
      let n = 0;
      for (const { q, limit } of deletes) {
        const gone = find(c, { filter: q, limit });
        c.docs = c.docs.filter((d) => !gone.includes(d));
        n += gone.length;
      }
      return { n, ok: 1 };
    },
    findAndModify: (name, cmd) => {
      const c = coll(name);
      const [old] = find(c, { filter: cmd.query, sort: cmd.sort, limit: 1 });
      if (cmd.remove) {
        c.docs = c.docs.filter((d) => d !== old);
        return { value: old ?? null, lastErrorObject: { n: old ? 1 : 0 }, ok: 1 };
      }
      if (!old && !cmd.upsert) return { value: null, lastErrorObject: { n: 0, updatedExisting: false }, ok: 1 };
      const next = old ? applyUpdate(old, cmd.update) : upsertDoc(cmd.query, cmd.update);
      checkUnique(c, next, old);
      if (old) c.docs[c.docs.indexOf(old)] = next;
      else c.docs.push(next);
      return { value: cmd.new ? next : old ?? null, lastErrorObject: { n: 1, updatedExisting: Boolean(old) }, ok: 1 };
    },
    create: (name) => (coll(name), { ok: 1 }),
    listIndexes: (name) => cursor(name, coll(name).indexes),
    createIndexes: (name, { indexes }) => {
      const c = coll(name);
      for (const index of indexes) {
        if (c.indexes.some((i) => i.name === index.name)) continue;
        c.indexes.push({ v: 2, ...index });
        try {
          c.docs.forEach((d) => checkUnique({ ...c, indexes: [index] }, d, d));
        } catch (e) {
          c.indexes.pop();
          throw e;
        }
      }
      return { ok: 1 };
    },
    dropIndexes: (name, { index }) => {
      const c = coll(name);
      c.indexes = c.indexes.filter((i) => i.name !== index);
      return { ok: 1 };
    },
    dropDatabase: () => (collections.clear(), { ok: 1 })
  };

  const run = (cmd) => {
    const raw = Object.keys(cmd)[0];
    const name = raw.toLowerCase() === 'ismaster' ? 'hello' : raw;
    try {
      if (failNext && failNext(name, cmd)) {
        failNext = null;
        return { ok: 0, errmsg: 'fallo simulado', code: 8, codeName: 'UnknownError' };
      }
      if (!commands[name]) unsupported(name);
      return commands[name](cmd[raw], cmd);
    } catch (e) {
      return { ok: 0, errmsg: e.message, code: e.code || 59, codeName: e.codeName, keyPattern: e.keyPattern, keyValue: e.keyValue };
    }
  };

  // OP_MSG (2013) y, para el saludo inicial del controlador, OP_QUERY (2004) con OP_REPLY (1)
  const read = (body, opcode) => {
    if (opcode === 2004) return BSON.deserialize(body.subarray(body.indexOf(0, 4) + 9));
    let at = 4;
    const cmd = {};
    while (at < body.length) {
      const kind = body[at];
      const size = body.readInt32LE(at + 1);
      const part = body.subarray(at + 1, at + 1 + size);
      if (kind === 0) Object.assign(cmd, BSON.deserialize(part), cmd);
      else {
        const end = part.indexOf(0, 4);
        const list = [];
        for (let p = end + 1; p < part.length; p += part.readInt32LE(p)) list.push(BSON.deserialize(part.subarray(p, p + part.readInt32LE(p))));
        cmd[part.toString('utf8', 4, end)] = list;
      }
      at += 1 + size;
    }
    return cmd;
  };
  const reply = (doc, requestId, opcode) => {
    const bson = Buffer.from(BSON.serialize(doc, { ignoreUndefined: true }));
    const prefix = opcode === 2004 ? Buffer.alloc(20) : Buffer.alloc(5);
    if (opcode === 2004) prefix.writeInt32LE(1, 16);
    const head = Buffer.alloc(16);
    head.writeInt32LE(16 + prefix.length + bson.length, 0);
    head.writeInt32LE(requestId, 8);
    head.writeInt32LE(opcode === 2004 ? 1 : 2013, 12);
    return Buffer.concat([head, prefix, bson]);
  };

  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => undefined);
    socket.on('close', () => sockets.delete(socket));
    let pending = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= 16 && pending.length >= pending.readInt32LE(0)) {
        const size = pending.readInt32LE(0);
        const message = pending.subarray(0, size);
        pending = pending.subarray(size);
        const opcode = message.readInt32LE(12);
        // Responde en otro turno, para que las peticiones simultáneas se mezclen como en un servidor real
        setImmediate(() => !socket.destroyed && socket.write(reply(run(read(message.subarray(16), opcode)), message.readInt32LE(4), opcode)));
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    uri: `mongodb://127.0.0.1:${server.address().port}/test?directConnection=true`,
    /** Hace fallar el próximo comando para el que la función devuelva true. */
    failOnce: (when) => (failNext = when),
    stop: () => {
      sockets.forEach((s) => s.destroy());
      return new Promise((resolve) => server.close(resolve));
    }
  };
};

module.exports = { startMongoDouble };
