// HTTP-Server: API unter /api/…, sonst die statischen Dateien aus public/ (beim Start in den Speicher geladen).
// Ersetzt Apache + .htaccess: dieselben Sicherheitsheader, HTTPS-Weiterleitung, keine Zugriffsprotokolle.
import http from 'node:http';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, posix } from 'node:path';
import zlib from 'node:zlib';
import { HttpError, parseBody } from './validate.mjs';

export const MAX_BODY = 65536;
export const MAX_DRAW_BODY = 512 * 1024;
// Adventsalbum (2.13): ein Foto bis 600 KB plus Vorschau, Base64 → eigene, größere Grenze nur für diesen Weg
export const MAX_PHOTO_BODY = 1_100_000;

// Für alle Antworten
const COMMON = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  // Keine Indexierung, kein KI-Training (TDM-Nutzungsvorbehalt, § 44b UrhG)
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet, noimageindex, noai, noimageai',
  'tdm-reservation': '1',
};
const STATIC_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; manifest-src 'self'; "
  + "worker-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const API_HEADERS = { 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" };

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.woff2': 'font/woff2',
};
const MUSIC_PATH = '/audio/background-music';
const MAX_MUSIC = 10 * 1024 * 1024; // liegt im Speicher
const NO_CACHE = new Set(['/index.html', '/sw.js']); // immer neu prüfen, damit Updates sofort ankommen

/**
 * Client-IP für das Rate-Limit. Mit client_ip_header zählt der LETZTE Eintrag: Den setzt der eigene
 * Reverse Proxy (Caddy ersetzt den Header, nginx mit $proxy_add_x_forwarded_for hängt an). Alles davor
 * kann der Client selbst mitschicken – der erste Eintrag wäre frei wählbar und hebelte das Rate-Limit aus.
 * Leerer oder fehlender Header: Adresse der Verbindung.
 * @param {string} remote  req.socket.remoteAddress
 * @param {unknown} hdr    Wert des konfigurierten Headers (mehrere gleichnamige Header fügt Node mit ", " zusammen)
 */
export function clientIp(remote, hdr) {
  if (typeof hdr !== 'string') return remote;
  const last = hdr.split(',').at(-1).trim();
  return last !== '' ? last : remote;
}

/** Liest public/ einmalig ein (inkl. gzip-Variante für Text). Versteckte Dateien außer .well-known bleiben draußen. */
export function loadStatic(dir, prefix = '') {
  const files = new Map();
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') && e.name !== '.well-known') continue;
    const full = join(dir, e.name);
    const url = `${prefix}/${e.name}`;
    if (e.isDirectory()) {
      for (const [k, v] of loadStatic(full, url)) files.set(k, v);
      continue;
    }
    if (!e.isFile() || e.name.endsWith('.php')) continue;
    const body = readFileSync(full);
    const type = TYPES[extname(e.name)] ?? 'application/octet-stream';
    const gz = /^(text\/|application\/(json|manifest)|image\/svg)/.test(type) && body.length > 1024 ? zlib.gzipSync(body, { level: 9 }) : null;
    files.set(url, { body, gz, type, mtime: new Date(Math.floor(statSync(full).mtimeMs / 1000) * 1000) });
  }
  return files;
}

/** Musikdatei des Betreibers (config.music). Fehlt sie oder ist sie zu groß: Hinweis im Protokoll, die App läuft ohne Musik. */
export function loadMusic(music) {
  if (!music) return null;
  try {
    const st = statSync(music.path);
    if (!st.isFile() || st.size === 0 || st.size > MAX_MUSIC) throw new Error(`keine Datei oder größer als ${MAX_MUSIC / 1048576} MB`);
    return { body: readFileSync(music.path), gz: null, type: TYPES[extname(music.path).toLowerCase()], mtime: new Date(Math.floor(st.mtimeMs / 1000) * 1000) };
  } catch (e) {
    console.error(`ZeroWichtel: Hintergrundmusik nicht geladen (${e.code ?? e.message}): ${music.path}`);
    return null;
  }
}

function send(res, status, headers, body = null) {
  res.writeHead(status, { ...COMMON, ...headers, ...(body !== null ? { 'Content-Length': body.length } : {}) });
  res.end(body);
}

/**
 * Liest den Körper bis MAX_BODY; größer → 413. Der Rest wird nur noch verworfen (nicht gespeichert),
 * damit der Client die Antwort sauber erhält; requestTimeout begrenzt die Dauer.
 */
