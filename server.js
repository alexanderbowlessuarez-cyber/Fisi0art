// FisiOart website + booking server. Zero dependencies: Node.js 18+.
// Run: ADMIN_PASSWORD=yourpassword node server.js
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const notify = require('./notify');
const reminders = require('./reminders');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

if (!ADMIN_PASSWORD) {
  console.warn('[warn] ADMIN_PASSWORD is not set: the admin panel is disabled.');
}

// ---------- datos ----------
// Archivos en DATA_DIR (computadora, VPS, Railway) o Redis + Vercel Blob (Vercel). Ver storage.js.
const store = require('./storage').createStorage({ root: ROOT });
console.log(`[info] almacenamiento: ${store.kind}`);

// Estado de la petición en curso: se lee al empezar cada petición a la API y se guarda antes de responder.
let config = null;
let bookings = [];
let users = [];
let sessions = {};
const dirty = new Set();
const save = () => dirty.add('bookings');
const saveUsers = () => dirty.add('users');
const saveSessions = () => dirty.add('sessions');
async function loadState() {
  [config, bookings, users, sessions] = await Promise.all(['config', 'bookings', 'users', 'sessions'].map((k) => store.get(k)));
  dirty.clear();
}
async function flushState() {
  const state = { config, bookings, users, sessions };
  for (const k of dirty) await store.set(k, state[k]);
  dirty.clear();
}

// Tareas que siguen después de responder (avisos, planilla). En Vercel se mantienen vivas con waitUntil.
let waitUntil = null;
try { ({ waitUntil } = require('@vercel/functions')); } catch { /* fuera de Vercel no hace falta */ }
function defer(promise) {
  const p = Promise.resolve(promise).catch((e) => console.error('[tarea]', e.message));
  if (waitUntil) { try { waitUntil(p); } catch { /* sin contexto de Vercel */ } }
  return p;
}

// La planilla guarda en cada reserva dónde quedó anotada.
const recordCell = (id, cell) => store.withLock('state', async () => {
  const list = await store.get('bookings');
  const b = list.find((x) => x.id === id);
  if (!b) return;
  if (cell) b.sheetCell = cell; else delete b.sheetCell;
  await store.set('bookings', list);
});
const sheets = require('./sheets').create({ store, getConfig: () => config, recordCell });

// Short booking codes that are easy to read out on the phone: FA-4821 (grows to 5 digits if ever needed).
function newBookingCode() {
  const used = new Set(bookings.map((b) => b.id));
  for (let digits = 4; ; digits++) {
    for (let i = 0; i < 100; i++) {
      const id = `FA-${crypto.randomInt(10 ** (digits - 1), 10 ** digits)}`;
      if (!used.has(id)) return id;
    }
  }
}

