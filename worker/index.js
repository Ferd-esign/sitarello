/**
 * Cloudflare Worker — Sito Ferd + Sintesi (Static Assets + API Risorse protetta)
 * Route API gestita: /api/sintesi/resources
 *
 * Binding opzionali / consigliati su Cloudflare Worker `sitarello`:
 * - Assets:       ASSETS (configurato in wrangler.jsonc)
 * - KV Namespace: SINTESI_RESOURCES_KV (per salvare le risorse in modo persistente e condiviso)
 * - Secret/Env:   SINTESI_RESOURCES_PASSWORD (opzionale: sovrascrive la password redazionale di default)
 * - Secret/Env:   SINTESI_SESSION_SECRET (opzionale: chiave HMAC per i token di sessione)
 */

const KV_RESOURCES_KEY = 'resources_list';
const DEFAULT_SALT = 'sintesi-risorse-v1::';
const DEFAULT_PASSWORD_DIGEST =
  '89953b97ed370817fbebe7a270f05ec4bf84de5f00a35c408113e50fde6619c9';

const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 ore
const MAX_AUTH_ATTEMPTS = 6;
const AUTH_WINDOW_MS = 15 * 60 * 1000; // 15 minuti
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
  return new Response(JSON.stringify(payload), {
    status,
    headers: securityHeaders()
  });
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToString(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const encoder = new TextEncoder();
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

async function sha256Hex(value) {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
}

async function hmacSignBase64Url(secret, message) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return bytesToBase64Url(new Uint8Array(sig));
}

function getSessionSecret(env) {
  if (env && typeof env.SINTESI_SESSION_SECRET === 'string' && env.SINTESI_SESSION_SECRET.trim()) {
    return env.SINTESI_SESSION_SECRET.trim();
  }
  return `sintesi-cf-session::${DEFAULT_PASSWORD_DIGEST}`;
}

async function verifyPassword(candidate, env) {
  if (typeof candidate !== 'string') return false;
  const normalized = candidate.trim();
  if (normalized.length === 0 || normalized.length > 256) {
    return false;
  }

  if (env && typeof env.SINTESI_RESOURCES_PASSWORD === 'string' && env.SINTESI_RESOURCES_PASSWORD.trim()) {
    const expectedHex = await sha256Hex(env.SINTESI_RESOURCES_PASSWORD.trim());
    const candidateHex = await sha256Hex(normalized);
    return timingSafeEqualStrings(expectedHex, candidateHex);
  }

  const expectedHex =
    env && typeof env.SINTESI_RESOURCES_PASSWORD_HASH === 'string' && env.SINTESI_RESOURCES_PASSWORD_HASH.trim()
      ? env.SINTESI_RESOURCES_PASSWORD_HASH.trim().toLowerCase()
      : DEFAULT_PASSWORD_DIGEST;

  const candidateHex = await sha256Hex(`${DEFAULT_SALT}${normalized}`);
  return timingSafeEqualStrings(expectedHex, candidateHex);
}

async function createSessionToken(env) {
  const exp = Date.now() + SESSION_TTL_MS;
  const nonceBytes = new Uint8Array(12);
  crypto.getRandomValues(nonceBytes);
  const nonce = toHex(nonceBytes);
  const payload = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ exp, nonce })));
  const sig = await hmacSignBase64Url(getSessionSecret(env), payload);
  return { token: `${payload}.${sig}`, expiresAt: exp };
}

async function verifySessionToken(token, env) {
  if (typeof token !== 'string' || !token.includes('.')) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = await hmacSignBase64Url(getSessionSecret(env), payload);
  if (!timingSafeEqualStrings(sig, expectedSig)) {
    return false;
  }

  try {
    const parsed = JSON.parse(base64UrlToString(payload));
    return typeof parsed.exp === 'number' && Date.now() < parsed.exp;
  } catch {
    return false;
  }
}

