/**
 * Descarga filas como CSV (con BOM para que Excel respete las tildes).
 * Separa con punto y coma: Excel en español (Colombia) usa la coma como separador decimal.
 */
export const downloadCsv = (filename: string, headers: string[], rows: (string | number | null | undefined)[][]) => {
  const escape = (v: string | number | null | undefined) => {
    let s = v === null || v === undefined ? '' : String(v);
    // Excel ejecuta como fórmula un texto que empieza así; el apóstrofo lo deja como texto
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const content = [headers, ...rows].map((r) => r.map(escape).join(';')).join('\r\n');
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
