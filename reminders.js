// Recordatorios de cita por WhatsApp, con la API oficial de Meta (WhatsApp Cloud API). Sin dependencias.
//
// Variables de entorno (en Vercel: Settings → Environment Variables, como «Sensitive»):
//   WHATSAPP_TOKEN             token permanente de un «usuario del sistema» de Meta Business
//   WHATSAPP_PHONE_NUMBER_ID   identificador del número que envía (WhatsApp Manager → API Setup)
//   WHATSAPP_TEMPLATE          nombre de la plantilla aprobada (por defecto: recordatorio_cita)
//   WHATSAPP_TEMPLATE_LANG     idioma de la plantilla (por defecto: es)
//   WHATSAPP_API_VERSION       versión de la API de Meta (por defecto: v25.0)
//   CRON_SECRET                clave que usa el programador (GitHub Actions) para pedir el envío
//
// La plantilla debe tener 6 variables, en este orden:
//   {{1}} nombre  {{2}} servicio  {{3}} fecha  {{4}} hora  {{5}} sede y dirección  {{6}} WhatsApp de la clínica
'use strict';

const env = process.env;
const configured = () => Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
const cronConfigured = () => Boolean(env.CRON_SECRET);

const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
// Minutos «de reloj de la clínica» desde 1970: sirve para comparar fechas y horas locales.
const localMin = (date, time) => Date.parse(`${date}T00:00:00Z`) / 60000 + toMin(time);

function settings(config) {
  const r = config.reminders || {};
  return {
    enabled: r.enabled !== false,
    hoursBefore: Number.isInteger(r.hoursBefore) ? r.hoursBefore : 12,
    quietStart: /^\d\d:\d\d$/.test(r.quietStart || '') ? r.quietStart : '22:00',
    quietEnd: /^\d\d:\d\d$/.test(r.quietEnd || '') ? r.quietEnd : '07:00',
  };
}
const active = (config) => configured() && settings(config).enabled;

function isQuiet(minuteOfDay, s) {
  const a = toMin(s.quietStart), b = toMin(s.quietEnd);
  if (a === b) return false;
  return a > b ? (minuteOfDay >= a || minuteOfDay < b) : (minuteOfDay >= a && minuteOfDay < b);
}
// Cuándo enviar: X horas antes. Si eso cae en horas de descanso, se manda al terminar el descanso o la noche
// anterior antes del descanso, lo que quede más cerca de las X horas.
function sendAt(b, s) {
  const start = localMin(b.date, b.time);
  let due = start - s.hoursBefore * 60;
  const dayStart = Math.floor(due / 1440) * 1440, m = due - dayStart;
  if (isQuiet(m, s)) {
    const qs = toMin(s.quietStart), qe = toMin(s.quietEnd);
    const morning = m < qe ? dayStart + qe : dayStart + 1440 + qe;            // al terminar el descanso
    const evening = (m >= qs ? dayStart + qs : dayStart - 1440 + qs) - 30;   // media hora antes del descanso
    // Se elige la que quede más cerca de las horas pedidas (y la mañana solo si faltan al menos 2 horas).
    const target = s.hoursBefore * 60;
    due = start - morning >= 120 && Math.abs(start - morning - target) < Math.abs(start - evening - target) ? morning : evening;
  }
  return { start, due };
}

// Número internacional sin «+»: los pacientes suelen escribir el número local (p. ej. 70012345).
function intlNumber(phone, countryCode = '591') {
  const raw = String(phone || '').trim();
  const d = raw.replace(/[^\d]/g, '');
  if (!d) return '';
  if (raw.startsWith('+')) return d;
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith(countryCode) && d.length > 8) return d;
  return countryCode + d.replace(/^0+/, '');
}

const fmtDate = (date) => new Intl.DateTimeFormat('es', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(date + 'T00:00:00Z'));
// Meta no acepta saltos de línea, tabulaciones ni muchos espacios seguidos en las variables.
const param = (v) => String(v || '-').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 300) || '-';

