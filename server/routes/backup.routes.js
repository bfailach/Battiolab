const express = require('express');
const { asyncHandler, httpError } = require('../utils/asyncHandler');
const backup = require('../services/backup');

const router = express.Router();

/** Descarga un respaldo completo (datos e imágenes). */
router.get('/', asyncHandler(async (req, res) => {
  const data = await backup.createBackup();
  const name = `battiolab-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(backup.serialize(data));
}));

/** Respaldos automáticos guardados en el equipo del servidor. */
router.get('/files', (req, res) => res.json({ dir: backup.BACKUP_DIR, files: backup.listBackupFiles() }));

// El respaldo puede pesar bastante por las imágenes: se lee como texto con un límite propio
const raw = express.text({ type: '*/*', limit: '200mb' });

/** Revisa un archivo sin restaurarlo: dice qué contiene. */
router.post('/inspect', raw, (req, res) => res.json(backup.summarize(backup.parseBackup(req.body))));

/** Restaura un respaldo. Exige confirmación explícita en la URL porque reemplaza todos los datos. */
router.post('/restore', raw, asyncHandler(async (req, res) => {
  if (req.query.confirm !== 'REEMPLAZAR') throw httpError(400, 'Confirma la restauración: reemplaza todos los datos actuales');
  const data = backup.parseBackup(req.body);
  res.json(await backup.restoreBackup(data));
}));

module.exports = router;