// ---------- patient accounts ----------
const SESSION_DAYS = 60;
const hashPassword = (pw, salt = crypto.randomBytes(16).toString('hex')) =>
  ({ salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') });
function checkPassword(user, pw) {
  const { hash } = hashPassword(pw, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'));
}
const normPhone = (p) => String(p || '').replace(/[^\d]/g, '').replace(/^591(?=\d{8}$)/, '');
const normEmail = (e) => String(e || '').trim().toLowerCase();
function findUserByLogin(login) {
  const l = String(login || '').trim();
  if (l.includes('@')) return users.find((u) => u.email && u.email === normEmail(l));
  const p = normPhone(l);
  return p ? users.find((u) => normPhone(u.phone) === p) : undefined;
}
function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}
function currentUser(req) {
  const token = parseCookies(req).fa_session;
  const s = token && sessions[token];
  if (!s || s.expires < Date.now()) return null;
  return users.find((u) => u.id === s.userId) || null;
}
function startSession(req, res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions[token] = { userId: user.id, expires: Date.now() + SESSION_DAYS * 86400000 };
  for (const [k, v] of Object.entries(sessions)) if (v.expires < Date.now()) delete sessions[k];
  saveSessions();
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `fa_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`);
}
const publicUser = (u) => ({ name: u.name, phone: u.phone, email: u.email });

// ---------- time helpers (all in clinic timezone) ----------
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const toHHMM = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function nowInClinic() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
const dayIndex = (dateStr) => Math.round(Date.parse(dateStr + 'T00:00:00Z') / 86400000);
const weekday = (dateStr) => new Date(dateStr + 'T00:00:00Z').getUTCDay(); // 0 = Sunday
const isValidDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'))
  && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

// ---------- availability ----------
// Each location (sede) has its own therapists, so capacity and existing bookings are counted per location.
const locationList = () => config.business.locations || [];
const findLocation = (label) => locationList().find((l) => l.label === label);
function slotsFor(service, date, location, excludeId) {
  if (!location) return [];
  if (!isValidDate(date) || (config.closedDates || []).includes(date)) return [];
  const now = nowInClinic();
  const diff = dayIndex(date) - dayIndex(now.date);
  if (diff < 0 || diff > config.maxDaysAhead) return [];

  const ranges = service.schedule[String(weekday(date))] || [];
  const step = service.step || config.slotMinutes;
  const capacity = location.capacity?.[service.pool] ?? config.pools[service.pool]?.capacity ?? 1;
  // Earliest bookable minute of `date`, honouring the minimum notice (may be negative = no limit).
  const earliest = now.minutes + config.minNoticeHours * 60 - diff * 1440;

  const single = locationList().length <= 1;
  const sameDay = bookings.filter((b) => b.id !== excludeId && b.date === date && b.status !== 'cancelled' && poolOf(b.serviceId) === service.pool
    && (single || b.location === location.label));
  const out = [];
  for (const [from, to] of ranges) {
    for (let t = toMin(from); t + service.duration <= toMin(to); t += step) {
      if (t < earliest) continue;
      const end = t + service.duration;
      const overlapping = sameDay.filter((b) => toMin(b.time) < end && toMin(b.time) + b.duration > t).length;
      out.push({ time: toHHMM(t), remaining: Math.max(0, capacity - overlapping) });
    }
  }
  return out;
}
const poolOf = (serviceId) => config.services.find((s) => s.id === serviceId)?.pool;
const activeService = (id) => config.services.find((s) => s.id === id && s.active !== false);

// ---------- avisos al personal ----------
const fmtDay = (date) => new Intl.DateTimeFormat('es', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(date + 'T00:00:00Z'));
function bookingLines(b) {
  return [
    `${b.serviceName}${b.location ? ' · ' + b.location : ''}`,
    `${fmtDay(b.date)}, ${b.time} (${b.duration} min)`,
    `Paciente: ${b.name} · ${b.phone}${b.email ? ' · ' + b.email : ''}`,
    b.notes ? `Nota: ${b.notes}` : '',
    b.userId ? 'Reservó con cuenta.' : '',
  ].filter(Boolean).join('\n');
}
const tellStaff = (subject, text) => { defer(notify.notifyStaff(subject, text)); };

// ---------- http helpers ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.xml': 'application/xml; charset=utf-8', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};
function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readJson(req, limit = 20000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}
function isAdmin(req) {
  if (!ADMIN_PASSWORD) return false;
  const given = Buffer.from((req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(ADMIN_PASSWORD);
  return given.length === want.length && crypto.timingSafeEqual(given, want);
}

// Simple in-memory rate limit for booking creation: 10 per IP per 10 minutes.
const hits = new Map();
function rateLimited(key, max = 10) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < 600000);
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > 600000) hits.delete(k);
  return list.length > max;
}
const clientIp = (req) => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

function validateContact({ name, phone, email }) {
  const errors = {};
  if (name.length < 2) errors.name = 'required';
  if (!/^[+\d][\d\s().-]{6,}$/.test(phone)) errors.phone = 'invalid';
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'invalid';
  return errors;
}

