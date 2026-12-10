import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleResourcesRequest } from '../server/resources-core.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function readBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let data = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload troppo grande.'));
        req.destroy();
        return;
      }
      data += chunk.toString('utf8');
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const FERD_DIR = path.join(ROOT_DIR, 'ferd');
const SINTESI_DIR = path.join(ROOT_DIR, 'sintesi');

async function resolveStaticFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const isSintesi = decoded === '/sintesi' || decoded.startsWith('/sintesi/');
  const baseDir = isSintesi ? SINTESI_DIR : FERD_DIR;
  const relPath = isSintesi
    ? decoded.replace(/^\/sintesi\/?/, '')
    : decoded.replace(/^\/ferd(?:\/|$)/, '').replace(/^\/+/, '');
  let targetPath = path.resolve(baseDir, relPath);

  // Protezione contro path traversal
  if (!targetPath.startsWith(baseDir)) {
    return null;
  }

  try {
    const stat = await fs.stat(targetPath);
    if (stat.isDirectory()) {
      const idx = path.join(targetPath, 'index.html');
      await fs.access(idx);
      return idx;
    }
    return targetPath;
  } catch {
    // SPA fallback solo per routes del sito Ferd (non /api, /sintesi o file con estensione)
    if (!decoded.startsWith('/api/') && !isSintesi && !path.extname(decoded)) {
      return path.join(FERD_DIR, 'index.html');
    }
    return null;
  }
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  // Endpoint protetto Risorse Sintesi
  if (urlPath === '/api/sintesi/resources') {
    try {
      const rawBody = req.method === 'POST' ? await readBody(req) : null;
      const ip = req.socket?.remoteAddress || '127.0.0.1';
      const result = await handleResourcesRequest({
        method: req.method,
        headers: req.headers,
        body: rawBody,
        ip
      });
      res.writeHead(result.status, result.headers);
      res.end(result.body);
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err.message || 'Richiesta non valida.' }));
    }
    return;
  }

  // Blocca accesso diretto a server/, worker/, netlify/ e api/ via HTTP statico
  if (
    urlPath.startsWith('/server/') ||
    urlPath.startsWith('/worker/') ||
    urlPath.startsWith('/netlify/') ||
    urlPath.startsWith('/api/')
  ) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const filePath = await resolveStaticFile(urlPath);
    if (!filePath) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = await fs.readFile(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
});

server.listen(PORT, () => {
  console.log(`Ferd + Sintesi dev server attivo su http://localhost:${PORT}`);
  console.log(`- Sito Ferd:    http://localhost:${PORT}/`);
  console.log(`- Sito Sintesi: http://localhost:${PORT}/sintesi/`);
  console.log(`- API Risorse:  http://localhost:${PORT}/api/sintesi/resources`);
});
