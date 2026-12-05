// Dónde se guardan los datos del sitio.
//  - Archivos JSON en DATA_DIR: en una computadora, un VPS o Railway (con disco permanente).
//  - Redis (Upstash) + Vercel Blob: en Vercel, que no tiene disco permanente. Se activa solo si existen
//    KV_REST_API_URL/KV_REST_API_TOKEN (o UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN).
// Claves: config, bookings, users, sessions, sheets.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULTS = { bookings: [], users: [], sessions: {}, sheets: {}, sheetsStatus: {}, remindersStatus: {} };

function createStorage({ root }) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  const defaultConfig = () => JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
  if (url && token) return redisStorage({ url: url.replace(/\/$/, ''), token, defaultConfig });
  if (process.env.VERCEL) return unavailableStorage();
  return fileStorage({ dataDir: process.env.DATA_DIR || path.join(root, 'data'), defaultConfig });
}

// ---------- archivos ----------
function fileStorage({ dataDir, defaultConfig }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const uploadDir = path.join(dataDir, 'uploads');
  const backupDir = path.join(dataDir, 'config-backups');
  const file = (key) => path.join(dataDir, `${key}.json`);
  const queues = new Map(); // una fila por nombre de candado
  return {
    kind: 'archivos',
    ready: true,
    uploadDir,
    async get(key) {
      try { return JSON.parse(fs.readFileSync(file(key), 'utf8')); } catch { /* no existe todavía */ }
      if (key === 'config') { const c = defaultConfig(); this.set('config', c); return c; }
      return structuredClone(DEFAULTS[key]);
    },
    async set(key, value) {
      const f = file(key);
      fs.writeFileSync(f + '.tmp', JSON.stringify(value, null, 2));
      fs.renameSync(f + '.tmp', f);
    },
    // Un solo proceso: basta con una fila en memoria por cada candado.
    withLock(name, fn) {
      const prev = queues.get(name) || Promise.resolve();
      const run = prev.then(fn, fn);
      queues.set(name, run.catch(() => {}));
      return run;
    },
    async backupConfig(cfg) {
      fs.mkdirSync(backupDir, { recursive: true });
      fs.writeFileSync(path.join(backupDir, `config-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify(cfg, null, 2));
      const old = fs.readdirSync(backupDir).filter((f) => f.endsWith('.json')).sort();
      for (const f of old.slice(0, Math.max(0, old.length - 30))) fs.unlinkSync(path.join(backupDir, f));
    },
    async putUpload(name, buf) {
      fs.mkdirSync(uploadDir, { recursive: true });
      fs.writeFileSync(path.join(uploadDir, name), buf);
      return 'uploads/' + name;
    },
    isUpload: (v) => /^uploads\/[a-z0-9-]+\.(jpg|png|webp)$/.test(v) && fs.existsSync(path.join(uploadDir, v.slice('uploads/'.length))),
  };
}

// ---------- Redis (Upstash, API REST) + Vercel Blob ----------
function redisStorage({ url, token, defaultConfig }) {
  const P = 'fisioart:';
  async function cmd(...args) {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(15000) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data.error) throw new Error(`Redis: ${data.error || r.status}`);
    return data.result;
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  return {
    kind: 'redis',
    ready: true,
    async get(key) {
      const raw = await cmd('GET', P + key);
      if (raw != null) return JSON.parse(raw);
      if (key === 'config') { const c = defaultConfig(); await cmd('SET', P + 'config', JSON.stringify(c), 'NX'); return JSON.parse(await cmd('GET', P + 'config')); }
      return structuredClone(DEFAULTS[key]);
    },
    async set(key, value) { await cmd('SET', P + key, JSON.stringify(value)); },
    // Candado compartido entre todas las copias del servidor: dos reservas nunca escriben a la vez.
    async withLock(name, fn) {
      const key = `${P}lock:${name}`, me = crypto.randomUUID();
      const until = Date.now() + 20000;
      while ((await cmd('SET', key, me, 'NX', 'PX', '30000')) !== 'OK') {
        if (Date.now() > until) throw new Error('El sistema está ocupado; inténtalo de nuevo en unos segundos');
        await sleep(80 + Math.random() * 120);
      }
      try { return await fn(); }
      finally { await cmd('EVAL', "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end", '1', key, me).catch(() => {}); }
    },
    async backupConfig(cfg) {
      await cmd('LPUSH', P + 'config-backups', JSON.stringify({ at: new Date().toISOString(), config: cfg }));
      await cmd('LTRIM', P + 'config-backups', '0', '29');
    },
    async putUpload(name, buf, contentType) {
      // Vercel conecta Blob con BLOB_READ_WRITE_TOKEN (clásico) o con BLOB_STORE_ID + OIDC (nuevo); @vercel/blob acepta ambos.
      if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) throw new Error('Falta conectar Vercel Blob para subir fotos');
      const { put } = require('@vercel/blob');
      const out = await put(`uploads/${name}`, buf, { access: 'public', contentType, addRandomSuffix: true });
      return out.url;
    },
    isUpload: (v) => /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/uploads\/[A-Za-z0-9._-]+$/.test(v),
  };
}

// En Vercel sin base de datos: la API responde "no disponible" y el sitio se muestra en modo demostración.
function unavailableStorage() {
  const no = async () => { throw new Error('storage_not_configured'); };
  return { kind: 'ninguno', ready: false, get: no, set: no, withLock: no, backupConfig: no, putUpload: no, isUpload: () => false };
}

module.exports = { createStorage };
