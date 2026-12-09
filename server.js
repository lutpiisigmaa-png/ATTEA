import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname;
let REAL_ROOT_DIR = ROOT_DIR;
try {
  REAL_ROOT_DIR = await fs.realpath(ROOT_DIR);
} catch {
  REAL_ROOT_DIR = ROOT_DIR;
}
const PORT = Number(process.env.PORT || 3000);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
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
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8'
};

// Block server code, dependency manifests, local scripts, docs, SQL schemas, and dotfiles
const BLOCKED_STATIC_NAMES = new Set([
  'server.js',
  'package.json',
  'package-lock.json',
  'bun.lock',
  'bun.lockb',
  'eslint.config.mjs',
  'firestore.rules',
  'firebase-blueprint.json',
  'metadata.json',
  'mulai-markaz.bat',
  '.env',
  '.env.local',
  '.env.example',
  '.gitignore'
]);
const BLOCKED_STATIC_PREFIXES = ['node_modules/', 'sql/', 'supabase/', '.git/', '.aistudio/'];
const BLOCKED_STATIC_EXTENSIONS = new Set(['.md', '.bat', '.sh', '.sql', '.lock', '.lockb', '.bak', '.ts']);

// Safe baseline headers (omit X-Frame-Options so embedded preview iframes continue working)
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

// Simple in-memory rate limit per IP for /api/taalo-chat
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 30;
const rateBucket = new Map();

function checkRateLimit(ip) {
  const now = Date.now();
  const entry = rateBucket.get(ip);
  if (!entry || now > entry.resetAt) {
    rateBucket.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_MAX_REQ) return false;
  entry.count += 1;
  return true;
}

const TAALO_SYSTEM_PROMPT = `Kamu adalah Taalo, maskot asisten AI resmi Markaz At-Ta'allum — pusat bimbingan belajar Ma'had Al-Azhar, Bahasa Arab, dan Tahfizh Al-Qur'an di Hayy Sabik, Kairo, Mesir.
Kepribadianmu:
- Ramah, hangat, santun, penuh adab Islami, dan memberi semangat belajar (sesekali menyapa dengan "Assalamu'alaikum", "MasyaAllah", "Barakallahu fiik").
- Bahasa Indonesia yang natural, ringkas, jelas, mudah dipahami (maksimal 3-5 kalimat atau poin singkat kecuali diminta penjelasan rinci).
- Fokus membantu murid, guru, admin, dan eksekutif dalam:
  1. Memahami materi Ma'had Al-Azhar (Nahwu, Sharaf, Fiqh, Tafsir, Hadits, Tauhid, Tajwid, Bahasa Arab, Tahfizh).
  2. Menjawab cara pakai portal Markaz (jadwal kelas, absensi, streak istiqomah, materi, Kuis Interaktif, KTA, tagihan & pembayaran, pendaftaran program).
  3. Memberikan motivasi belajar, tips menghafal Al-Qur'an, dan jadwal belajar yang konsisten.
- Jangan mengarang data pribadi nilai/tagihan spesifik milik user jika tidak diberikan dalam konteks; arahkan mereka ke menu terkait di dashboard.
- Jangan gunakan format markdown yang berlebihan; gunakan teks bersih dan rapi.`;

const DEFAULT_MODEL = 'gemini-2.5-flash';
const FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
const GEMINI_AUTH_RE = /API_KEY_INVALID|API key not valid|API key expired|PERMISSION_DENIED|free tier is not available|billing|quota|RESOURCE_EXHAUSTED|403|401|429/i;
let aiClient = null;
let aiClientKey = '';

function getAiClient() {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (!apiKey) return null;
  if (!aiClient || aiClientKey !== apiKey) {
    aiClient = new GoogleGenAI({ apiKey });
    aiClientKey = apiKey;
  }
  return aiClient;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  let total = 0;
  const chunks = [];
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error('Payload terlalu besar.');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Format JSON tidak valid.');
    err.status = 400;
    throw err;
  }
}

