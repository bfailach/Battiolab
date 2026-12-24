/**
 * Respaldo completo de la base de datos y de las imágenes de productos en un solo archivo JSON
 * (Extended JSON, para conservar fechas e identificadores al restaurar).
 */
const fs = require('fs');
const path = require('path');
const { BSON } = require('mongoose').mongo;
const { httpError } = require('../utils/asyncHandler');

const MODELS = ['User', 'Client', 'Employee', 'Product', 'Lot', 'Sale', 'StockMovement', 'Setting'];
const FORMAT = 'battiolab-backup';
const VERSION = 1;
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups');
const KEEP = Number(process.env.BACKUP_KEEP) || 14;
// Trae contraseñas cifradas, salarios y datos de clientes: solo lo lee la cuenta del sistema que corre el servidor
const PRIVATE = { mode: 0o600 };

const models = () => {
  // Se cargan aquí para no exigir la base de datos a quien solo usa las funciones puras
  MODELS.forEach((m) => require(`../models/${m}`));
  const mongoose = require('mongoose');
  return MODELS.map((name) => mongoose.model(name));
};

const uploadDir = () => require('../routes/uploads.routes').UPLOAD_DIR;

/** Lee las imágenes subidas como base64, por nombre de archivo. */
const readUploads = (dir) => {
  if (!fs.existsSync(dir)) return {};
  const files = {};
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isFile() && /\.(jpe?g|png|webp)$/i.test(name)) files[name] = fs.readFileSync(full).toString('base64');
  }
  return files;
};

/** Arma el respaldo en memoria. */
const createBackup = async () => {
  const collections = {};
  for (const Model of models()) {
    collections[Model.collection.collectionName] = await Model.collection.find({}).toArray();
  }
  return { format: FORMAT, version: VERSION, createdAt: new Date(), collections, uploads: readUploads(uploadDir()) };
};

const serialize = (backup) => BSON.EJSON.stringify(backup, { relaxed: false });

/** Verifica que el archivo sea un respaldo de Battiolab antes de tocar nada. */
const parseBackup = (text) => {
  let data;
  try {
    data = BSON.EJSON.parse(text, { relaxed: false });
  } catch {
    throw httpError(400, 'El archivo no es un respaldo válido (no se pudo leer)');
  }
  if (!data || data.format !== FORMAT || !data.collections || typeof data.collections !== 'object') {
    throw httpError(400, 'El archivo no es un respaldo de Battiolab');
  }
  if (data.version > VERSION) throw httpError(400, 'El respaldo es de una versión más nueva de Battiolab. Actualiza la aplicación');
  for (const [name, docs] of Object.entries(data.collections)) {
    if (!Array.isArray(docs) || docs.some((d) => !d || typeof d !== 'object' || d._id === undefined)) {
      throw httpError(400, `El respaldo está dañado: los registros de "${name}" no se pueden leer`);
    }
  }
  const users = data.collections.users || [];
  if (!users.some((u) => u.role === 'admin' && u.active !== false)) {
    throw httpError(400, 'El respaldo no tiene ningún administrador activo: no podrías volver a entrar');
  }
  return data;
};

/** Resumen de cuántos registros trae cada colección, para mostrarlo antes de restaurar. */
const summarize = (backup) => ({
  createdAt: backup.createdAt,
  counts: Object.fromEntries(Object.entries(backup.collections).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])),
  images: Object.keys(backup.uploads || {}).length
});

const stamp = (d = new Date()) => d.toISOString().replace(/[:]/g, '-').replace(/\..+$/, '');

/**
 * Guarda un respaldo en disco y conserva solo los más recientes. Los automáticos se guardan uno por día
 * (el último reemplaza al anterior): si no, abrir la aplicación varias veces borraría los días pasados.
 */
const writeBackupFile = async (label = 'auto', now = new Date()) => {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const prefix = `battiolab-${label}-`;
  const file = path.join(BACKUP_DIR, `${prefix}${stamp(now)}.json`);
  // Se escribe aparte y se renombra: un corte de luz no deja un respaldo a medias
  fs.writeFileSync(`${file}.tmp`, serialize(await createBackup()), PRIVATE);
  fs.renameSync(`${file}.tmp`, file);
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith('.json'))
    .sort()
    .reverse();
  const day = (f) => f.slice(prefix.length, prefix.length + 10);
  const kept = label === 'auto' ? files.filter((f, i) => files.findIndex((g) => day(g) === day(f)) === i) : files;
  const keep = new Set(kept.slice(0, KEEP));
  files.filter((f) => !keep.has(f)).forEach((f) => fs.unlinkSync(path.join(BACKUP_DIR, f)));
  return file;
};

const replaceCollections = async (collections) => {
  for (const Model of models()) {
    const docs = collections[Model.collection.collectionName] || [];
    await Model.collection.deleteMany({});
    if (docs.length) await Model.collection.insertMany(docs, { ordered: false });
  }
};

/**
 * Reemplaza todos los datos por los del respaldo. Antes guarda una copia de seguridad de lo actual y,
 * si algo falla a mitad de camino, la vuelve a poner. Todas las sesiones se cierran.
 */
const restoreBackup = async (backup) => {
  const safety = await writeBackupFile('antes-de-restaurar');
  const users = (backup.collections.users || []).map((u) => ({ ...u, sessionsFrom: new Date() }));
  try {
    await replaceCollections({ ...backup.collections, users });
  } catch (error) {
    console.error('Falló la restauración:', error.message);
    try {
      await replaceCollections(parseBackup(fs.readFileSync(safety, 'utf8')).collections);
    } catch (again) {
      console.error('Tampoco se pudieron devolver los datos anteriores:', again.message);
      throw httpError(500, `La restauración falló y los datos quedaron incompletos. Restaura la copia ${path.basename(safety)}, guardada en ${BACKUP_DIR}`);
    }
    throw httpError(500, 'No se pudo restaurar el respaldo. Los datos anteriores siguen como estaban');
  }
  const dir = uploadDir();
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, b64] of Object.entries(backup.uploads || {})) {
    const safe = path.basename(name);
    if (/\.(jpe?g|png|webp)$/i.test(safe)) fs.writeFileSync(path.join(dir, safe), Buffer.from(b64, 'base64'));
  }
  return { safety, ...summarize(backup) };
};

/** Respaldo automático al iniciar y cada 24 horas. */
const scheduleBackups = () => {
  const run = () =>
    writeBackupFile('auto')
      .then((f) => console.log(`Respaldo automático: ${f}`))
      .catch((e) => console.warn('No se pudo crear el respaldo automático:', e.message));
  run();
  return setInterval(run, 24 * 3600 * 1000).unref();
};

const listBackupFiles = () => {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ name: f, size: fs.statSync(path.join(BACKUP_DIR, f)).size, createdAt: fs.statSync(path.join(BACKUP_DIR, f)).mtime }))
    .sort((a, b) => b.createdAt - a.createdAt);
};

module.exports = {
  createBackup,
  serialize,
  parseBackup,
  summarize,
  restoreBackup,
  writeBackupFile,
  scheduleBackups,
  listBackupFiles,
  BACKUP_DIR,
  FORMAT
};