function readBody(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size <= max) chunks.push(c);
    });
    req.on('end', () => (size > max ? reject(new HttpError(413, 'too_large', 'Anfrage zu groß.')) : resolve(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

/**
 * @param {object} o
 * @param {() => import('./app.mjs').App} o.getApp  aktuelle App (wird bei geänderter Konfiguration ausgetauscht)
 * @param {Map} o.files            Ergebnis von loadStatic()
 * @param {(now:number)=>void} [o.setTestNow]  nur in Tests: Uhrzeit aus dem Header X-ZW-Test-Now
 */
export function createServer({ getApp, files, setTestNow = null }) {
  async function api(req, res, path, app, hsts) {
    const { config } = app;
    const reply = (status, data) => send(res, status, { ...hsts, ...API_HEADERS, ...(data ? { 'Content-Type': 'application/json; charset=utf-8' } : {}) },
      data ? Buffer.from(JSON.stringify(data)) : null);
    const auth = typeof req.headers['x-zw-auth'] === 'string' ? req.headers['x-zw-auth'] : null;
    const hdr = config.client_ip_header ? req.headers[String(config.client_ip_header).toLowerCase()] : null;
    const ip = clientIp(req.socket.remoteAddress ?? '', hdr);
    if (setTestNow && req.headers['x-zw-test-now']) setTestNow(Number(req.headers['x-zw-test-now']));
    let body = {};
    let counted = false;
    try {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        // Vor dem Lesen zählen: Ist das Limit erschöpft, wird der Körper nur verworfen, nicht als JSON geprüft (Rechenzeit)
        try {
          app.countRequest({ method: req.method, path, ip });
        } catch (e) {
          await readBody(req, 0).catch(() => {});
          throw e;
        }
        counted = true;
        // Große Anfragen nur für Foto-Uploads mit gültigem Teilnehmerzugang (vorab geprüft, bevor gelesen wird)
        let max = MAX_BODY;
        if (req.method === 'POST' && path === '/me/photos' && app.photoUploadAllowed(auth)) max = MAX_PHOTO_BODY;
        // Ziehung (2.15): Bei Teams steckt die Mitgliederliste in jeder Zuordnung; große Teams sprengen sonst 64 KB
        else if (req.method === 'PUT' && /^\/rounds\/[A-Za-z0-9_-]{22}\/draw$/.test(path) && app.drawAllowed(auth, path.split('/')[2])) max = MAX_DRAW_BODY;
        body = parseBody(await readBody(req, max));
      }
    } catch (e) {
      if (e instanceof HttpError) return reply(e.status, { error: e.code, message: e.message });
      throw e;
    }
    const { status, data } = await app.handle({ method: req.method, path, body, auth, ip, counted });
    reply(status, data);
  }

  function serveStatic(req, res, rawPath, hsts) {
    const h = { ...hsts, 'Content-Security-Policy': STATIC_CSP };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { ...h, Allow: 'GET, HEAD' }, Buffer.from(''));
    let path;
    try {
      path = posix.normalize(decodeURIComponent(rawPath));
    } catch {
      return send(res, 400, h, Buffer.from(''));
    }
    if (/(^|\/)\.(?!well-known\/)/.test(path) || path.includes('\0')) return send(res, 403, { ...h, 'Content-Type': 'text/plain; charset=utf-8' }, Buffer.from('Verboten'));
    if (path.endsWith('/')) path += 'index.html';
    const f = path === MUSIC_PATH ? getApp().musicFile : files.get(path);
    if (!f) return send(res, 404, { ...h, 'Content-Type': 'text/plain; charset=utf-8' }, Buffer.from('Nicht gefunden'));

    const fh = { ...h, 'Content-Type': f.type, 'Last-Modified': f.mtime.toUTCString(), ...(NO_CACHE.has(path) ? { 'Cache-Control': 'no-cache' } : {}) };
    if (f.gz) fh.Vary = 'Accept-Encoding';
    const since = Date.parse(req.headers['if-modified-since'] ?? '');
    if (since >= f.mtime.getTime()) return send(res, 304, fh);
    // Teilanfragen (Audio, v. a. Safari): ein Bereich „bytes=a-b“, unkomprimiert
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      const size = f.body.length;
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end || start >= size) return send(res, 416, { ...h, 'Content-Range': `bytes */${size}` }, Buffer.from(''));
      return send(res, 206, { ...fh, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${size}` }, f.body.subarray(start, end + 1));
    }
    if (!f.gz) fh['Accept-Ranges'] = 'bytes';
    const gzip = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    send(res, 200, gzip ? { ...fh, 'Content-Encoding': 'gzip' } : fh, gzip ? f.gz : f.body);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const raw = req.url ?? '/';
      if (!raw.startsWith('/')) return send(res, 400, {}, Buffer.from(''));
      const app = getApp();
      const base = app.baseUrl;
      const httpsOnly = /^https:\/\//i.test(base);
      const hsts = httpsOnly ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {};
      // Hinter dem Reverse Proxy: nur HTTPS (der Proxy meldet das per X-Forwarded-Proto)
      if (httpsOnly && req.headers['x-forwarded-proto'] !== 'https') return send(res, 301, { ...hsts, Location: base + raw }, Buffer.from(''));
      const path = raw.split('?')[0];
      if (path === '/api' || path.startsWith('/api/')) return await api(req, res, path.slice(4) || '/', app, hsts);
      return serveStatic(req, res, path, hsts);
    } catch (e) {
      console.error(`ZeroWichtel: ${e?.stack ?? e}`);
      if (!res.headersSent) send(res, 500, API_HEADERS, Buffer.from('{"error":"server","message":"Interner Fehler."}'));
      else res.destroy();
    }
  });
  server.requestTimeout = 30000; // wie Apache „Timeout 30“
  server.headersTimeout = 20000;
  server.keepAliveTimeout = 5000;
  return server;
}