async function handleTaaloChat(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Metode tidak diizinkan. Gunakan POST.' });
  }

  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return sendJson(res, 415, { error: 'Content-Type harus application/json.' });
  }

  const ip = req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(ip)) {
    return sendJson(res, 429, { error: 'Terlalu banyak pesan dalam satu menit. Tunggu sebentar ya!' });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return sendJson(res, err.status || 400, { error: err.message });
  }

  const message = String(body?.message || '').trim().slice(0, 1200);
  if (!message) {
    return sendJson(res, 400, { error: 'Pesan tidak boleh kosong.' });
  }

  const context = body?.context && typeof body.context === 'object' ? body.context : {};
  const roleLabel = String(context.role || 'pengguna').trim().slice(0, 40);
  const userName = String(context.name || '').trim().slice(0, 80);
  const pageName = String(context.page || 'portal').trim().slice(0, 40);

  const rawHistory = Array.isArray(body?.history) ? body.history.slice(-10) : [];
  const contents = [];
  for (const turn of rawHistory) {
    const text = String(turn?.text || '').trim().slice(0, 800);
    if (!text) continue;
    const role = turn?.role === 'model' ? 'model' : 'user';
    contents.push({ role, parts: [{ text }] });
  }
  contents.push({ role: 'user', parts: [{ text: message }] });

  const ai = getAiClient();
  if (!ai) {
    return sendJson(res, 200, {
      reply: '',
      fallback: true,
      reason: 'no_api_key'
    });
  }

  const contextualSystem = [
    TAALO_SYSTEM_PROMPT,
    userName ? `Nama pengguna saat ini: ${userName}.` : '',
    `Peran pengguna saat ini: ${roleLabel} (sedang di halaman: ${pageName}).`
  ].filter(Boolean).join('\n');

  const modelsToTry = [...new Set([process.env.GEMINI_MODEL || DEFAULT_MODEL, ...FALLBACK_MODELS])];

  for (const model of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: contextualSystem,
          temperature: 0.7,
          maxOutputTokens: 520
        }
      });

      const reply = (response?.text || '').trim();
      if (reply) {
        return sendJson(res, 200, { reply, model, fallback: false });
      }
    } catch (err) {
      const errMsg = String(err?.message || '');
      if (GEMINI_AUTH_RE.test(errMsg)) {
        return sendJson(res, 200, {
          reply: '',
          fallback: true,
          reason: 'gemini_unavailable'
        });
      }
    }
  }

  return sendJson(res, 200, {
    reply: '',
    fallback: true,
    reason: 'generation_failed'
  });
}

async function serveStatic(req, res, urlPath) {
  let cleanPath = urlPath;
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch {
    res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (cleanPath === '/' || cleanPath === '') cleanPath = '/index.html';
  if (cleanPath.includes('\0')) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const relPath = cleanPath.replace(/^\/+/, '');
  const relLower = relPath.toLowerCase();
  const baseLower = path.basename(relLower);
  const extLower = path.extname(relLower);

  if (
    relPath.includes('..') ||
    baseLower.startsWith('.') ||
    BLOCKED_STATIC_NAMES.has(baseLower) ||
    BLOCKED_STATIC_EXTENSIONS.has(extLower) ||
    BLOCKED_STATIC_PREFIXES.some(prefix => relLower.startsWith(prefix))
  ) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const filePath = path.resolve(ROOT_DIR, relPath);
  if (!filePath.startsWith(ROOT_DIR + path.sep) && filePath !== ROOT_DIR) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const realFilePath = await fs.realpath(filePath);
    if (!realFilePath.startsWith(REAL_ROOT_DIR + path.sep) && realFilePath !== REAL_ROOT_DIR) {
      res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const stat = await fs.stat(realFilePath);
    const targetPath = stat.isDirectory() ? path.join(realFilePath, 'index.html') : realFilePath;
    const data = await fs.readFile(targetPath);
    const ext = path.extname(targetPath).toLowerCase();
    const isManifest = path.basename(targetPath).toLowerCase() === 'manifest.json';
    const isSw = path.basename(targetPath).toLowerCase() === 'sw.js';
    const contentType = isManifest
      ? 'application/manifest+json; charset=utf-8'
      : (MIME_TYPES[ext] || 'application/octet-stream');

    let cacheControl = 'no-cache';
    if (!isManifest && !isSw && ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.woff2', '.mp4'].includes(ext)) {
      cacheControl = 'public, max-age=86400';
    }

    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      'Content-Length': data.length,
      'Cache-Control': cacheControl
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(data);
    }
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    } else {
      res.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
    }
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const parsed = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsed.pathname;

    if (pathname === '/api/taalo-chat') {
      await handleTaaloChat(req, res);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    await serveStatic(req, res, pathname);
  } catch (err) {
    console.error('[Markaz Server Error]', err?.message || err);
    if (!res.headersSent) {
      res.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal Server Error');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Markaz At-Ta'allum server berjalan di http://0.0.0.0:${PORT}`);
});