function templateParams(b, config) {
  const loc = (config.business.locations || []).find((l) => l.label === b.location) || (config.business.locations || [])[0] || {};
  const place = [b.location || loc.label, loc.address].filter(Boolean).join(', ');
  const first = String(b.name || '').trim().split(/\s+/)[0];
  return [first, b.serviceName, fmtDate(b.date), b.time, place || 'FisiOart', config.business.whatsapp || config.business.phone || ''].map(param);
}

async function sendTemplate(to, params) {
  const version = env.WHATSAPP_API_VERSION || 'v25.0';
  const r = await fetch(`${env.WHATSAPP_API_BASE || 'https://graph.facebook.com'}/${version}/${encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID)}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to, type: 'template',
      template: {
        name: env.WHATSAPP_TEMPLATE || 'recordatorio_cita',
        language: { code: env.WHATSAPP_TEMPLATE_LANG || 'es' },
        components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }],
      },
    }),
    signal: AbortSignal.timeout(10000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error?.error_user_msg || data.error?.message || `HTTP ${r.status}`);
  return data.messages?.[0]?.id || '';
}

// Revisa las reservas y envía los recordatorios que tocan. Cambia las reservas (marca enviados/fallidos);
// quien llama debe guardarlas. Devuelve un resumen.
async function run({ bookings, config, now, max = 30 }) {
  const s = settings(config);
  const out = { sent: 0, failed: 0, pending: 0, errors: [] };
  if (!active(config)) return { ...out, skipped: configured() ? 'disabled' : 'not_configured' };
  const nowMin = localMin(now.date, '00:00') + now.minutes;
  // Diferencia entre el reloj de la clínica y UTC, para comparar con la fecha en que se hizo la reserva.
  const offset = nowMin - Math.floor(Date.now() / 60000);
  if (isQuiet(nowMin % 1440, s)) return { ...out, skipped: 'quiet_hours' };
  const cc = String(config.business.countryCode || '591').replace(/[^\d]/g, '') || '591';
  for (const b of bookings) {
    if (b.status !== 'confirmed' || b.remind === false || b.reminder?.sentAt) continue;
    const { start, due } = sendAt(b, s);
    if (start <= nowMin + 60) continue;                       // menos de 1 hora para la cita: ya no
    const created = Math.floor(Date.parse(b.createdAt || 0) / 60000) + offset;
    if (created >= due) continue;                             // reservó hace poco, ya sabe de su cita
    if (nowMin < due) { out.pending++; continue; }
    if ((b.reminder?.tries || 0) >= 3) continue;
    if (out.sent + out.failed >= max) { out.pending++; continue; }
    const to = intlNumber(b.phone, cc);
    try {
      const id = await sendTemplate(to, templateParams(b, config));
      b.reminder = { sentAt: new Date().toISOString(), messageId: id, to };
      out.sent++;
      console.log(`[recordatorio] ${b.id} enviado a ${to}`);
    } catch (e) {
      b.reminder = { tries: (b.reminder?.tries || 0) + 1, lastError: e.message, lastTry: new Date().toISOString() };
      out.failed++; out.errors.push(`${b.id}: ${e.message}`);
      console.error(`[recordatorio] ${b.id} falló: ${e.message}`);
    }
  }
  return out;
}

async function sendTest(phone, config) {
  const cc = String(config.business.countryCode || '591').replace(/[^\d]/g, '') || '591';
  const to = intlNumber(phone, cc);
  if (!to) throw new Error('Número no válido');
  const loc = (config.business.locations || [])[0] || {};
  const sample = { name: 'Paciente de prueba', serviceName: (config.services[0]?.name?.es) || 'Consulta', date: new Date().toISOString().slice(0, 10), time: '10:00', location: loc.label || '' };
  await sendTemplate(to, templateParams(sample, config));
  return to;
}

module.exports = { configured, cronConfigured, settings, active, run, sendTest, sendAt, intlNumber };
