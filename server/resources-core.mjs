import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const RESOURCES_FILE = path.join(ROOT_DIR, 'sintesi', 'data', 'resources.json');

// Salted scrypt hash of the editorial password (never stored in plaintext).
// In production, override via SINTESI_RESOURCES_PASSWORD_HASH="salt:hex" or SINTESI_RESOURCES_PASSWORD.
const DEFAULT_PASSWORD_HASH =
  '45b89d8107ed26d13783ed2504336645:ac2c52e1e51cdcce73ad388f1bb4e77325349ff452f26f81a83360b48e9af68a5c0200a5949149d335b8fd6448ba6771fd6b51e43603de51509dad09c861d650';

// Session signing secret (set SINTESI_SESSION_SECRET in production env)
const SESSION_SECRET =
  process.env.SINTESI_SESSION_SECRET ||
  crypto.createHash('sha256').update(`sintesi-session::${DEFAULT_PASSWORD_HASH}`).digest('hex');

const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_AUTH_ATTEMPTS = 6;
const AUTH_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_HTML_BYTES = 512 * 1024; // 512 KB
const FETCH_TIMEOUT_MS = 6500;
const MAX_REDIRECTS = 3;

const authAttempts = new Map();
let memoryResourcesCache = null;

function securityHeaders() {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer'
  };
}

function jsonResponse(status, payload) {
  return {
    status,
    headers: securityHeaders(),
    body: JSON.stringify(payload)
  };
}

function checkRateLimit(ip) {
  const key = String(ip || 'unknown');
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    return { allowed: true, remaining: MAX_AUTH_ATTEMPTS };
  }
  if (entry.count >= MAX_AUTH_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true, remaining: MAX_AUTH_ATTEMPTS - entry.count };
}

function recordFailedAuth(ip) {
  const key = String(ip || 'unknown');
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    authAttempts.set(key, { count: 1, resetAt: now + AUTH_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailedAuth(ip) {
  authAttempts.delete(String(ip || 'unknown'));
}

function verifyPassword(candidate) {
  if (typeof candidate !== 'string') return false;
  const normalized = candidate.trim();
  if (normalized.length === 0 || normalized.length > 256) {
    return false;
  }

  // Optional plain env override for deployment convenience (compared in constant time via SHA-256)
  if (process.env.SINTESI_RESOURCES_PASSWORD) {
    const expectedDigest = crypto.createHash('sha256').update(process.env.SINTESI_RESOURCES_PASSWORD).digest();
    const candidateDigest = crypto.createHash('sha256').update(normalized).digest();
    return crypto.timingSafeEqual(expectedDigest, candidateDigest);
  }

  const stored = process.env.SINTESI_RESOURCES_PASSWORD_HASH || DEFAULT_PASSWORD_HASH;
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (expectedBuf.length === 0) return false;

  const derivedBuf = crypto.scryptSync(normalized, salt, expectedBuf.length);
  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

function createSessionToken() {
  const exp = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = Buffer.from(JSON.stringify({ exp, nonce })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt: exp };
}

function verifySessionToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof parsed.exp === 'number' && Date.now() < parsed.exp;
  } catch {
    return false;
  }
}

function extractTokenFromHeaders(headers = {}) {
  const normalized = {};
  for (const [k, v] of Object.entries(headers)) {
    normalized[k.toLowerCase()] = v;
  }
  const custom = normalized['x-sintesi-token'];
  if (typeof custom === 'string' && custom.trim()) return custom.trim();
  const auth = normalized['authorization'];
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe80:') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (net.isIPv4(mapped)) return isPrivateIp(mapped);
    }
    return false;
  }

  return true;
}

async function assertSafeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    throw new Error('URL non valido.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('URL non valido o troppo lungo.');
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Formato URL non valido. Usa http:// o https://.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Sono consentiti solo collegamenti HTTP o HTTPS.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Credenziali incorporate nell\'URL non consentite.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Host locale o privato non consentito.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Indirizzo IP privato non consentito.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records.length) {
      throw new Error('Impossibile risolvere il dominio indicato.');
    }
    for (const rec of records) {
      if (isPrivateIp(rec.address)) {
        throw new Error('L\'URL punta a un indirizzo di rete privato non consentito.');
      }
    }
  } catch (err) {
    if (err.message && err.message.includes('non consentito')) {
      throw err;
    }
    throw new Error('Dominio non raggiungibile o inesistente.');
  }

  return parsed;
}

function decodeHtmlEntities(str) {
  if (!str) return '';
  const named = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    mdash: '—',
    ndash: '–',
    hellip: '…',
    laquo: '«',
    raquo: '»',
    rsquo: '’',
    lsquo: '‘',
    rdquo: '”',
    ldquo: '“'
  };
  return str.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, entity) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    if (entity.startsWith('#')) {
      const code = parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return Object.prototype.hasOwnProperty.call(named, entity) ? named[entity] : match;
  });
}

