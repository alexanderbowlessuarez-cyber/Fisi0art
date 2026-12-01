// Agenda en Google Sheets: cada reserva web se escribe en una pestaña por sede, con el mismo formato
// que la planilla de la clínica (un bloque por día, una fila por hora, 5 columnas de pacientes).
// Sin dependencias: autenticación con una "cuenta de servicio" de Google (JWT firmado con node:crypto).
//
// Variables de entorno:
//   GOOGLE_SHEET_ID          el ID de la planilla (lo que va entre /d/ y /edit en el enlace)
//   GOOGLE_SERVICE_ACCOUNT   ruta al archivo .json de la cuenta de servicio (o su contenido JSON)
'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');

const TOKEN_URL = () => process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const API = () => process.env.GOOGLE_SHEETS_API || 'https://sheets.googleapis.com';
const DAYS_PER_BUILD = 400; // días que se preparan de una vez; se agregan más solos cuando hacen falta
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// store: almacenamiento compartido (storage.js). recordCell(id, cell) guarda en la reserva dónde quedó en la planilla.
function create({ store, getConfig, recordCell, log = console }) {
  let meta = {}; // pestañas creadas, por sede; se vuelve a leer del almacenamiento al empezar cada operación
  const saveMeta = () => store.set('sheets', meta);

  // ---------- credenciales ----------
  function account() {
    const raw = process.env.GOOGLE_SERVICE_ACCOUNT || '';
    if (!raw) return null;
    try { return JSON.parse(raw.trim().startsWith('{') ? raw : fs.readFileSync(raw, 'utf8')); } catch { return null; }
  }
  const configured = () => Boolean(process.env.GOOGLE_SHEET_ID && account()?.client_email && account()?.private_key);
  const sheetUrl = () => (process.env.GOOGLE_SHEET_ID ? `https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SHEET_ID}/edit` : '');

  let token = null;
  async function accessToken() {
    if (token && token.exp > Date.now() + 60000) return token.value;
    const acc = account();
    const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: acc.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: TOKEN_URL(), iat: now, exp: now + 3600 })}`;
    const sig = crypto.sign('RSA-SHA256', Buffer.from(unsigned), acc.private_key).toString('base64url');
    const r = await fetch(TOKEN_URL(), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${unsigned}.${sig}`, signal: AbortSignal.timeout(20000) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.access_token) throw new Error(`Google no aceptó la cuenta de servicio (${data.error_description || data.error || r.status})`);
    token = { value: data.access_token, exp: Date.now() + (data.expires_in || 3600) * 1000 };
    return token.value;
  }
  async function api(method, path, body) {
    const r = await fetch(`${API()}/v4/spreadsheets/${encodeURIComponent(process.env.GOOGLE_SHEET_ID)}${path}`, {
      method, headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000),
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 403) throw new Error('La planilla no está compartida con la cuenta de servicio (compártela como Editor)');
    if (r.status === 404) throw new Error('No se encontró la planilla: revisa GOOGLE_SHEET_ID');
    if (!r.ok) throw new Error(`Google Sheets respondió ${r.status}: ${data.error?.message || ''}`);
    return data;
  }
  const batch = async (requests) => { for (let i = 0; i < requests.length; i += 400) await api('POST', ':batchUpdate', { requests: requests.slice(i, i + 400) }); };

  // ---------- formato ----------
  const col = (n) => { let s = ''; n += 1; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const q = (tab) => `'${tab.replace(/'/g, "''")}'`;
  const pad = (n) => String(n).padStart(2, '0');
  const dayNum = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / 86400000);
  const fromNum = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
  const hourLabel = (h) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? 'a. m.' : 'p. m.'}`;
  const dateLabel = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${WEEKDAYS[new Date(d + 'T00:00:00Z').getUTCDay()]}\n${dd}/${m}/${y}`; };
  const GREY = { red: 0.4, green: 0.4, blue: 0.4 };

  function layoutFor(location) {
    const cfg = getConfig();
    const sh = cfg.sheet || {};
    // Horas: de la primera hora de atención a la última, según los horarios de los servicios.
    let first = 24, last = 0;
    for (const s of cfg.services) for (const ranges of Object.values(s.schedule || {})) for (const [a, b] of ranges) {
      first = Math.min(first, Number(a.slice(0, 2)));
      last = Math.max(last, Number(b.slice(0, 2)) - (b.endsWith(':00') ? 1 : 0));
    }
    if (first > last) { first = 9; last = 19; }
    return { startHour: sh.startHour ?? first, endHour: sh.endHour ?? last, columns: sh.columns ?? 5, label: location };
  }
  // Horas en las que ese día de la semana no se atiende en ninguna consulta individual → gris.
  function openHours(weekday) {
    const open = new Set();
    for (const s of getConfig().services) {
      if (s.active === false) continue;
      for (const [a, b] of s.schedule?.[String(weekday)] || []) for (let h = Number(a.slice(0, 2)); h < Number(b.slice(0, 2)) + (b.endsWith(':00') ? 0 : 1); h++) open.add(h);
    }
    return open;
  }

  function blockRequests(m, fromDay, toDay) {
    const H = m.endHour - m.startHour + 1;
    const lastCol = 2 + m.columns;
    const reqs = [];
    const values = [];
    for (let i = fromDay; i < toDay; i++) {
      const date = fromNum(m.anchor + i);
      const r0 = 1 + i * H; // fila 0 = encabezado
      const open = openHours(new Date(date + 'T00:00:00Z').getUTCDay());
      const closed = getConfig().closedDates?.includes(date);
      for (let k = 0; k < H; k++) {
        values.push({ values: [{ userEnteredValue: { stringValue: k === 0 ? dateLabel(date) : '' } }, { userEnteredValue: { stringValue: hourLabel(m.startHour + k) } }] });
        if (closed || !open.has(m.startHour + k)) {
          reqs.push({ repeatCell: { range: { sheetId: m.sheetId, startRowIndex: r0 + k, endRowIndex: r0 + k + 1, startColumnIndex: 2, endColumnIndex: lastCol }, cell: { userEnteredFormat: { backgroundColor: GREY } }, fields: 'userEnteredFormat.backgroundColor' } });
        }
      }
      reqs.push({ mergeCells: { range: { sheetId: m.sheetId, startRowIndex: r0, endRowIndex: r0 + H, startColumnIndex: 0, endColumnIndex: 1 }, mergeType: 'MERGE_ALL' } });
      reqs.push({ updateBorders: { range: { sheetId: m.sheetId, startRowIndex: r0 + H - 1, endRowIndex: r0 + H, startColumnIndex: 0, endColumnIndex: lastCol }, bottom: { style: 'SOLID_MEDIUM' } } });
    }
    const firstRow = 1 + fromDay * H, lastRow = 1 + toDay * H;
    return [
      { updateCells: { start: { sheetId: m.sheetId, rowIndex: firstRow, columnIndex: 0 }, rows: values, fields: 'userEnteredValue' } },
      { repeatCell: { range: { sheetId: m.sheetId, startRowIndex: firstRow, endRowIndex: lastRow, startColumnIndex: 0, endColumnIndex: 1 }, cell: { userEnteredFormat: { textRotation: { vertical: true }, verticalAlignment: 'MIDDLE', horizontalAlignment: 'CENTER', textFormat: { fontSize: 10 } } }, fields: 'userEnteredFormat(textRotation,verticalAlignment,horizontalAlignment,textFormat)' } },
      { repeatCell: { range: { sheetId: m.sheetId, startRowIndex: firstRow, endRowIndex: lastRow, startColumnIndex: 1, endColumnIndex: 2 }, cell: { userEnteredFormat: { textFormat: { fontSize: 8, foregroundColor: { red: 0.35, green: 0.35, blue: 0.35 } } } }, fields: 'userEnteredFormat.textFormat' } },
      { repeatCell: { range: { sheetId: m.sheetId, startRowIndex: firstRow, endRowIndex: lastRow, startColumnIndex: 2, endColumnIndex: lastCol }, cell: { userEnteredFormat: { textFormat: { fontSize: 9, bold: true }, wrapStrategy: 'CLIP' } }, fields: 'userEnteredFormat(textFormat,wrapStrategy)' } },
      { updateBorders: { range: { sheetId: m.sheetId, startRowIndex: firstRow, endRowIndex: lastRow, startColumnIndex: 0, endColumnIndex: lastCol }, top: { style: 'SOLID' }, left: { style: 'SOLID' }, right: { style: 'SOLID' }, innerHorizontal: { style: 'SOLID' }, innerVertical: { style: 'SOLID' } } },
      ...reqs,
    ];
  }

  // Busca o crea la pestaña de la sede. El encabezado (A1) guarda desde qué fecha empieza, por si se pierde data/sheets.json.
  async function tabFor(location) {
    const key = location || '_';
    if (meta[key]?.sheetId != null) return meta[key];
    const title = `WEB · ${(location || 'Agenda').toUpperCase()}`;
    const info = await api('GET', '?fields=sheets.properties');
    const found = (info.sheets || []).find((s) => s.properties.title === title);
    if (found) {
      const head = await api('GET', `/values/${encodeURIComponent(q(title) + '!A1:A1')}`);
      const m = /desde (\d{4}-\d{2}-\d{2}) · (\d+)-(\d+) h · (\d+) col · (\d+) días/.exec(head.values?.[0]?.[0] || '');
      if (m) {
        meta[key] = { title, sheetId: found.properties.sheetId, anchor: dayNum(m[1]), startHour: Number(m[2]), endHour: Number(m[3]), columns: Number(m[4]), days: Number(m[5]) };
        await saveMeta(); return meta[key];
      }
      throw new Error(`La pestaña «${title}» existe pero no fue creada por el sitio. Cámbiale el nombre o bórrala y vuelve a sincronizar.`);
    }
    const L = layoutFor(location);
    const today = new Date().toISOString().slice(0, 10);
    const anchor = dayNum(today) - ((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7); // lunes de esta semana
    const H = L.endHour - L.startHour + 1;
    const added = await api('POST', ':batchUpdate', { requests: [{ addSheet: { properties: { title, gridProperties: { rowCount: 1 + DAYS_PER_BUILD * H, columnCount: 2 + L.columns + 2, frozenRowCount: 1 } } } }] });
    const sheetId = added.replies[0].addSheet.properties.sheetId;
    const m = { title, sheetId, anchor, startHour: L.startHour, endHour: L.endHour, columns: L.columns, days: DAYS_PER_BUILD };
    const header = [`Reservas web · ${location || ''} · desde ${fromNum(anchor)} · ${m.startHour}-${m.endHour} h · ${m.columns} col · ${m.days} días`, 'Hora', ...Array.from({ length: m.columns }, (_, i) => `Paciente ${i + 1}`)];
    await batch([
      { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, rows: [{ values: header.map((v) => ({ userEnteredValue: { stringValue: v }, userEnteredFormat: { textFormat: { bold: true, fontSize: 9 }, backgroundColor: { red: 0.95, green: 0.92, blue: 0.88 } } })) }], fields: 'userEnteredValue,userEnteredFormat' } },
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 70 }, fields: 'pixelSize' } },
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 1, endIndex: 2 }, properties: { pixelSize: 80 }, fields: 'pixelSize' } },
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 2, endIndex: 2 + m.columns }, properties: { pixelSize: 170 }, fields: 'pixelSize' } },
      ...blockRequests(m, 0, DAYS_PER_BUILD),
    ]);
    meta[key] = m; await saveMeta();
    log.log(`[planilla] pestaña creada: ${title}`);
    return m;
  }
  async function ensureDays(m, dayIdx) {
    if (dayIdx < m.days) return;
    const H = m.endHour - m.startHour + 1;
    const more = Math.max(120, dayIdx - m.days + 60);
    await api('POST', ':batchUpdate', { requests: [{ appendDimension: { sheetId: m.sheetId, dimension: 'ROWS', length: more * H } }] });
    await batch(blockRequests(m, m.days, m.days + more));
    m.days += more;
    await api('POST', ':batchUpdate', { requests: [{ updateCells: { start: { sheetId: m.sheetId, rowIndex: 0, columnIndex: 0 }, rows: [{ values: [{ userEnteredValue: { stringValue: `Reservas web · ${m.title.replace('WEB · ', '')} · desde ${fromNum(m.anchor)} · ${m.startHour}-${m.endHour} h · ${m.columns} col · ${m.days} días` } }] }], fields: 'userEnteredValue' } }] });
    await saveMeta();
  }

  // ---------- reservas ----------
  // Como en la planilla de la clínica: "Daniel Gonzales 2:30" (hora en formato de 12 horas).
  // Se omite solo si la cita es en punto y cae en la fila de su propia hora; si los horarios cambiaron y
  // la cita quedó en otra fila (por ejemplo a las 7 p. m. en una planilla que termina a las 6), se muestra siempre.
  const cellText = (b, rowHour) => {
    const [h, mi] = b.time.split(':').map(Number);
    if (mi === 0 && h === rowHour) return b.name;
    return `${b.name} ${h % 12 || 12}:${String(mi).padStart(2, '0')}`;
  };
  const cellNote = (b) => [`Reserva web ${b.id}`, b.serviceName, `${b.time} (${b.duration} min)`, `Tel: ${b.phone}`, b.email ? `Correo: ${b.email}` : '', b.notes ? `Nota: ${b.notes}` : '', b.userId ? 'Reservó con cuenta' : ''].filter(Boolean).join('\n');

  async function write(b) {
    const m = await tabFor(b.location);
    const dayIdx = dayNum(b.date) - m.anchor;
    if (dayIdx < 0) return null;
    await ensureDays(m, dayIdx);
    const H = m.endHour - m.startHour + 1;
    const hour = Math.min(m.endHour, Math.max(m.startHour, Number(b.time.slice(0, 2))));
    const row = 1 + dayIdx * H + (hour - m.startHour); // índice 0
    const maxCols = m.columns + 2; // si las 5 columnas están llenas, usa las 2 de reserva
    const got = await api('GET', `/values/${encodeURIComponent(`${q(m.title)}!${col(2)}${row + 1}:${col(1 + maxCols)}${row + 1}`)}`);
    const cells = got.values?.[0] || [];
    let c = 0; while (c < maxCols && String(cells[c] || '').trim()) c++;
    if (c >= maxCols) throw new Error(`No hay columnas libres el ${b.date} a las ${hour}:00 en ${m.title}`);
    await api('POST', ':batchUpdate', { requests: [{ updateCells: { start: { sheetId: m.sheetId, rowIndex: row, columnIndex: 2 + c }, rows: [{ values: [{ userEnteredValue: { stringValue: cellText(b, hour) }, note: cellNote(b) }] }], fields: 'userEnteredValue,note' } }] });
    return { tab: m.title, location: b.location || '', row, col: 2 + c };
  }
  async function clear(b) {
    const cell = b.sheetCell;
    if (!cell) return;
    const m = meta[cell.location || '_'];
    if (!m) return;
    const a1 = `${q(m.title)}!${col(cell.col)}${cell.row + 1}`;
    const got = await api('GET', `/values/${encodeURIComponent(a1)}`);
    const text = String(got.values?.[0]?.[0] || '');
    // Si el personal ya cambió esa celda a mano, no la tocamos.
    if (text && !text.startsWith(b.name)) { log.log(`[planilla] ${b.id}: la celda ${a1} fue editada a mano; no se borra`); return; }
    await api('POST', ':batchUpdate', { requests: [{ updateCells: { start: { sheetId: m.sheetId, rowIndex: cell.row, columnIndex: cell.col }, rows: [{ values: [{ userEnteredValue: { stringValue: '' }, note: '' }] }], fields: 'userEnteredValue,note' } }] });
  }

  // Todas las operaciones van en fila (con un candado compartido entre copias del servidor),
  // para que dos reservas a la misma hora no elijan la misma columna.
  function enqueue(label, fn) {
    if (!configured()) return Promise.resolve();
    return store.withLock('sheets', async () => {
      meta = (await store.get('sheets')) || {};
      await fn();
    }).then(
      () => store.set('sheetsStatus', { lastOk: new Date().toISOString(), lastError: '' }).catch(() => {}),
      (e) => {
        log.error(`[planilla] ${label}:`, e.message);
        return store.set('sheetsStatus', { lastError: `${new Date().toLocaleString('es-BO', { timeZone: 'America/La_Paz' })}: ${e.message}` }).catch(() => {});
      },
    );
  }
  // Copia de la reserva en el momento del cambio (la operación corre después de responder al paciente).
  const snap = (b) => JSON.parse(JSON.stringify(b));

  return {
    configured, sheetUrl,
    async status() {
      const [m, st] = await Promise.all([store.get('sheets'), store.get('sheetsStatus')]);
      return { configured: configured(), url: sheetUrl(), lastError: st?.lastError || '', lastOk: st?.lastOk || '', tabs: Object.values(m || {}).map((x) => x.title) };
    },
    booked(b) { const x = snap(b); return enqueue(`reserva ${x.id}`, async () => { if (x.sheetCell) return; await recordCell(x.id, await write(x)); }); },
    cancelled(b) { const x = snap(b); return enqueue(`cancelación ${x.id}`, async () => { await clear(x); await recordCell(x.id, null); }); },
    // oldCell: dónde estaba antes del cambio de fecha u hora
    moved(b, oldCell) { const x = snap(b); return enqueue(`cambio ${x.id}`, async () => { await clear({ ...x, sheetCell: oldCell }); await recordCell(x.id, await write(x)); }); },
    syncAll(bookings, today) {
      const list = snap(bookings.filter((b) => b.status === 'confirmed' && b.date >= today && !b.sheetCell));
      return enqueue('sincronizar todo', async () => {
        for (const b of list) await recordCell(b.id, await write(b));
        log.log(`[planilla] sincronizadas ${list.length} reservas`);
      });
    },
    renameLocation(from, to) {
      return enqueue(`renombrar sede ${from}`, async () => { if (meta[from] && !meta[to]) { meta[to] = meta[from]; delete meta[from]; await saveMeta(); } });
    },
  };
}

module.exports = { create };
