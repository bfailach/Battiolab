/**
 * Sirve la interfaz compilada (build/) desde app://battiolab en lugar de file://.
 * Con file:// la interfaz podría leer cualquier archivo del equipo y su origen es "null", el mismo
 * de una página web aislada; así solo ve los archivos de build/ y el API sabe que es la aplicación.
 */
const path = require('path');
const fs = require('fs');

const ORIGIN = 'app://battiolab';
const API = 'http://localhost:3006';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
};

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", // Material UI inserta sus estilos en la página
  `img-src 'self' data: blob: https: ${API}`, // imágenes de productos: subidas o por enlace
  "font-src 'self' data:",
  `connect-src 'self' ${API}`,
  "manifest-src 'self'",
  "frame-src 'self'", // vista previa de la factura (srcdoc)
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'"
].join('; ');

/** Archivo de `root` que corresponde a la URL, o null si está fuera de esa carpeta. */
const resolveFile = (root, url) => {
  let pathname;
  try {
    const parsed = new URL(url);
    if (parsed.host !== 'battiolab') return null;
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
  const file = path.normalize(path.join(root, pathname === '/' ? 'index.html' : pathname));
  return file.startsWith(root + path.sep) && !pathname.includes('\0') ? file : null;
};

const handleUi = (root) => async (request) => {
  const file = resolveFile(root, request.url);
  try {
    if (!file) throw new Error('fuera de la carpeta');
    const body = await fs.promises.readFile(file);
    return new Response(body, {
      headers: { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff' }
    });
  } catch {
    return new Response('No encontrado', { status: 404 });
  }
};

module.exports = { ORIGIN, CSP, resolveFile, handleUi };