function sanitizeText(value, maxLength) {
  if (typeof value !== 'string') return '';
  const stripped = decodeHtmlEntities(value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped.length <= maxLength) return stripped;
  return `${stripped.slice(0, maxLength - 1).trimEnd()}…`;
}

function sanitizeHttpUrl(rawUrl, baseUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
  try {
    const resolved = baseUrl ? new URL(rawUrl.trim(), baseUrl) : new URL(rawUrl.trim());
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
    return resolved.toString().slice(0, 2048);
  } catch {
    return '';
  }
}

function parseMetaTags(html, finalUrl) {
  const metaMap = new Map();
  const metaTagRegex = /<meta\b[^>]*>/gi;
  const attrRegex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;

  let tagMatch;
  while ((tagMatch = metaTagRegex.exec(html)) !== null) {
    const tag = tagMatch[0];
    const attrs = {};
    let attrMatch;
    attrRegex.lastIndex = 0;
    while ((attrMatch = attrRegex.exec(tag)) !== null) {
      const name = attrMatch[1].toLowerCase();
      const val = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';
      attrs[name] = val;
    }
    const key = (attrs.property || attrs.name || '').toLowerCase().trim();
    const content = attrs.content || '';
    if (key && content && !metaMap.has(key)) {
      metaMap.set(key, content);
    }
  }

  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle =
    metaMap.get('og:title') ||
    metaMap.get('twitter:title') ||
    (titleMatch ? titleMatch[1] : '') ||
    finalUrl.hostname.replace(/^www\./, '');

  const rawDescription =
    metaMap.get('og:description') ||
    metaMap.get('twitter:description') ||
    metaMap.get('description') ||
    '';

  const rawImage =
    metaMap.get('og:image:secure_url') ||
    metaMap.get('og:image') ||
    metaMap.get('twitter:image') ||
    '';

  const rawSiteName =
    metaMap.get('og:site_name') ||
    finalUrl.hostname.replace(/^www\./, '');

  return {
    title: sanitizeText(rawTitle, 140) || finalUrl.hostname.replace(/^www\./, ''),
    description: sanitizeText(rawDescription, 300),
    image: sanitizeHttpUrl(rawImage, finalUrl),
    siteName: sanitizeText(rawSiteName, 70) || finalUrl.hostname.replace(/^www\./, '')
  };
}

async function fetchExternalMetadata(initialUrl) {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'SintesiBot/1.0 (+https://ferdinandovirno.it/sintesi/)',
          'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'Accept-Language': 'it-IT,it;q=0.9,en;q=0.8'
        }
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          throw new Error('Troppi reindirizzamenti dall\'URL indicato.');
        }
        const nextUrl = new URL(location, currentUrl);
        currentUrl = await assertSafeExternalUrl(nextUrl.toString());
        continue;
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
        return {
          url: currentUrl.toString(),
          title: sanitizeText(currentUrl.hostname.replace(/^www\./, ''), 140),
          description: '',
          image: '',
          siteName: sanitizeText(currentUrl.hostname.replace(/^www\./, ''), 70)
        };
      }

      const reader = res.body?.getReader();
      let html = '';
      if (reader) {
        const decoder = new TextDecoder('utf-8', { fatal: false });
        let bytesRead = 0;
        while (bytesRead < MAX_HTML_BYTES) {
          const { done, value } = await reader.read();
          if (done) break;
          bytesRead += value.byteLength;
          html += decoder.decode(value, { stream: true });
          if (html.includes('</head>')) break;
        }
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
      } else {
        html = (await res.text()).slice(0, MAX_HTML_BYTES);
      }

      const parsed = parseMetaTags(html, currentUrl);
      return {
        url: currentUrl.toString(),
        ...parsed
      };
    } catch (err) {
      if (hop === 0) {
        // Fallback metadata if remote server blocks bots or times out
        return {
          url: currentUrl.toString(),
          title: sanitizeText(currentUrl.hostname.replace(/^www\./, ''), 140),
          description: '',
          image: '',
          siteName: sanitizeText(currentUrl.hostname.replace(/^www\./, ''), 70)
        };
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    url: currentUrl.toString(),
    title: sanitizeText(currentUrl.hostname.replace(/^www\./, ''), 140),
    description: '',
    image: '',
    siteName: sanitizeText(currentUrl.hostname.replace(/^www\./, ''), 70)
  };
}

function sanitizeResourceRecord(item) {
  if (!item || typeof item !== 'object') return null;
  const url = sanitizeHttpUrl(item.url);
  if (!url) return null;
  const host = new URL(url).hostname.replace(/^www\./, '');
  return {
    id: sanitizeText(String(item.id || ''), 64) || crypto.randomUUID(),
    url,
    title: sanitizeText(String(item.title || host), 140) || host,
    description: sanitizeText(String(item.description || ''), 300),
    image: sanitizeHttpUrl(item.image || ''),
    siteName: sanitizeText(String(item.siteName || host), 70) || host,
    createdAt: typeof item.createdAt === 'string' && !Number.isNaN(Date.parse(item.createdAt))
      ? item.createdAt
      : new Date().toISOString()
  };
}