// ---------- edición del sitio desde el panel ----------
const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const isHttps = (v) => v === '' || /^https:\/\/[^\s"'<>]+$/.test(v);
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
const int = (v, min, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : null; };

// Returns { config, renames } or { errors: [...] }. Never trusts the browser: every field is rebuilt and checked.
function validateSiteConfig(input) {
  const errors = [];
  const out = JSON.parse(JSON.stringify(config));
  const b = input.business || {};
  out.business = { ...out.business };
  for (const k of ['phone', 'whatsapp', 'email', 'instagram', 'tiktok', 'tagline', 'city']) out.business[k] = str(b[k], 120);
  for (const k of ['whatsappUrl', 'facebook']) {
    out.business[k] = str(b[k], 300);
    if (!isHttps(out.business[k])) errors.push(`${k === 'facebook' ? 'Facebook' : 'Enlace de WhatsApp'}: debe empezar con https://`);
  }
  if (out.business.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.business.email)) errors.push('Correo de contacto no válido');

  // Sedes
  const renames = [];
  const locs = Array.isArray(b.locations) ? b.locations : [];
  if (!locs.length) errors.push('Debe haber al menos una sede');
  const labels = new Set();
  out.business.locations = locs.map((l, i) => {
    const label = str(l.label, 60), address = str(l.address, 160), mapsUrl = str(l.mapsUrl, 400);
    if (!label) errors.push(`Sede ${i + 1}: falta el nombre`);
    if (labels.has(label)) errors.push(`Sede «${label}» está repetida`);
    labels.add(label);
    if (!isHttps(mapsUrl)) errors.push(`Sede ${label || i + 1}: el enlace de Google Maps debe empezar con https://`);
    const clinic = int(l.capacity?.clinic, 1, 50), group = int(l.capacity?.group, 1, 500);
    if (clinic === null) errors.push(`Sede ${label}: el máximo de reservas por horario debe ser un número entre 1 y 50`);
    if (group === null) errors.push(`Sede ${label}: cupo por reunión / evento debe ser un número entre 1 y 500`);
    const prev = str(l.previousLabel, 60);
    if (prev && prev !== label) renames.push([prev, label]);
    return { label, address, mapsUrl, capacity: { clinic, group } };
  });

  // Servicios
  const svcs = Array.isArray(input.services) ? input.services : [];
  if (!svcs.some((x) => x.active !== false)) errors.push('Debe haber al menos un servicio activo');
  const ids = new Set();
  out.services = svcs.map((x, i) => {
    const name = str(x.name?.es ?? x.name, 80);
    if (!name) errors.push(`Servicio ${i + 1}: falta el nombre`);
    let id = str(x.id, 60).toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!id) id = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'servicio';
    while (ids.has(id)) id += '-2';
    ids.add(id);
    const duration = int(x.duration, 10, 480);
    if (duration === null) errors.push(`${name}: la duración debe estar entre 10 y 480 minutos`);
    const pool = x.pool === 'group' ? 'group' : 'clinic';
    const schedule = {};
    for (const d of ['0', '1', '2', '3', '4', '5', '6']) {
      const ranges = Array.isArray(x.schedule?.[d]) ? x.schedule[d] : [];
      const ok = [];
      for (const r of ranges) {
        if (!Array.isArray(r) || !isTime(r[0]) || !isTime(r[1]) || r[0] >= r[1]) { errors.push(`${name}: horario no válido (${(r || []).join('–')}); usa el formato 08:00-12:00`); continue; }
        ok.push([r[0], r[1]]);
      }
      if (ok.length) schedule[d] = ok;
    }
    const prevSvc = config.services.find((p) => p.id === id) || {};
    return {
      id, pool, duration, price: str(x.price, 40), active: x.active !== false,
      ...(pool === 'group' ? { step: duration } : {}),
      name: { ...(prevSvc.name || {}), es: name },
      description: { ...(prevSvc.description || {}), es: str(x.description?.es ?? x.description, 400) },
      schedule,
    };
  });

  // Reglas de reserva
  const r = input.rules || {};
  const minNotice = int(r.minNoticeHours, 0, 168), maxDays = int(r.maxDaysAhead, 1, 365), slot = int(r.slotMinutes, 5, 120);
  if (minNotice === null) errors.push('Anticipación mínima: entre 0 y 168 horas');
  if (maxDays === null) errors.push('Días de anticipación máxima: entre 1 y 365');
  if (![10, 15, 20, 30, 45, 60].includes(slot)) errors.push('Intervalo entre horarios: 10, 15, 20, 30, 45 o 60 minutos');
  out.minNoticeHours = minNotice; out.maxDaysAhead = maxDays; out.slotMinutes = slot;
  out.closedDates = [...new Set((Array.isArray(r.closedDates) ? r.closedDates : []).map((d) => str(d, 10)).filter(isValidDate))].sort();

  // Nuestro equipo: foto, nombre, especialidad y sede (opcional) de cada terapeuta
  const team = Array.isArray(input.team) ? input.team.slice(0, 40) : [];
  out.team = team.map((m, i) => {
    const name = str(m?.name, 80);
    if (!name) errors.push(`Equipo, terapeuta ${i + 1}: falta el nombre`);
    let location = str(m?.location, 60);
    const ren = renames.find(([from]) => from === location); if (ren) location = ren[1];
    if (!labels.has(location)) location = '';
    const photo = str(m?.photo, 600);
    return { name, role: str(m?.role, 120), location, photo: photo && store.isUpload(photo) ? photo : '' };
  });

  // Diseño: paleta de colores y orden de secciones
  const PALETTES = ['rosa', 'terracota', 'oro', 'salvia', 'turquesa', 'azul', 'ciruela', 'grafito'];
  const COLOR_KEYS = ['paper', 'paper2', 'card', 'ink', 'ink2', 'line', 'accent', 'accentInk', 'soft', 'contactBg', 'contactFg', 'wa'];
  const SECTIONS = ['servicios', 'enfoque', 'equipo', 'grupos', 'sedes', 'reservar', 'insta', 'faq', 'contacto'];
  const hex = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : '');
  const th = input.theme || {};
  const pickColors = (o) => Object.fromEntries(COLOR_KEYS.filter((k) => hex(o?.[k])).map((k) => [k, hex(o[k])]));
  const colors = pickColors(th.colors);
  if (th.palette === 'custom') { if (hex(th.accent)) colors.accent ??= hex(th.accent); if (hex(th.paper)) colors.paper ??= hex(th.paper); } // formato anterior
  out.theme = {
    palette: PALETTES.includes(th.palette) ? th.palette : 'rosa',
    mode: ['auto', 'light', 'dark'].includes(th.mode) ? th.mode : 'auto',
    colors, dark: pickColors(th.dark),
  };
  const ly = input.layout || {};
  out.layout = {
    order: [...new Set([...(Array.isArray(ly.order) ? ly.order : []).filter((k) => SECTIONS.includes(k)), ...SECTIONS])],
    hidden: [...new Set((Array.isArray(ly.hidden) ? ly.hidden : []).filter((k) => SECTIONS.includes(k) && k !== 'reservar'))],
  };

  // Recordatorios por WhatsApp
  const rm = input.reminders || {};
  const hrs = rm.hoursBefore == null ? 12 : int(rm.hoursBefore, 1, 48);
  if (hrs === null) errors.push('Recordatorios: las horas de anticipación deben estar entre 1 y 48');
  const qs = str(rm.quietStart || '22:00', 5), qe = str(rm.quietEnd || '07:00', 5);
  if (!isTime(qs) || !isTime(qe)) errors.push('Recordatorios: escribe las horas de descanso como 22:00 y 07:00');
  out.reminders = { enabled: rm.enabled !== false, hoursBefore: hrs, quietStart: qs, quietEnd: qe };

  // Textos y fotos
  const content = {};
  const inC = input.content && typeof input.content === 'object' ? input.content : {};
  for (const [k, v] of Object.entries(inC).slice(0, 200)) {
    if (!/^[a-z0-9.]{2,40}$/i.test(k)) continue;
    if (k.startsWith('img.')) {
      if (typeof v === 'string' && store.isUpload(v)) content[k] = v;
      continue;
    }
    const text = str(v, 800);
    if (text) content[k] = text;
  }
  out.content = content;
  return errors.length ? { errors: [...new Set(errors)] } : { config: out, renames };
}

