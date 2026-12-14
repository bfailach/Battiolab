import http from '../api/http';

export interface BackupSummary {
  createdAt: string;
  counts: Record<string, number>;
  images: number;
}

export interface BackupFile {
  name: string;
  size: number;
  createdAt: string;
}

/** Guarda un Blob como archivo descargado. */
export const saveBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const backupService = {
  async download(): Promise<void> {
    const { data } = await http.get<Blob>('/backup', { responseType: 'blob' });
    saveBlob(data, `battiolab-respaldo-${new Date().toISOString().slice(0, 10)}.json`);
  },
  async files(): Promise<{ dir: string; files: BackupFile[] }> {
    const { data } = await http.get('/backup/files');
    return data;
  },
  async inspect(text: string): Promise<BackupSummary> {
    const { data } = await http.post<BackupSummary>('/backup/inspect', text, { headers: { 'Content-Type': 'text/plain' } });
    return data;
  },
  async restore(text: string): Promise<BackupSummary & { safety: string }> {
    const { data } = await http.post('/backup/restore?confirm=REEMPLAZAR', text, {
      headers: { 'Content-Type': 'text/plain' },
      maxBodyLength: Infinity
    });
    return data;
  }
};

export default backupService;