async function readResources() {
  if (Array.isArray(memoryResourcesCache)) {
    return memoryResourcesCache;
  }
  try {
    const raw = await fs.readFile(RESOURCES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const cleaned = Array.isArray(parsed)
      ? parsed.map(sanitizeResourceRecord).filter(Boolean)
      : [];
    memoryResourcesCache = cleaned;
    return cleaned;
  } catch {
    memoryResourcesCache = [];
    return [];
  }
}

async function saveResources(list) {
  memoryResourcesCache = list;
  try {
    await fs.mkdir(path.dirname(RESOURCES_FILE), { recursive: true });
    const tmpFile = `${RESOURCES_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    await fs.writeFile(tmpFile, `${JSON.stringify(list, null, 2)}\n`, 'utf8');
    await fs.rename(tmpFile, RESOURCES_FILE);
    return true;
  } catch {
    // Read-only serverless filesystem fallback: kept in warm memory and returned to client
    return false;
  }
}

export async function handleResourcesRequest({ method, headers = {}, body = null, ip = 'unknown' }) {
  const upperMethod = String(method || 'GET').toUpperCase();

  if (upperMethod === 'GET') {
    const resources = await readResources();
    return jsonResponse(200, { resources });
  }

  if (upperMethod !== 'POST') {
    return jsonResponse(405, { error: 'Metodo non consentito.' });
  }

  let payload = body;
  if (typeof body === 'string') {
    try {
      payload = JSON.parse(body || '{}');
    } catch {
      return jsonResponse(400, { error: 'Payload JSON non valido.' });
    }
  }
  if (!payload || typeof payload !== 'object') {
    return jsonResponse(400, { error: 'Richiesta non valida.' });
  }

  const action = String(payload.action || '').toLowerCase();

  // 1. Verifica password lato server e rilascio token firmato HMAC
  if (action === 'auth') {
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      return jsonResponse(429, {
        error: `Troppi tentativi falliti. Riprova tra ${rate.retryAfterSec} secondi.`
      });
    }

    if (!verifyPassword(payload.password)) {
      recordFailedAuth(ip);
      return jsonResponse(401, { error: 'Password non corretta.' });
    }

    clearFailedAuth(ip);
    const session = createSessionToken();
    return jsonResponse(200, {
      authenticated: true,
      token: session.token,
      expiresAt: session.expiresAt
    });
  }

  // 2. Verifica sessione attiva
  if (action === 'verify') {
    const token = extractTokenFromHeaders(headers);
    return jsonResponse(200, { authenticated: verifySessionToken(token) });
  }

  // 3. Flusso unificato: sblocco (password o token) + aggiunta risorsa in un solo passaggio
  if (action === 'unlock_and_add' || action === 'add') {
    let sessionToken = extractTokenFromHeaders(headers);
    let isAuthorized = verifySessionToken(sessionToken);
    let newSession = null;

    if (!isAuthorized && typeof payload.password === 'string' && payload.password.trim()) {
      const rate = checkRateLimit(ip);
      if (!rate.allowed) {
        return jsonResponse(429, {
          error: `Troppi tentativi falliti. Riprova tra ${rate.retryAfterSec} secondi.`
        });
      }
      if (!verifyPassword(payload.password)) {
        recordFailedAuth(ip);
        return jsonResponse(401, { error: 'Password non corretta.' });
      }
      clearFailedAuth(ip);
      newSession = createSessionToken();
      sessionToken = newSession.token;
      isAuthorized = true;
    }

    if (!isAuthorized) {
      return jsonResponse(401, { error: 'Password richiesta o sessione scaduta.' });
    }

    let safeUrl;
    try {
      safeUrl = await assertSafeExternalUrl(payload.url);
    } catch (err) {
      return jsonResponse(400, { error: err.message || 'URL non valido.' });
    }

    const existing = await readResources();
    const normalizedTarget = safeUrl.toString().replace(/\/+$/, '');
    const duplicate = existing.find((item) => item.url.replace(/\/+$/, '') === normalizedTarget);
    if (duplicate) {
      return jsonResponse(409, {
        error: 'Questa risorsa è già presente in archivio.',
        resource: duplicate,
        ...(newSession ? { token: newSession.token, expiresAt: newSession.expiresAt } : {})
      });
    }

    const metadata = await fetchExternalMetadata(safeUrl);
    const newResource = sanitizeResourceRecord({
      id: crypto.randomUUID(),
      url: metadata.url,
      title: metadata.title,
      description: metadata.description,
      image: metadata.image,
      siteName: metadata.siteName,
      createdAt: new Date().toISOString()
    });

    if (!newResource) {
      return jsonResponse(422, { error: 'Impossibile validare i metadati della risorsa.' });
    }

    const updated = [newResource, ...existing];
    const persisted = await saveResources(updated);

    return jsonResponse(201, {
      resource: newResource,
      persisted,
      ...(newSession ? { token: newSession.token, expiresAt: newSession.expiresAt } : {})
    });
  }

  return jsonResponse(400, { error: 'Azione non supportata.' });
}