async function saveSiteConfig(next) {
  await store.backupConfig(config); // copia de la versión anterior (se guardan las últimas 30)
  config = next;
  dirty.add('config');
}

// ---------- routes ----------
async function handleApi(req, res, url) {
  const p = url.pathname;

  if (req.method === 'GET' && p === '/api/config') {
    const { business, services, maxDaysAhead, closedDates, timezone } = config;
    return send(res, 200, {
      business, maxDaysAhead, closedDates, timezone, today: nowInClinic().date, content: config.content || {}, team: config.team || [], theme: config.theme || {}, layout: config.layout || {},
      reminders: { on: reminders.active(config), hours: reminders.settings(config).hoursBefore },
      services: services.filter((s) => s.active !== false).map(({ id, name, description, duration, price, schedule, pool }) => ({
        id, name, description, duration, price, group: pool === 'group',
        days: Object.keys(schedule).filter((d) => schedule[d].length).map(Number),
      })),
    });
  }

  if (req.method === 'GET' && p === '/api/availability') {
    const service = activeService(url.searchParams.get('service'));
    const date = url.searchParams.get('date') || '';
    const location = locationList().length > 1 ? findLocation(url.searchParams.get('location') || '') : (locationList()[0] || {});
    if (!service || !isValidDate(date) || !location) return send(res, 400, { error: 'invalid_request' });
    const ex = url.searchParams.get('exclude');
    const owner = ex && currentUser(req);
    const excludeId = owner && bookings.some((b) => b.id === ex && b.userId === owner.id) ? ex : undefined;
    return send(res, 200, { date, slots: slotsFor(service, date, location, excludeId) });
  }

  if (req.method === 'POST' && p === '/api/bookings') {
    if (rateLimited('book:' + clientIp(req))) return send(res, 429, { error: 'rate_limited' });
    const user = currentUser(req);
    let body; try { body = await readJson(req); } catch { return send(res, 400, { error: 'invalid_request' }); }
    if (body.website) return send(res, 200, { ok: true }); // honeypot

    const service = activeService(body.serviceId);
    const name = clean(body.name, 80), phone = clean(body.phone, 30), email = clean(body.email, 120), notes = clean(body.notes, 500);
    const date = clean(body.date, 10), time = clean(body.time, 5);
    const errors = {};
    if (!service) errors.serviceId = 'required';
    if (name.length < 2) errors.name = 'required';
    if (!/^[+\d][\d\s().-]{6,}$/.test(phone)) errors.phone = 'invalid';
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'invalid';
    const locations = (config.business.locations || []).map((l) => l.label);
    const location = clean(body.location, 80);
    if (locations.length > 1 && !locations.includes(location)) errors.location = 'required';
    if (Object.keys(errors).length) return send(res, 422, { error: 'validation', fields: errors });

    // Check and insert synchronously so two requests can't take the same last spot.
    const slot = slotsFor(service, date, findLocation(location) || locationList()[0] || {}).find((s) => s.time === time);
    if (!slot || slot.remaining < 1) return send(res, 409, { error: 'slot_taken' });

    const booking = {
      id: newBookingCode(), userId: user ? user.id : undefined,
      serviceId: service.id, serviceName: service.name.es, duration: service.duration,
      location: locations.length > 1 ? location : (locations[0] || ''),
      date, time, name, phone, email, notes, remind: body.remind !== false,
      status: 'confirmed', createdAt: new Date().toISOString(),
    };
    bookings.push(booking); save();
    console.log(`[booking] ${booking.id} ${date} ${time} ${service.id} ${name}`);
    tellStaff(`Nueva reserva ${booking.id}`, bookingLines(booking));
    defer(sheets.booked(booking));
    return send(res, 201, { ok: true, booking: { id: booking.id, serviceId: booking.serviceId, date, time, duration: booking.duration, location: booking.location } });
  }

  // ----- recordatorios: el programador (GitHub Actions) llama aquí cada 15 minutos -----
  if (p === '/api/cron/reminders' && (req.method === 'POST' || req.method === 'GET')) {
    const secret = process.env.CRON_SECRET || '';
    const given = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!secret) return send(res, 503, { error: 'cron_not_configured' });
    if (given.length !== secret.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret))) return send(res, 401, { error: 'unauthorized' });
    const result = await reminders.run({ bookings, config, now: nowInClinic() });
    if (result.sent || result.failed) save();
    const prev = await store.get('remindersStatus');
    await store.set('remindersStatus', {
      lastRun: new Date().toISOString(), lastResult: result,
      lastSent: result.sent ? new Date().toISOString() : prev.lastSent,
      lastError: result.errors.length ? result.errors[0] : (result.sent ? '' : prev.lastError || ''),
      sentTotal: (prev.sentTotal || 0) + result.sent,
    });
    return send(res, 200, result);
  }

  // ----- patient accounts -----
  if (p.startsWith('/api/account/')) {
    if (req.method === 'POST' && (p === '/api/account/register' || p === '/api/account/login')) {
      if (rateLimited('acct:' + clientIp(req), 20)) return send(res, 429, { error: 'rate_limited' });
      let body; try { body = await readJson(req); } catch { return send(res, 400, { error: 'invalid_request' }); }
      const password = String(body.password || '');
      if (p === '/api/account/login') {
        const user = findUserByLogin(body.login);
        if (!user || !checkPassword(user, password)) return send(res, 401, { error: 'bad_login' });
        startSession(req, res, user);
        return send(res, 200, { ok: true, user: publicUser(user) });
      }
      const name = clean(body.name, 80), phone = clean(body.phone, 30), email = normEmail(clean(body.email, 120));
      const errors = validateContact({ name, phone, email });
      if (password.length < 6) errors.password = 'short';
      if (Object.keys(errors).length) return send(res, 422, { error: 'validation', fields: errors });
      if (findUserByLogin(phone) || (email && findUserByLogin(email))) return send(res, 409, { error: 'account_exists' });
      const user = { id: crypto.randomUUID(), name, phone, email, ...hashPassword(password), createdAt: new Date().toISOString() };
      users.push(user); saveUsers();
      startSession(req, res, user);
      console.log(`[account] new ${name}`);
      return send(res, 201, { ok: true, user: publicUser(user) });
    }
    if (req.method === 'POST' && p === '/api/account/logout') {
      const token = parseCookies(req).fa_session;
      if (token && sessions[token]) { delete sessions[token]; saveSessions(); }
      res.setHeader('Set-Cookie', 'fa_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
      return send(res, 200, { ok: true });
    }
    const user = currentUser(req);
    if (!user) return send(res, 401, { error: 'not_logged_in' });
    if (req.method === 'GET' && p === '/api/account/me') {
      const today = nowInClinic().date;
      const mine = bookings.filter((b) => b.userId === user.id && b.date >= today && b.status === 'confirmed')
        .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
        .map(({ id, serviceId, date, time, duration, location }) => ({ id, serviceId, date, time, duration, location }));
      return send(res, 200, { user: publicUser(user), bookings: mine });
    }
    if (req.method === 'PATCH' && p === '/api/account/me') {
      let body; try { body = await readJson(req); } catch { return send(res, 400, { error: 'invalid_request' }); }
      const name = clean(body.name, 80), phone = clean(body.phone, 30), email = normEmail(clean(body.email, 120));
      const errors = validateContact({ name, phone, email });
      if (Object.keys(errors).length) return send(res, 422, { error: 'validation', fields: errors });
      const clash = users.find((u) => u.id !== user.id && (normPhone(u.phone) === normPhone(phone) || (email && u.email === email)));
      if (clash) return send(res, 409, { error: 'account_exists' });
      Object.assign(user, { name, phone, email }); saveUsers();
      return send(res, 200, { ok: true, user: publicUser(user) });
    }
    const cm = p.match(/^\/api\/account\/bookings\/(FA-\d{4,8})\/cancel$/);
    if (cm && req.method === 'POST') {
      const b = bookings.find((x) => x.id === cm[1] && x.userId === user.id);
      if (!b) return send(res, 404, { error: 'not_found' });
      if (b.status !== 'confirmed' || b.date < nowInClinic().date) return send(res, 409, { error: 'not_cancellable' });
      b.status = 'cancelled'; b.cancelledBy = 'patient'; b.updatedAt = new Date().toISOString(); save();
      console.log(`[booking] ${b.id} cancelled by patient`);
      tellStaff(`Cita cancelada ${b.id}`, 'El paciente canceló esta cita desde su cuenta. El horario quedó libre.\n' + bookingLines(b));
      defer(sheets.cancelled(b));
      return send(res, 200, { ok: true });
    }
    const rm = p.match(/^\/api\/account\/bookings\/(FA-\d{4,8})\/reschedule$/);
    if (rm && req.method === 'POST') {
      const b = bookings.find((x) => x.id === rm[1] && x.userId === user.id);
      if (!b) return send(res, 404, { error: 'not_found' });
      if (b.status !== 'confirmed' || b.date < nowInClinic().date) return send(res, 409, { error: 'not_reschedulable' });
      let body; try { body = await readJson(req); } catch { return send(res, 400, { error: 'invalid_request' }); }
      const date = clean(body.date, 10), time = clean(body.time, 5);
      const service = config.services.find((s) => s.id === b.serviceId);
      const location = findLocation(b.location) || locationList()[0] || {};
      const slot = service && slotsFor(service, date, location, b.id).find((s) => s.time === time);
      if (!slot || slot.remaining < 1) return send(res, 409, { error: 'slot_taken' });
      const before = `${fmtDay(b.date)}, ${b.time}`;
      const oldCell = b.sheetCell;
      b.rescheduledFrom = { date: b.date, time: b.time };
      b.date = date; b.time = time; b.updatedAt = new Date().toISOString();
      delete b.reminder; // se enviará uno nuevo para la nueva fecha
      save();
      console.log(`[booking] ${b.id} rescheduled to ${date} ${time}`);
      tellStaff(`Cita reprogramada ${b.id}`, `Antes: ${before}\nAhora:\n` + bookingLines(b));
      defer(sheets.moved(b, oldCell));
      return send(res, 200, { ok: true, booking: { id: b.id, serviceId: b.serviceId, date, time, duration: b.duration, location: b.location } });
    }
    return send(res, 404, { error: 'not_found' });
  }

  // ----- admin -----
  if (p.startsWith('/api/admin/')) {
    if (!isAdmin(req)) {
      // Demasiados intentos con contraseña incorrecta desde la misma dirección: se bloquea 10 minutos.
      if (rateLimited('admin-fail:' + clientIp(req), 10)) return send(res, 429, { error: 'rate_limited' });
      return send(res, 401, { error: 'unauthorized' });
    }

    if (req.method === 'GET' && p === '/api/admin/site') {
      return send(res, 200, { config });
    }
    if (req.method === 'PUT' && p === '/api/admin/site') {
      let body; try { body = await readJson(req, 300000); } catch { return send(res, 400, { error: 'invalid_request' }); }
      const result = validateSiteConfig(body || {});
      if (result.errors) return send(res, 422, { error: 'validation', errors: result.errors });
      for (const [from, to] of result.renames) {
        defer(sheets.renameLocation(from, to));
        for (const bk of bookings) {
          if (bk.location === from) bk.location = to;
          if (bk.sheetCell && bk.sheetCell.location === from) bk.sheetCell.location = to;
        }
      }
      if (result.renames.length) save();
      await saveSiteConfig(result.config);
      console.log('[admin] sitio actualizado');
      return send(res, 200, { ok: true, config: result.config });
    }
    if (req.method === 'POST' && p === '/api/admin/upload') {
      let body; try { body = await readJson(req, 8 * 1024 * 1024); } catch { return send(res, 413, { error: 'too_large' }); }
      const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl || ''));
      const slot = String(body.slot || '').replace(/[^a-z0-9-]/gi, '').toLowerCase().slice(0, 20) || 'foto';
      if (!m) return send(res, 400, { error: 'bad_image' });
      const buf = Buffer.from(m[2], 'base64');
      const magic = { jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46] }[m[1]];
      if (buf.length > 6 * 1024 * 1024 || !magic.every((v, i) => buf[i] === v)) return send(res, 400, { error: 'bad_image' });
      const file = `${slot}-${Date.now()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
      try {
        return send(res, 201, { ok: true, path: await store.putUpload(file, buf, `image/${m[1]}`) });
      } catch (e) {
        console.error('[foto]', e.message);
        return send(res, 503, { error: 'upload_unavailable', message: e.message });
      }
    }
    if (req.method === 'GET' && p === '/api/admin/sheet-status') return send(res, 200, await sheets.status());
    if (req.method === 'POST' && p === '/api/admin/sheet-sync') {
      if (!sheets.configured()) return send(res, 503, { error: 'not_configured' });
      await sheets.syncAll(bookings, nowInClinic().date);
      return send(res, 200, await sheets.status());
    }
    if (req.method === 'GET' && p === '/api/admin/reminders-status') {
      return send(res, 200, { configured: reminders.configured(), cron: reminders.cronConfigured(), settings: reminders.settings(config), status: await store.get('remindersStatus') });
    }
    if (req.method === 'POST' && p === '/api/admin/reminders-test') {
      if (!reminders.configured()) return send(res, 503, { error: 'not_configured' });
      let body; try { body = await readJson(req); } catch { return send(res, 400, { error: 'invalid_request' }); }
      try { return send(res, 200, { ok: true, to: await reminders.sendTest(clean(body.phone, 30), config) }); }
      catch (e) { return send(res, 502, { error: 'send_failed', message: e.message }); }
    }
    if (req.method === 'GET' && p === '/api/admin/notify-status') {
      return send(res, 200, { email: notify.smtpConfigured() && notify.staffEmails().length > 0, whatsapp: notify.whatsappConfigured() });
    }
    if (req.method === 'POST' && p === '/api/admin/notify-test') {
      const results = await notify.notifyStaff('Prueba de avisos de FisiOart', 'Si recibes este mensaje, los avisos de reservas nuevas están funcionando.');
      return send(res, 200, { results });
    }
    if (req.method === 'GET' && p === '/api/admin/bookings') {
      const from = url.searchParams.get('from') || '0000-00-00';
      const list = bookings.filter((b) => b.date >= from).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      return send(res, 200, { bookings: list });
    }
    const m = p.match(/^\/api\/admin\/bookings\/([A-Z0-9-]{4,12})$/);
    if (m && req.method === 'PATCH') {
      const b = bookings.find((x) => x.id === m[1]);
      if (!b) return send(res, 404, { error: 'not_found' });
      let body; try { body = await readJson(req); } catch { return send(res, 400, { error: 'invalid_request' }); }
      if (!['confirmed', 'cancelled', 'attended', 'no-show'].includes(body.status)) return send(res, 400, { error: 'invalid_status' });
      const prevStatus = b.status;
      b.status = body.status; b.updatedAt = new Date().toISOString(); save();
      if (body.status === 'cancelled' && prevStatus !== 'cancelled') defer(sheets.cancelled(b));
      if (prevStatus === 'cancelled' && body.status !== 'cancelled') defer(sheets.booked(b));
      return send(res, 200, { ok: true, booking: b });
    }
  }

  return send(res, 404, { error: 'not_found' });
}

function serveStatic(req, res, url) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Bad request'); }
  if (rel === '/healthz') return send(res, 200, 'ok');
  if (rel === '/') rel = '/index.html';
  if (rel === '/admin') rel = '/admin.html';
  const isUpload = rel.startsWith('/uploads/');
  if (isUpload && !store.uploadDir) return send(res, 404, 'Not found');
  const base = isUpload ? store.uploadDir : PUBLIC_DIR;
  const file = path.normalize(path.join(base, isUpload ? rel.slice('/uploads'.length) : rel));
  if (!file.startsWith(base + path.sep)) return send(res, 403, 'Forbidden');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      const page = path.join(PUBLIC_DIR, '404.html');
      return fs.readFile(page, (e2, html) => (e2 ? send(res, 404, 'Not found') : (res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }), res.end(html))));
    }
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    fs.createReadStream(file).pipe(res);
  });
}

// ---------- entrada de peticiones ----------
// La respuesta se arma en memoria y se envía recién después de guardar los datos.
function recorder() {
  return {
    statusCode: 200, headers: {}, body: undefined, done: false,
    setHeader(k, v) { this.headers[k] = v; },
    writeHead(status, headers) { this.statusCode = status; Object.assign(this.headers, headers || {}); return this; },
    end(body) { this.body = body; this.done = true; },
  };
}
// Estas rutas no cambian reservas ni cuentas: no necesitan el candado.
const NO_LOCK = new Set(['/api/admin/sheet-sync', '/api/admin/notify-test', '/api/admin/upload', '/api/admin/reminders-test']);
// Estas rutas cambian reservas aunque se llamen con GET.
const ALWAYS_LOCK = new Set(['/api/cron/reminders']);
// Dentro de una misma copia del servidor, las peticiones a la API se atienden de a una.
let apiQueue = Promise.resolve();
const inQueue = (fn) => { const run = apiQueue.then(fn, fn); apiQueue = run.catch(() => {}); return run; };

async function handleApiRequest(req, res, url) {
  if (!store.ready) return send(res, 503, { error: 'storage_not_configured' });
  const rec = recorder();
  const mutating = ALWAYS_LOCK.has(url.pathname) || (!['GET', 'HEAD'].includes(req.method) && !NO_LOCK.has(url.pathname));
  try {
    await inQueue(async () => {
      const work = async () => {
        await loadState();
        await handleApi(req, rec, url);
        if (mutating) await flushState();
      };
      if (mutating) await store.withLock('state', work); else await work();
    });
  } catch (e) {
    console.error(e);
    rec.statusCode = 500;
    rec.headers = { 'Content-Type': 'application/json; charset=utf-8' };
    rec.body = JSON.stringify({ error: 'server_error' });
  }
  res.writeHead(rec.statusCode, rec.headers);
  res.end(rec.body);
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  // En Vercel, /api/<ruta> llega reescrito como /api/index?__path=<ruta>
  const fwd = url.searchParams.get('__path');
  if (url.pathname === '/api/index' && fwd !== null) { url.pathname = '/api/' + fwd; url.searchParams.delete('__path'); }
  if (url.pathname.startsWith('/api/')) return handleApiRequest(req, res, url);
  if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, url);
  send(res, 405, 'Method not allowed');
}

module.exports = { handle };

if (require.main === module) {
  http.createServer((req, res) => {
    handle(req, res).catch((e) => { console.error(e); if (!res.headersSent) send(res, 500, { error: 'server_error' }); });
  }).listen(PORT, () => console.log(`FisiOart running on http://localhost:${PORT}`));
}