function extractTokenFromHeaders(headers) {
  const custom = headers.get('x-sintesi-token');
  if (custom && custom.trim()) return custom.trim();
  const auth = headers.get('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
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

function isPrivateIpLiteral(hostname) {
  const ipv4Match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const parts = ipv4Match.slice(1).map(Number);
    if (parts.some((n) => n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  const stripped = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (stripped.includes(':')) {
    if (stripped === '::1' || stripped === '::') return true;
    if (stripped.startsWith('fc') || stripped.startsWith('fd')) return true;
    if (
      stripped.startsWith('fe80:') ||
      stripped.startsWith('fe9') ||
      stripped.startsWith('fea') ||
      stripped.startsWith('feb')
    ) {
      return true;
    }
    if (stripped.startsWith('::ffff:')) {
      return isPrivateIpLiteral(stripped.slice(7));
    }
  }

  return false;
}

function assertSafeExternalUrl(rawUrl) {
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
    throw new Error("Credenziali incorporate nell'URL non consentite.");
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

  if (isPrivateIpLiteral(hostname)) {
    throw new Error('Indirizzo IP privato non consentito.');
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

  const rawSiteName = metaMap.get('og:site_name') || finalUrl.hostname.replace(/^www\./, '');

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
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'Accept-Language': 'it-IT,it;q=0.9,en;q=0.8'
        }
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          throw new Error("Troppi reindirizzamenti dall'URL indicato.");
        }
        const nextUrl = new URL(location, currentUrl);
        currentUrl = assertSafeExternalUrl(nextUrl.toString());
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
    createdAt:
      typeof item.createdAt === 'string' && !Number.isNaN(Date.parse(item.createdAt))
        ? item.createdAt
        : new Date().toISOString()
  };
}

async function readStaticSeedResources(request, env) {
  if (!env || !env.ASSETS) return [];
  try {
    const seedUrl = new URL('/sintesi/data/resources.json', request.url);
    const res = await env.ASSETS.fetch(seedUrl);
    if (!res.ok) return [];
    const parsed = await res.json();
    return Array.isArray(parsed) ? parsed.map(sanitizeResourceRecord).filter(Boolean) : [];
  } catch {
    return [];
  }
}

async function readResources(request, env) {
  if (env && env.SINTESI_RESOURCES_KV) {
    try {
      const raw = await env.SINTESI_RESOURCES_KV.get(KV_RESOURCES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map(sanitizeResourceRecord).filter(Boolean);
        }
      }
      return await readStaticSeedResources(request, env);
    } catch {
      // Fallback a memoria/statico se KV ha un errore temporaneo
    }
  }

  if (Array.isArray(memoryResourcesCache)) {
    return memoryResourcesCache;
  }

  const seeded = await readStaticSeedResources(request, env);
  memoryResourcesCache = seeded;
  return seeded;
}

async function saveResources(list, env) {
  memoryResourcesCache = list;
  if (env && env.SINTESI_RESOURCES_KV) {
    try {
      await env.SINTESI_RESOURCES_KV.put(KV_RESOURCES_KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function handleResourcesRequest(request, env) {
  const method = String(request.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const resources = await readResources(request, env);
    return jsonResponse(200, {
      resources,
      persistedStorage: Boolean(env && env.SINTESI_RESOURCES_KV)
    });
  }

  if (method !== 'POST') {
    return jsonResponse(405, { error: 'Metodo non consentito.' });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(400, { error: 'Payload JSON non valido.' });
  }

  if (!payload || typeof payload !== 'object') {
    return jsonResponse(400, { error: 'Richiesta non valida.' });
  }

  const ip =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';
  const action = String(payload.action || '').toLowerCase();

  // 1. Verifica password lato server e rilascio token firmato HMAC
  if (action === 'auth') {
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      return jsonResponse(429, {
        error: `Troppi tentativi falliti. Riprova tra ${rate.retryAfterSec} secondi.`
      });
    }

    if (!(await verifyPassword(payload.password, env))) {
      recordFailedAuth(ip);
      return jsonResponse(401, { error: 'Password non corretta.' });
    }

    clearFailedAuth(ip);
    const session = await createSessionToken(env);
    return jsonResponse(200, {
      authenticated: true,
      token: session.token,
      expiresAt: session.expiresAt
    });
  }

  // 2. Verifica sessione attiva
  if (action === 'verify') {
    const token = extractTokenFromHeaders(request.headers);
    return jsonResponse(200, { authenticated: await verifySessionToken(token, env) });
  }

  // 3. Flusso unificato: sblocco (password o token) + aggiunta risorsa in un solo passaggio
  if (action === 'unlock_and_add' || action === 'add') {
    let sessionToken = extractTokenFromHeaders(request.headers);
    let isAuthorized = await verifySessionToken(sessionToken, env);
    let newSession = null;

    if (!isAuthorized && typeof payload.password === 'string' && payload.password.trim()) {
      const rate = checkRateLimit(ip);
      if (!rate.allowed) {
        return jsonResponse(429, {
          error: `Troppi tentativi falliti. Riprova tra ${rate.retryAfterSec} secondi.`
        });
      }
      if (!(await verifyPassword(payload.password, env))) {
        recordFailedAuth(ip);
        return jsonResponse(401, { error: 'Password non corretta.' });
      }
      clearFailedAuth(ip);
      newSession = await createSessionToken(env);
      sessionToken = newSession.token;
      isAuthorized = true;
    }

    if (!isAuthorized) {
      return jsonResponse(401, { error: 'Password richiesta o sessione scaduta.' });
    }

    let safeUrl;
    try {
      safeUrl = assertSafeExternalUrl(payload.url);
    } catch (err) {
      return jsonResponse(400, { error: err.message || 'URL non valido.' });
    }

    const existing = await readResources(request, env);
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
    const persisted = await saveResources(updated, env);

    return jsonResponse(201, {
      resource: newResource,
      persisted,
      ...(newSession ? { token: newSession.token, expiresAt: newSession.expiresAt } : {})
    });
  }

  return jsonResponse(400, { error: 'Azione non supportata.' });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/sintesi/resources') {
      return handleResourcesRequest(request, env);
    }
    if (env && env.ASSETS) {
      // Sito Sintesi: servito direttamente da /sintesi/*
      if (url.pathname === '/sintesi' || url.pathname.startsWith('/sintesi/')) {
        return env.ASSETS.fetch(request);
      }

      // Sito Ferd: servito dalla sottocartella /ferd/* mantenendo le URL pulite alla root
      const ferdUrl = new URL(request.url);
      const cleanFerdPath = url.pathname.replace(/^\/ferd(?=\/|$)/, '') || '/';
      ferdUrl.pathname = cleanFerdPath === '/' ? '/ferd/' : `/ferd${cleanFerdPath}`;
      const assetRes = await env.ASSETS.fetch(new Request(ferdUrl.toString(), request));
      if (assetRes.status !== 404) {
        // Riscrive eventuali redirect interni (/ferd/...) verso la URL pubblica per evitare loop
        if (assetRes.status >= 300 && assetRes.status < 400) {
          const loc = assetRes.headers.get('Location');
          if (loc) {
            try {
              const locUrl = new URL(loc, request.url);
              if (locUrl.origin === url.origin && locUrl.pathname.startsWith('/ferd/')) {
                locUrl.pathname = locUrl.pathname.replace(/^\/ferd/, '') || '/';
                if (locUrl.pathname !== url.pathname) {
                  const headers = new Headers(assetRes.headers);
                  headers.set('Location', locUrl.pathname + locUrl.search);
                  return new Response(assetRes.body, { status: assetRes.status, headers });
                }
              }
            } catch { /* ignore */ }
          }
        }
        return assetRes;
      }

      // SPA fallback per route Ferd senza estensione
      const lastSegment = url.pathname.split('/').pop() || '';
      if (!lastSegment.includes('.')) {
        const spaUrl = new URL(request.url);
        spaUrl.pathname = '/ferd/';
        return env.ASSETS.fetch(new Request(spaUrl.toString(), request));
      }
      return assetRes;
    }
    return new Response('Not Found', { status: 404 });
  }
};
