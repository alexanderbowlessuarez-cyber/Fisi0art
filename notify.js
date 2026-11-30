// Avisos por correo (SMTP) y WhatsApp (CallMeBot). Sin dependencias.
//
// Variables de entorno:
//   SMTP_HOST, SMTP_PORT (465 por defecto), SMTP_USER, SMTP_PASS   servidor de correo (p. ej. Gmail con "contraseña de aplicación")
//   MAIL_FROM                                                       remitente (por defecto SMTP_USER)
//   NOTIFY_EMAIL                                                    correo(s) del personal, separados por comas
//   CALLMEBOT_PHONE, CALLMEBOT_APIKEY                               WhatsApp del personal y su clave de CallMeBot
'use strict';

const net = require('node:net');
const tls = require('node:tls');
const crypto = require('node:crypto');

const env = process.env;
const smtpConfigured = () => Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
const staffEmails = () => String(env.NOTIFY_EMAIL || '').split(',').map((s) => s.trim()).filter(Boolean);
const whatsappConfigured = () => Boolean(env.CALLMEBOT_PHONE && env.CALLMEBOT_APIKEY);

// ---------- SMTP ----------
// Lee respuestas SMTP completas (las líneas "250-..." continúan, "250 ..." termina).
function replyReader(socket) {
  let buf = '';
  let lines = [];
  const ready = [];
  const waiting = [];
  let failure = null;
  const deliver = (item) => {
    const w = waiting.shift();
    if (w) item instanceof Error ? w.reject(item) : w.resolve(item);
    else ready.push(item);
  };
  socket.on('data', (d) => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 2);
      lines.push(line);
      if (/^\d{3}(?: |$)/.test(line)) { deliver({ code: Number(line.slice(0, 3)), text: lines.join('\n') }); lines = []; }
    }
  });
  const fail = (e) => { failure = e; while (waiting.length) waiting.shift().reject(e); };
  socket.on('error', fail);
  socket.on('close', () => fail(new Error('La conexión SMTP se cerró')));
  return {
    next() {
      if (ready.length) return Promise.resolve(ready.shift());
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    },
    detach() { socket.removeAllListeners('data'); socket.removeAllListeners('error'); socket.removeAllListeners('close'); },
  };
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const encodeHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

async function sendMail({ to, subject, text }) {
  if (!smtpConfigured()) throw new Error('El correo no está configurado (faltan SMTP_HOST, SMTP_USER o SMTP_PASS)');
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!recipients.length) throw new Error('No hay destinatario');
  const host = env.SMTP_HOST;
  const port = Number(env.SMTP_PORT) || 465;
  const from = env.MAIL_FROM || env.SMTP_USER;
  const implicitTls = port === 465 || env.SMTP_SECURE === 'true';
  const local = host === 'localhost' || host === '127.0.0.1';

  let socket = implicitTls ? tls.connect({ host, port, servername: host }) : net.connect(port, host);
  socket.setTimeout(20000, () => socket.destroy(new Error('Tiempo de espera agotado con el servidor SMTP')));
  let reader = replyReader(socket);
  const expect = async (codes) => {
    const r = await reader.next();
    if (!codes.includes(r.code)) throw new Error(`SMTP respondió ${r.text}`);
    return r;
  };
  const cmd = (line, codes) => { socket.write(line + '\r\n'); return expect(codes); };

  try {
    await expect([220]);
    let ehlo = await cmd('EHLO fisioart.local', [250]);
    if (!implicitTls) {
      if (/STARTTLS/i.test(ehlo.text)) {
        await cmd('STARTTLS', [220]);
        reader.detach();
        socket = tls.connect({ socket, servername: host });
        socket.setTimeout(20000, () => socket.destroy(new Error('Tiempo de espera agotado con el servidor SMTP')));
        reader = replyReader(socket);
        await new Promise((resolve, reject) => { socket.once('secureConnect', resolve); socket.once('error', reject); });
        ehlo = await cmd('EHLO fisioart.local', [250]);
      } else if (!local) {
        throw new Error('El servidor SMTP no ofrece conexión cifrada; usa el puerto 465 o 587');
      }
    }
    await cmd(`AUTH PLAIN ${b64(`\0${env.SMTP_USER}\0${env.SMTP_PASS}`)}`, [235]);
    await cmd(`MAIL FROM:<${from}>`, [250]);
    for (const r of recipients) await cmd(`RCPT TO:<${r}>`, [250, 251]);
    await cmd('DATA', [354]);
    const body = b64(text).replace(/.{1,76}/g, '$&\r\n');
    const domain = from.split('@')[1] || 'fisioart.local';
    const message = [
      `From: ${encodeHeader('FisiOart')} <${from}>`,
      `To: ${recipients.join(', ')}`,
      `Subject: ${encodeHeader(subject)}`,
      `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
      `Message-ID: <${crypto.randomUUID()}@${domain}>`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      body,
    ].join('\r\n');
    await cmd(message + '\r\n.', [250]);
    socket.write('QUIT\r\n');
  } finally {
    reader.detach();
    socket.end();
  }
}

// ---------- WhatsApp (CallMeBot) ----------
async function sendWhatsApp(text) {
  if (!whatsappConfigured()) throw new Error('WhatsApp no está configurado (faltan CALLMEBOT_PHONE o CALLMEBOT_APIKEY)');
  const base = env.CALLMEBOT_URL || 'https://api.callmebot.com/whatsapp.php';
  const url = `${base}?phone=${encodeURIComponent(env.CALLMEBOT_PHONE)}&apikey=${encodeURIComponent(env.CALLMEBOT_APIKEY)}&text=${encodeURIComponent(text)}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`CallMeBot respondió ${r.status}`);
}

// Avisa al personal por todos los canales configurados. Nunca lanza error: lo registra y lo devuelve.
async function notifyStaff(subject, text) {
  const results = {};
  const jobs = [];
  if (smtpConfigured() && staffEmails().length) {
    jobs.push(sendMail({ to: staffEmails(), subject, text })
      .then(() => { results.email = 'enviado'; })
      .catch((e) => { results.email = 'error: ' + e.message; console.error('[aviso] correo:', e.message); }));
  } else results.email = 'no configurado';
  if (whatsappConfigured()) {
    jobs.push(sendWhatsApp(`*${subject}*\n${text}`)
      .then(() => { results.whatsapp = 'enviado'; })
      .catch((e) => { results.whatsapp = 'error: ' + e.message; console.error('[aviso] WhatsApp:', e.message); }));
  } else results.whatsapp = 'no configurado';
  await Promise.all(jobs);
  return results;
}

module.exports = { sendMail, notifyStaff, smtpConfigured, whatsappConfigured, staffEmails };
