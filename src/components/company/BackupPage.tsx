import React, { useRef, useState } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import { LoadGate, PageHeader, Surface } from '../shared/Page';
import DataTable, { Column } from '../shared/DataTable';
import backupService, { BackupFile, BackupSummary } from '../../services/backup.service';
import { useLoad } from '../../hooks/useLoad';
import { useUI } from '../../contexts/UIContext';
import { useAuth } from '../../contexts/AuthContext';
import { formatDateTime, formatNumber } from '../../utils/format';

const collectionLabel: Record<string, string> = {
  sales: 'Facturas',
  clients: 'Clientes',
  products: 'Productos',
  lots: 'Lotes',
  stockmovements: 'Movimientos de inventario',
  employees: 'Empleados',
  users: 'Cuentas',
  settings: 'Configuración'
};

const sizeLabel = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

const Counts: React.FC<{ summary: BackupSummary }> = ({ summary }) => (
  <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
    {Object.entries(summary.counts)
      .filter(([k]) => collectionLabel[k])
      .map(([k, n]) => (
        <li key={k}>
          <Typography variant="body2">
            {collectionLabel[k]}: <b>{formatNumber(n)}</b>
          </Typography>
        </li>
      ))}
    <li>
      <Typography variant="body2">
        Imágenes de productos: <b>{formatNumber(summary.images)}</b>
      </Typography>
    </li>
  </Box>
);

/** Respaldo y restauración de todos los datos. Solo para administradores. */
const BackupPage: React.FC = () => {
  const { notify, confirm } = useUI();
  const { isAdmin, logout } = useAuth();
  const files = useLoad(() => (isAdmin ? backupService.files() : Promise.resolve({ dir: '', files: [] as BackupFile[] })), [isAdmin]);
  const input = useRef<HTMLInputElement>(null);
  const [downloading, setDownloading] = useState(false);
  const [pending, setPending] = useState<{ name: string; text: string; summary: BackupSummary } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Respaldo" />
        <Alert severity="info">Solo los administradores pueden descargar o restaurar respaldos.</Alert>
      </>
    );
  }

  const download = async () => {
    setDownloading(true);
    try {
      await backupService.download();
      notify('Respaldo descargado. Guárdalo fuera de este equipo');
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setDownloading(false);
    }
  };

  const pick = async (file?: File) => {
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      setPending({ name: file.name, text, summary: await backupService.inspect(text) });
    } catch (e) {
      setPending(null);
      setError((e as Error).message);
    } finally {
      if (input.current) input.current.value = '';
    }
  };

  const restore = async () => {
    if (!pending) return;
    const ok = await confirm({
      title: 'Reemplazar todos los datos',
      message:
        'Las facturas, clientes, inventario, empleados, cuentas y configuración actuales se reemplazan por los del respaldo. Antes se guarda una copia de lo actual en la carpeta de respaldos del servidor. Después tendrás que iniciar sesión de nuevo.',
      confirmLabel: 'Restaurar',
      destructive: true
    });
    if (!ok) return;
    setRestoring(true);
    try {
      await backupService.restore(pending.text);
      notify('Respaldo restaurado. Inicia sesión con una cuenta del respaldo');
      logout();
    } catch (e) {
      setError((e as Error).message);
      setRestoring(false);
    }
  };

  const columns: Column<BackupFile>[] = [
    { key: 'name', label: 'Archivo', render: (f) => <Typography variant="body2" sx={{ fontFamily: 'ui-monospace, monospace' }}>{f.name}</Typography> },
    { key: 'date', label: 'Fecha', sortValue: (f) => new Date(f.createdAt).getTime(), render: (f) => formatDateTime(f.createdAt) },
    { key: 'size', label: 'Tamaño', align: 'right', render: (f) => sizeLabel(f.size) }
  ];

  return (
    <>
      <PageHeader
        title="Respaldo"
        description="Un respaldo guarda en un solo archivo todas las facturas, clientes, inventario, empleados, cuentas, configuración e imágenes de productos."
      />
      <Stack spacing={3}>
        <Surface title="Descargar un respaldo" subtitle="Guárdalo en una memoria USB o en la nube, fuera de este equipo.">
          <Alert severity="warning" sx={{ mb: 2 }}>
            El archivo incluye datos personales de clientes y empleados, y las contraseñas cifradas de las cuentas. Guárdalo en un lugar seguro.
          </Alert>
          <Button variant="contained" startIcon={<DownloadOutlinedIcon />} onClick={download} disabled={downloading}>
            {downloading ? 'Preparando…' : 'Descargar respaldo'}
          </Button>
        </Surface>

        <Surface title="Restaurar un respaldo" subtitle="Reemplaza todos los datos actuales por los del archivo.">
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => pick(e.target.files?.[0])} />
          {pending ? (
            <Stack spacing={2}>
              <Box>
                <Typography sx={{ fontWeight: 600 }}>{pending.name}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  Creado el {formatDateTime(pending.summary.createdAt)}. Contiene:
                </Typography>
                <Counts summary={pending.summary} />
              </Box>
              <Stack direction="row" spacing={1}>
                <Button variant="contained" color="error" onClick={restore} disabled={restoring}>
                  {restoring ? 'Restaurando…' : 'Restaurar este respaldo'}
                </Button>
                <Button color="inherit" onClick={() => setPending(null)} disabled={restoring}>
                  Cancelar
                </Button>
              </Stack>
            </Stack>
          ) : (
            <Button variant="outlined" startIcon={<UploadFileOutlinedIcon />} onClick={() => input.current?.click()}>
              Elegir archivo de respaldo
            </Button>
          )}
        </Surface>

        <Surface
          title="Respaldos automáticos"
          subtitle="El servidor guarda uno al iniciar y luego cada 24 horas, y conserva los más recientes."
          padding={0}
        >
          <LoadGate state={files}>
            {(data) => (
              <>
                {data.dir && (
                  <Typography variant="body2" color="text.secondary" sx={{ px: 3, pb: 1.5 }}>
                    Carpeta: <span style={{ fontFamily: 'ui-monospace, monospace' }}>{data.dir}</span>
                  </Typography>
                )}
                <DataTable
                  rows={data.files}
                  columns={columns}
                  rowKey={(f) => f.name}
                  initialSort={{ key: 'date', dir: 'desc' }}
                  empty={
                    <Typography variant="body2" color="text.secondary" sx={{ px: 3, pb: 3 }}>
                      Todavía no hay respaldos automáticos.
                    </Typography>
                  }
                />
              </>
            )}
          </LoadGate>
        </Surface>
      </Stack>
    </>
  );
};

export default BackupPage;
