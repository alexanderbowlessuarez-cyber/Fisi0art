'use strict';
(() => {
  // ---------------- i18n ----------------
  const T = { es: window.FISIOART_TEXTS };
  const lang = 'es'; // Sitio solo en español
  // Textos editados desde el panel (config.content) reemplazan a los predeterminados.
  // Un texto vaciado a propósito en el panel se guarda como "-" y no se muestra.
  const t = (k) => { const v = cfg?.content?.[k]; if (typeof v === 'string' && v.trim() === '-') return ''; return (typeof v === 'string' && v.trim()) ? v : (T[lang][k] ?? T.es[k] ?? k); };
  // Solo se permite resaltar en cursiva: <em>palabra</em> o *palabra*.
  const rich = (s) => esc(s).replace(/&lt;(\/?)em&gt;/g, '<$1em>').replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  const loc = () => (lang === 'es' ? 'es' : 'en');

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function applyLang() {
    document.documentElement.lang = lang;
    // Un texto vaciado en el panel oculta su elemento; solo se vuelve a mostrar lo que se ocultó por estar vacío
    // (otros elementos, como el aviso de demostración, manejan su propia visibilidad).
    const showText = (el, v) => { if (!v) { el.hidden = true; el.dataset.emptyHidden = '1'; } else if (el.dataset.emptyHidden) { el.hidden = false; el.removeAttribute('data-empty-hidden'); } };
    $$('[data-i18n]').forEach((el) => { const v = t(el.dataset.i18n); el.textContent = v; showText(el, v); });
    $$('[data-i18n-html]').forEach((el) => { const v = t(el.dataset.i18nHtml); el.innerHTML = rich(v); showText(el, v); });
    applyImages();
    $$('[data-i18n-alt]').forEach((el) => { el.alt = t(el.dataset.i18nAlt); });
    $$('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
    $('#menuBtn').setAttribute('aria-label', t('aria.menu'));
    if (cfg) { renderServices(); renderServiceOptions(); renderContact(); renderTeam(); applyLayout(cfg.layout); renderSedes(); renderCalendar(); if (state.date) loadSlots(); renderSummary(); }
  }

  // Orden y visibilidad de las secciones (panel → Sitio web → Diseño)
  function applyLayout(layout) {
    if (!window.FA_THEME) return;
    const main = $('#main'); const off = new Set(FA_THEME.hidden(layout));
    FA_THEME.order(layout).forEach((k) => { const sec = $(`[data-section="${k}"]`); if (sec) main.appendChild(sec); });
    $$('[data-section]').forEach((sec) => {
      const k = sec.dataset.section;
      const empty = k === 'equipo' && !((cfg?.team || []).some((m) => m && m.name));
      sec.hidden = off.has(k) || empty;
    });
    // Los enlaces del menú a secciones ocultas también se ocultan
    $$('#nav a[href^="#"]').forEach((a) => { const t = document.querySelector(a.getAttribute('href')); if (t && t.matches('[data-section]')) a.hidden = t.hidden; });
  }
  function applyTheme(c) {
    if (!window.FA_THEME) return;
    const css = FA_THEME.apply(c.theme);
    try { localStorage.setItem('fa_theme_css', css); localStorage.setItem('fa_layout', JSON.stringify(c.layout || {})); localStorage.setItem('fa_theme_mode', FA_THEME.normalize(c.theme).mode); } catch {}
  }
  // Mientras llega la configuración, se usa el último orden conocido (evita saltos al cargar)
  try { const l = JSON.parse(localStorage.getItem('fa_layout') || 'null'); if (l && window.FA_THEME) { const main = $('#main'); FA_THEME.order(l).forEach((k) => { const sec = $(`[data-section="${k}"]`); if (sec) main.appendChild(sec); }); FA_THEME.hidden(l).forEach((k) => { const sec = $(`[data-section="${k}"]`); if (sec) sec.hidden = true; }); } } catch {}

  // Fotos reemplazadas desde el panel
  function applyImages() {
    $$('[data-img]').forEach((im) => {
      if (!im.dataset.orig) im.dataset.orig = im.getAttribute('src');
      const v = cfg?.content?.['img.' + im.dataset.img];
      const src = v || im.dataset.orig;
      if (im.getAttribute('src') === src) return;
      im.src = src;
      if (v) { im.removeAttribute('srcset'); im.parentElement.querySelectorAll('source').forEach((s) => s.remove()); }
    });
    // Las cifras de servicios y sedes se calculan solas, salvo que se hayan escrito a mano en el panel.
    if (cfg) {
      const auto = { 'proof.1n': cfg.services.length, 'proof.2n': (cfg.business.locations || []).length };
      for (const [k, n] of Object.entries(auto)) {
        const el = document.querySelector(`[data-i18n="${k}"]`);
        if (el && !(cfg.content || {})[k] && n) { el.textContent = String(n); el.hidden = false; el.removeAttribute('data-empty-hidden'); }
      }
    }
    // Cifras: si se vacían la cifra y su texto, se quita el bloque; si se vacían las tres, toda la fila.
    $$('.proof > div').forEach((d) => { d.hidden = [...d.children].every((c) => c.hidden); });
    const proof = $('.proof'); if (proof) proof.hidden = [...proof.children].every((c) => c.hidden);
    // FAQ vacías no se muestran
    $$('[data-faq]').forEach((d) => { d.hidden = !t('faq.q' + d.dataset.faq).trim(); });
    renderSocial();
  }

  // ---------------- header / nav ----------------
  const header = $('.site-header');
  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const nav = $('#nav'), menuBtn = $('#menuBtn');
  menuBtn.addEventListener('click', () => {
    const open = nav.classList.toggle('open'); menuBtn.setAttribute('aria-expanded', String(open));
  });
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) { nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.focus(); } });
  $('#year').textContent = new Date().getFullYear();

  // ---------------- data ----------------
  let cfg = null;
  const state = { serviceId: null, date: null, time: null, month: null, step: 1, slotsReq: 0 };
  const svc = (id) => cfg.services.find((s) => s.id === id);
  const L = (obj) => (obj && (obj[lang] || obj.es)) || '';

  const ICONS = {
    valoracion: '<path d="M9 4h6M9 4a2 2 0 0 0-2 2v0H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-1v0a2 2 0 0 0-2-2M9 12l2 2 4-4"/>',
    'terapia-manual': '<path d="M7 11V6a1.5 1.5 0 0 1 3 0v4m0-1V4.5a1.5 1.5 0 0 1 3 0V10m0-4.5a1.5 1.5 0 0 1 3 0V11m0-3a1.5 1.5 0 0 1 3 0v5a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-2.7L4 13.5a1.6 1.6 0 0 1 2.6-1.8L7 12.5"/>',
    'fisioterapia-deportiva': '<circle cx="14" cy="4.5" r="1.8"/><path d="m6 20 3.5-5 3 2.5L14 21M9.5 15l1.5-5.5 4 2.5 3 0M11 9.5 8 8.5 5.5 11"/>',
    'masaje-terapeutico': '<path d="M3 17h18M5 17v3m14-3v3M7 13.5c2.5-1.8 7.5-1.8 10 0"/><circle cx="12" cy="8" r="2.4"/>',
    'estiramiento-grupal': '<circle cx="8" cy="7" r="2.3"/><circle cx="16.5" cy="8" r="2"/><path d="M3.5 19a4.5 4.5 0 0 1 9 0M13 19a4 4 0 0 1 7.5-1.7"/>',
  };
  const icon = (id) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[id] || '<circle cx="12" cy="12" r="8"/>'}</svg>`;

  function renderServices() {
    $('#servicesList').innerHTML = cfg.services.map((s) => `
      <article class="service-card reveal in">
        <div class="icon">${icon(s.id)}</div>
        <h3>${esc(L(s.name))}</h3>
        <p>${esc(L(s.description))}</p>
        <div class="meta"><span class="chip">${s.duration} ${t('svc.min')}</span>${s.group ? `<span class="chip">${t('svc.group')}</span>` : ''}${s.price ? `<span class="chip">${esc(s.price)}</span>` : ''}</div>
        <a class="link-btn" href="#reservar" data-book-service="${esc(s.id)}">${t('svc.book')} <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg><span class="sr-only">: ${esc(L(s.name))}</span></a>
      </article>`).join('');
  }

  function renderServiceOptions() {
    $('#serviceOptions').innerHTML = cfg.services.map((s) => `
      <div class="svc-opt">
        <input type="radio" name="service" id="svc-${esc(s.id)}" value="${esc(s.id)}" ${state.serviceId === s.id ? 'checked' : ''}>
        <label for="svc-${esc(s.id)}"><strong>${esc(L(s.name))}</strong><small>${s.duration} ${t('svc.min')}${s.group ? ' · ' + t('svc.group') : ''}${s.price ? ' · ' + esc(s.price) : ''}</small></label>
      </div>`).join('');
  }

  // Nuestro equipo (se edita en el panel, pestaña «Sitio web»). Sin terapeutas, la sección no se muestra.
  function renderTeam() {
    const team = (cfg.team || []).filter((m) => m && m.name);
    const initials = (n) => n.split(/\s+/).filter((w) => w && !w.endsWith('.')).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    const many = locs().length > 1;
    $('#teamList').innerHTML = team.map((m) => `
      <li class="team-card">
        ${m.photo ? `<img src="${esc(m.photo)}" alt="${esc(m.name)}" loading="lazy" width="600" height="750">` : `<span class="team-ph" aria-hidden="true">${esc(initials(m.name))}</span>`}
        <div class="team-info">
          <h3>${esc(m.name)}</h3>
          ${m.role ? `<p>${esc(m.role)}</p>` : ''}
          ${many && m.location ? `<small>${esc(m.location)}</small>` : ''}
        </div>
      </li>`).join('');
  }

  const locs = () => cfg.business.locations || [];
  function renderSedes() {
    const b = cfg.business;
    const wa = b.whatsappUrl || (b.whatsapp ? `https://wa.me/${b.whatsapp.replace(/[^\d]/g, '')}` : '');
    ['#waFab', '#waBar'].forEach((s) => { const el = $(s); if (wa) el.href = wa; else el.hidden = true; });
    $('#sedesList').innerHTML = locs().map((l, i) => `
      <article class="sede-card">
        <span class="sede-num" aria-hidden="true">${i + 1}</span>
        <h3>${esc(l.label)}</h3>
        <p>${esc(l.address)}</p>
        <div class="sede-acts">
          ${l.mapsUrl ? `<a class="btn btn-ghost btn-sm" href="${esc(l.mapsUrl)}" target="_blank" rel="noopener">Cómo llegar<span class="sr-only"> a ${esc(l.label)}</span></a>` : ''}
          <a class="btn btn-primary btn-sm" href="#reservar" data-book-location="${esc(l.label)}">Reservar aquí</a>
        </div>
      </article>`).join('');
    const opts = $('#sedeOptions'); const current = state.location;
    opts.innerHTML = locs().map((l, i) => `
      <label class="sede-opt" for="loc-${i}"><input type="radio" name="location" id="loc-${i}" value="${esc(l.label)}" ${current === l.label ? 'checked' : ''}>
        <span><strong>${esc(l.label)}</strong><small>${esc(l.address)}</small></span></label>`).join('');
    $('#sedePick').hidden = locs().length < 2;
    if (locs().length === 1) state.location = locs()[0].label;
  }
  const needsSede = () => locs().length > 1 && !state.location;
  // Cada sede tiene sus propios fisioterapeutas: cambiar de sede cambia los horarios disponibles.
  function setLocation(label) {
    if (state.location !== label) { state.date = null; state.time = null; renderCalendar(); renderSlotsPlaceholder(); }
    state.location = label; $('#e-location').textContent = '';
    document.querySelectorAll('#sedeOptions input').forEach((r) => { r.checked = r.value === label; });
  }
  $('#sedeOptions').addEventListener('change', (e) => {
    if (state.reschedule) endReschedule();
    setLocation(e.target.value);
    if (state.serviceId) goStep(2); else $('#serviceOptions input')?.focus();
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-book-location]'); if (!a) return;
    e.preventDefault(); if (state.reschedule) endReschedule(); setLocation(a.dataset.bookLocation); goStep(1, false);
    $('#booker').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    ($('#serviceOptions input:checked') || $('#serviceOptions input'))?.focus({ preventScroll: true });
  });

  function renderContact() {
    const b = cfg.business; const rows = [];
    const digits = (p) => p.replace(/[^\d]/g, '');
    if (b.whatsapp) rows.push(['WhatsApp', b.whatsapp, b.whatsappUrl || `https://wa.me/${digits(b.whatsapp)}`]);
    if (b.phone) rows.push([t('c.phone'), b.phone, `tel:+${digits(b.phone)}`]);
    if (b.email) rows.push([t('c.email'), b.email, `mailto:${b.email}`]);
    (b.locations || []).forEach((l) => rows.push([l.label, l.address, l.mapsUrl || '', 'Ver en Google Maps']));
    if (!b.locations && b.address) rows.push([t('c.address'), b.address, b.mapsUrl || '']);
    if (b.instagram) rows.push(['Instagram', '@' + b.instagram.replace(/^@/, ''), `https://instagram.com/${b.instagram.replace(/^@/, '')}`]);
    if (b.facebook) rows.push(['Facebook', b.facebook.replace(/^https?:\/\/(www\.)?facebook\.com\//, ''), b.facebook.startsWith('http') ? b.facebook : `https://facebook.com/${b.facebook}`]);
    if (b.tiktok) rows.push(['TikTok', '@' + b.tiktok.replace(/^@/, ''), `https://www.tiktok.com/@${b.tiktok.replace(/^@/, '')}`]);
    $('#contactList').innerHTML = rows.map(([k, v, href, hint]) => {
      const ext = /^https?:/.test(href) ? ' target="_blank" rel="noopener"' : '';
      const inner = `<span class="lbl">${esc(k)}</span><span class="val">${esc(v)}${hint ? `<small class="hint">${esc(hint)}</small>` : ''}</span>`;
      return `<li>${href ? `<a href="${esc(href)}"${ext}>${inner}</a>` : `<div class="row">${inner}</div>`}</li>`;
    }).join('');
  }

  // Botones de Instagram, Facebook y TikTok en la sección "Síguenos" (enlaces de Contacto del panel)
  function renderSocial() {
    const el = $('#socialLinks'); if (!el || !cfg) return;
    const b = cfg.business; const h = (v) => String(v || '').trim().replace(/^@/, '');
    const url = (v, base) => /^https?:\/\//i.test(h(v)) ? h(v) : base + h(v);
    const ICON = {
      ig: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/>',
      fb: '<path d="M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V10H6.5v3.5H9V21h3.5v-7.5H15l.5-3.5h-3V7a1 1 0 0 1 1-1H15Z"/>',
      tt: '<path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5M14 3c.4 2.6 2.2 4.4 5 4.6"/>',
    };
    const links = [
      b.instagram && ['ig', 'Instagram', url(b.instagram, 'https://instagram.com/')],
      b.facebook && ['fb', 'Facebook', url(b.facebook, 'https://facebook.com/')],
      b.tiktok && ['tt', 'TikTok', url(b.tiktok, 'https://www.tiktok.com/@')],
    ].filter(Boolean);
    el.innerHTML = links.map(([k, name, href]) => `<a class="btn btn-ghost" href="${esc(href)}" target="_blank" rel="noopener"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>${name}</a>`).join('');
    el.hidden = !links.length;
  }

  // ---------------- booking flow ----------------
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const parse = (s) => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
  const fmtDate = (s, opts) => new Intl.DateTimeFormat(loc(), { timeZone: 'UTC', ...opts }).format(parse(s));

  function goStep(n, focus = true) {
    state.step = n;
    $$('#booker [data-step]').forEach((el) => { el.hidden = Number(el.dataset.step) !== n; });
    $$('#booker [data-step-dot]').forEach((el) => {
      const i = Number(el.dataset.stepDot);
      el.classList.toggle('is-active', i === n); el.classList.toggle('is-done', i < n || n === 4);
      if (i === n) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
    });
    if (n === 3) { renderSummary(); prefillFromAccount(); }
    if (focus) {
      const target = n === 4 ? $('#doneStep') : n === 3 ? $('#f-name') : n === 2 ? $('#calendar .day:not([disabled])') : needsSede() ? $('#sedeOptions input') : $('#serviceOptions input:checked, #serviceOptions input');
      target?.focus({ preventScroll: true });
      $('#booker').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function selectService(id, jump) {
    if (!svc(id)) return;
    if (jump && state.reschedule) endReschedule();
    if (state.serviceId !== id) { state.date = null; state.time = null; }
    state.serviceId = id;
    const r = $(`#svc-${CSS.escape(id)}`); if (r) r.checked = true;
    state.month = state.month || cfg.today.slice(0, 7);
    // Si en el mes que se muestra ya no quedan días disponibles (por ejemplo, el último día del mes), se pasa al siguiente.
    if (!state.date && state.month === cfg.today.slice(0, 7)) {
      const [yy, mm] = state.month.split('-').map(Number);
      const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
      let any = false;
      for (let d = Number(cfg.today.slice(8, 10)); d <= last && !any; d++) any = isBookableDay(`${state.month}-${String(d).padStart(2, '0')}`);
      if (!any) state.month = new Date(Date.UTC(yy, mm, 1)).toISOString().slice(0, 7);
    }
    renderCalendar(); renderSlotsPlaceholder();
    if (!jump) return;
    if (needsSede()) { goStep(1); $('#e-location').textContent = 'Primero elige la sede donde quieres atenderte.'; return; }
    goStep(2);
  }
  $('#serviceOptions').addEventListener('change', (e) => { if (e.target.name === 'service') selectService(e.target.value, true); });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-book-service]');
    if (!a || !cfg) return;
    e.preventDefault();
    // Si el servicio del botón ya no existe (se borró o se renombró en el panel), se usa el primer servicio de reunión / evento.
    const id = svc(a.dataset.bookService) ? a.dataset.bookService : (cfg.services.find((s) => s.group) || cfg.services[0] || {}).id;
    if (id) selectService(id, true);
  });

  function isBookableDay(s) {
    const s0 = svc(state.serviceId); if (!s0) return false;
    if (s < cfg.today || s > addDays(cfg.today, cfg.maxDaysAhead)) return false;
    if ((cfg.closedDates || []).includes(s)) return false;
    return s0.days.includes(parse(s).getUTCDay());
  }

  function renderCalendar() {
    const el = $('#calendar'); if (!state.serviceId) { el.innerHTML = ''; return; }
    const [y, m] = state.month.split('-').map(Number);
    const first = `${y}-${pad(m)}-01`;
    const startDow = (parse(first).getUTCDay() + 6) % 7; // Monday first
    const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const minMonth = cfg.today.slice(0, 7), maxMonth = addDays(cfg.today, cfg.maxDaysAhead).slice(0, 7);
    const dows = [...Array(7)].map((_, i) => fmtDate(addDays('2024-01-01', i), { weekday: 'narrow' })); // 2024-01-01 is Monday
    const longDows = [...Array(7)].map((_, i) => fmtDate(addDays('2024-01-01', i), { weekday: 'long' }));
    let cells = '';
    for (let i = 0; i < startDow; i++) cells += '<span></span>';
    for (let d = 1; d <= daysIn; d++) {
      const s = `${y}-${pad(m)}-${pad(d)}`; const ok = isBookableDay(s);
      cells += `<button type="button" class="day${s === cfg.today ? ' today' : ''}" data-date="${s}" ${ok ? '' : 'disabled'} aria-pressed="${state.date === s}" aria-label="${esc(fmtDate(s, { weekday: 'long', day: 'numeric', month: 'long' }))}">${d}</button>`;
    }
    el.innerHTML = `
      <div class="cal-head">
        <button type="button" class="icon-btn" data-cal="-1" aria-label="${t('aria.prev')}" ${state.month <= minMonth ? 'disabled' : ''}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button>
        <h3 aria-live="polite">${esc(fmtDate(first, { month: 'long', year: 'numeric' }))}</h3>
        <button type="button" class="icon-btn" data-cal="1" aria-label="${t('aria.next')}" ${state.month >= maxMonth ? 'disabled' : ''}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
      </div>
      <div class="cal-grid">${dows.map((d, i) => `<span class="dow"><abbr title="${esc(longDows[i])}" style="text-decoration:none">${esc(d)}</abbr></span>`).join('')}${cells}</div>`;
  }
  $('#calendar').addEventListener('click', (e) => {
    const nav = e.target.closest('[data-cal]');
    if (nav) {
      const [y, m] = state.month.split('-').map(Number);
      const d = new Date(Date.UTC(y, m - 1 + Number(nav.dataset.cal), 1));
      state.month = ymd(d).slice(0, 7); renderCalendar();
      $(`#calendar [data-cal="${nav.dataset.cal}"]:not([disabled])`)?.focus();
      return;
    }
    const day = e.target.closest('.day:not([disabled])');
    if (day) {
      state.date = day.dataset.date; state.time = null; $('#toDetails').disabled = true;
      $$('#calendar .day').forEach((b) => b.setAttribute('aria-pressed', String(b === day)));
      loadSlots();
    }
  });

  function renderSlotsPlaceholder() {
    $('#timesTitle').textContent = t('times.pick');
    $('#slots').innerHTML = ''; $('#toDetails').disabled = true;
  }

  async function loadSlots() {
    const req = ++state.slotsReq;
    const s0 = svc(state.serviceId);
    $('#timesTitle').textContent = fmtDate(state.date, { weekday: 'long', day: 'numeric', month: 'long' });
    $('#slots').innerHTML = '<div class="skeleton"></div>'.repeat(6);
    try {
      const { slots } = await api.availability(state.serviceId, state.date, state.location, state.reschedule?.id);
      if (req !== state.slotsReq) return;
      if (!slots.length || slots.every((x) => x.remaining < 1)) {
        $('#slots').innerHTML = `<p class="empty">${t('times.none')}</p>`; return;
      }
      $('#slots').innerHTML = slots.map((x) => `
        <button type="button" class="slot" data-time="${x.time}" ${x.remaining < 1 ? 'disabled' : ''} aria-pressed="${state.time === x.time}">
          ${x.time}${s0.group && x.remaining > 0 ? `<small>${t('svc.spots')(x.remaining)}</small>` : ''}
        </button>`).join('');
      $('#toDetails').disabled = !state.time;
    } catch {
      if (req !== state.slotsReq) return;
      $('#slots').innerHTML = `<div class="empty">${t('times.error')} <button type="button" class="link-btn" id="retrySlots">${t('times.retry')}</button></div>`;
      $('#retrySlots').addEventListener('click', loadSlots);
    }
  }
  $('#slots').addEventListener('click', (e) => {
    const b = e.target.closest('.slot:not([disabled])'); if (!b) return;
    state.time = b.dataset.time;
    $$('#slots .slot').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('#toDetails').disabled = false;
  });
  $('#toDetails').addEventListener('click', () => { if (state.time) goStep(3); });
  $$('#booker [data-back]').forEach((b) => b.addEventListener('click', () => goStep(state.step - 1)));

  function renderSummary() {
    const s0 = state.serviceId && svc(state.serviceId);
    if (!s0 || !state.date || !state.time) { $('#summary').innerHTML = ''; return; }
    $('#summary').innerHTML = `
      <span><strong>${esc(L(s0.name))}</strong></span>
      <span>${esc(fmtDate(state.date, { weekday: 'long', day: 'numeric', month: 'long' }))}</span>
      <span>${state.time} · ${s0.duration} ${t('svc.min')}</span>${state.location ? `<span>${esc(state.location)}</span>` : ''}`;
  }

  // ----- form -----
  const form = $('#bookingForm');
  const fields = { name: $('#f-name'), phone: $('#f-phone'), email: $('#f-email'), password: $('#f-password') };
  const wantsAccount = () => !me && $('#f-create').checked;
  function validate(name) {
    const v = fields[name].value.trim(); let msg = '';
    if (name === 'password' && wantsAccount() && fields.password.value.length < 6) msg = 'La contraseña debe tener al menos 6 caracteres.';
    if (name === 'name' && v.length < 2) msg = t('err.name');
    if (name === 'phone' && !/^[+\d][\d\s().-]{6,}$/.test(v)) msg = t('err.phone');
    if (name === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) msg = t('err.email');
    setError(name, msg); return !msg;
  }
  function setError(name, msg) {
    fields[name].setAttribute('aria-invalid', msg ? 'true' : 'false');
    $(`#e-${name}`).textContent = msg;
  }
  // Validate on blur; once a field is flagged, re-check as the user types so the error clears
  // while typing (not on blur, which would shift the layout under a click on "Confirm").
  Object.keys(fields).forEach((k) => {
    fields[k].addEventListener('blur', () => { if (fields[k].value && fields[k].getAttribute('aria-invalid') !== 'true') validate(k); });
    fields[k].addEventListener('input', () => { if (fields[k].getAttribute('aria-invalid') === 'true') validate(k); });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const bad = Object.keys(fields).filter((k) => !validate(k));
    if (locs().length > 1 && !state.location) { $('#e-location').textContent = 'Elige una sede.'; bad.push('location'); }
    const sum = $('#errorSummary');
    if (bad.length) {
      sum.innerHTML = `<strong>${t('err.title')}</strong><ul>${bad.map((k) => `<li><a href="#${k === 'location' ? 'loc-0' : 'f-' + k}">${esc($(`#e-${k}`).textContent)}</a></li>`).join('')}</ul>`;
      sum.hidden = false; sum.focus(); return;
    }
    sum.hidden = true;
    const btn = $('#submitBtn'); btn.classList.add('is-loading'); btn.disabled = true;
    try {
      if (wantsAccount()) {
        const ra = await api.account('register', { name: fields.name.value, phone: fields.phone.value, email: fields.email.value, password: fields.password.value });
        if (ra.status === 409) { setError('phone', 'Ya existe una cuenta con este teléfono o correo. Inicia sesión desde «Mi cuenta» o desmarca la opción de crear cuenta.'); fields.phone.focus(); return; }
        if (ra.status === 429) { toast(t('err.rate')); return; }
        if (!ra.ok) throw new Error();
        await refreshMe();
        toast('Cuenta creada. La próxima vez tus datos se completarán solos.');
      }
      const r = await api.book(({
          serviceId: state.serviceId, date: state.date, time: state.time,
          name: fields.name.value, phone: fields.phone.value, email: fields.email.value,
          notes: $('#f-notes').value, website: form.website.value, location: state.location || '',
          remind: $('#remindBox').hidden ? undefined : $('#f-remind').checked,
      }));
      const data = await r.json().catch(() => ({}));
      if (r.status === 409) { toast(t('err.taken')); state.time = null; goStep(2); loadSlots(); return; }
      if (r.status === 429) { toast(t('err.rate')); return; }
      if (r.status === 422 && data.fields) { Object.keys(data.fields).forEach((k) => fields[k] && validate(k)); return; }
      if (!r.ok) throw new Error();
      showDone(data.booking);
    } catch { toast(t('err.generic')); }
    finally { btn.classList.remove('is-loading'); btn.disabled = false; }
  });
  $('#errorSummary').addEventListener('click', (e) => {
    const a = e.target.closest('a'); if (!a) return; e.preventDefault(); $(a.getAttribute('href')).focus();
  });

  function showDone(b, opts = {}) {
    const s0 = svc(b.serviceId);
    $('#doneTitle').textContent = opts.rescheduled ? '¡Cita reprogramada!' : '¡Reserva confirmada!';
    $('#doneDetails').innerHTML = `
      <p class="muted" style="margin:0">${t('done.code')}</p>
      <div class="done-code">${esc(b.id)}</div>
      <div class="done-lines">
        <strong>${esc(L(s0.name))}</strong>
        <span>${esc(fmtDate(b.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))} · ${b.time}</span>
        ${b.location ? `<span>${esc(b.location)}</span>` : ''}
      </div>`;
    // .ics file (floating local time)
    const [h, mi] = b.time.split(':').map(Number);
    const endMin = h * 60 + mi + b.duration;
    const dt = (d, mins) => `${d.replace(/-/g, '')}T${pad(Math.floor(mins / 60))}${pad(mins % 60)}00`;
    const place = (locs().find((l) => l.label === b.location) || locs()[0])?.address || cfg.business.address || '';
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FisiOart//Booking//ES', 'BEGIN:VEVENT',
      `UID:${b.id}@fisioart`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART:${dt(b.date, h * 60 + mi)}`, `DTEND:${dt(b.date, endMin)}`,
      `SUMMARY:FisiOart – ${L(s0.name)}`, `DESCRIPTION:${t('done.code')}: ${b.id}`, place ? `LOCATION:${place.replace(/[,;]/g, '\\$&')}` : '',
      'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
    const link = $('#icsLink');
    if (link.href.startsWith('blob:')) URL.revokeObjectURL(link.href);
    link.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    $('#doneAcct').hidden = !me;
    $('#again').textContent = opts.rescheduled ? 'Hacer una reserva nueva' : 'Hacer otra reserva';
    if (me) refreshMe();
    goStep(4);
  }
  $('#again').addEventListener('click', () => {
    form.reset(); Object.keys(fields).forEach((k) => setError(k, '')); $('#pwField').hidden = true; renderAccountUI();
    state.time = null; state.date = null; renderCalendar(); renderSlotsPlaceholder(); goStep(1);
  });

  // Mostrar/ocultar contraseña
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.pw-toggle'); if (!b) return;
    const input = document.getElementById(b.dataset.pw); const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.textContent = show ? 'Ocultar' : 'Mostrar';
    b.setAttribute('aria-pressed', String(show)); b.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
  });

  // Los botones flotantes (WhatsApp / Reservar cita) se esconden mientras se reserva: en celulares pequeños tapaban los horarios.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => document.body.classList.toggle('booking-in-view', e.isIntersecting)).observe($('#reservar'));
  }

  // ---------------- toast & reveal ----------------
  let toastTimer;
  function toast(msg) {
    const el = $('#toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 5000);
  }
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { rootMargin: '0px 0px -10% 0px' });
    $$('.section-head, .approach-grid > *, .groups-grid > *, .booker, .contact-grid > *').forEach((el) => { el.classList.add('reveal'); io.observe(el); });
  }

  // ---------------- API (server, or in-browser demo when no server is present) ----------------
  // With server.js running, everything goes to /api. When the page is opened as a plain file or a
  // static preview, it falls back to a demo that reads config.json and keeps bookings in this browser.
  const api = {
    demo: false, raw: null,
    async config() {
      try {
        const r = await fetch('/api/config');
        if (r.ok && (r.headers.get('content-type') || '').includes('json')) return await r.json();
      } catch {}
      this.demo = true;
      let saved = null; try { saved = JSON.parse(localStorage.getItem('fa_demo_config') || 'null'); } catch {}
      this.raw = saved || window.FISIOART_CONFIG || await (await fetch('config.json')).json();
      const c = this.raw;
      return {
        business: c.business, maxDaysAhead: c.maxDaysAhead, closedDates: c.closedDates, timezone: c.timezone, today: this.now().date,
        content: c.content || {}, team: c.team || [], theme: c.theme || {}, layout: c.layout || {},
        services: c.services.filter((s) => s.active !== false).map(({ id, name, description, duration, price, schedule, pool }) => ({
          id, name, description, duration, price, group: pool === 'group',
          days: Object.keys(schedule).filter((d) => schedule[d].length).map(Number),
        })),
      };
    },
    now() {
      const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: this.raw.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((p) => [p.type, p.value]));
      return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
    },
    stored() { try { return JSON.parse(localStorage.getItem('fa_demo_bookings') || '[]'); } catch { return []; } },
    slots(service, date, location, exclude) {
      const locList = this.raw.business.locations || [];
      const place = locList.find((l) => l.label === location) || (locList.length <= 1 ? (locList[0] || {}) : null);
      if (!place) return [];
      const c = this.raw, toMin = (x) => { const [h, m] = x.split(':').map(Number); return h * 60 + m; };
      if ((c.closedDates || []).includes(date)) return [];
      const now = this.now(), day = (s) => Math.round(Date.parse(s + 'T00:00:00Z') / 86400000), diff = day(date) - day(now.date);
      if (diff < 0 || diff > c.maxDaysAhead) return [];
      const ranges = service.schedule[String(new Date(date + 'T00:00:00Z').getUTCDay())] || [];
      const step = service.step || c.slotMinutes, cap = place.capacity?.[service.pool] ?? c.pools[service.pool]?.capacity ?? 1;
      const earliest = now.minutes + c.minNoticeHours * 60 - diff * 1440;
      const poolOf = (id) => c.services.find((s) => s.id === id)?.pool;
      const same = this.stored().filter((b) => b.id !== exclude && b.date === date && b.status !== 'cancelled' && poolOf(b.serviceId) === service.pool
        && (locList.length <= 1 || b.location === place.label));
      const out = [];
      for (const [from, to] of ranges) for (let t0 = toMin(from); t0 + service.duration <= toMin(to); t0 += step) {
        if (t0 < earliest) continue;
        const used = same.filter((b) => toMin(b.time) < t0 + service.duration && toMin(b.time) + b.duration > t0).length;
        out.push({ time: `${pad(Math.floor(t0 / 60))}:${pad(t0 % 60)}`, remaining: Math.max(0, cap - used) });
      }
      return out;
    },
    async availability(serviceId, date, location, exclude) {
      if (!this.demo) {
        const r = await fetch(`/api/availability?service=${encodeURIComponent(serviceId)}&date=${date}&location=${encodeURIComponent(location || '')}${exclude ? '&exclude=' + encodeURIComponent(exclude) : ''}`);
        if (!r.ok) throw new Error(); return r.json();
      }
      return { date, slots: this.slots(this.raw.services.find((s) => s.id === serviceId), date, location, exclude) };
    },
    async book(body) {
      if (!this.demo) return fetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const reply = (status, data) => ({ status, ok: status < 300, json: async () => data });
      const s0 = this.raw.services.find((s) => s.id === body.serviceId);
      const slot = s0 && this.slots(s0, body.date, body.location).find((x) => x.time === body.time);
      if (!slot || slot.remaining < 1) return reply(409, { error: 'slot_taken' });
      const used = new Set(this.stored().map((x) => x.id));
      let id; do { id = 'FA-' + (1000 + Math.floor(Math.random() * 9000)); } while (used.has(id));
      const b = { id, userId: this.session() || undefined, serviceId: s0.id, serviceName: s0.name.es, date: body.date, time: body.time, duration: s0.duration, name: body.name.trim(), phone: body.phone.trim(), email: body.email.trim(), notes: body.notes.trim(), location: body.location || '', status: 'confirmed', createdAt: new Date().toISOString() };
      try { localStorage.setItem('fa_demo_bookings', JSON.stringify([...this.stored(), b])); } catch {}
      return reply(201, { ok: true, booking: b });
    },

    // ----- patient accounts -----
    async account(action, body) {
      if (!this.demo) {
        const method = action === 'me' ? 'GET' : action === 'update' ? 'PATCH' : 'POST';
        const url = action === 'update' ? '/api/account/me'
          : (action === 'cancel' || action === 'reschedule') ? `/api/account/bookings/${encodeURIComponent(body.id)}/${action}`
          : `/api/account/${action}`;
        return fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
      }
      // Demo: accounts live in this browser only (password is hashed, but this is not real security).
      const reply = (status, data) => ({ status, ok: status < 300, json: async () => data });
      const users = this.users(); const digits = (p) => String(p || '').replace(/[^\d]/g, '').replace(/^591(?=\d{8}$)/, '');
      const find = (login) => String(login).includes('@') ? users.find((u) => u.email && u.email === String(login).trim().toLowerCase()) : users.find((u) => digits(u.phone) === digits(login));
      const pub = (u) => ({ name: u.name, phone: u.phone, email: u.email });
      const hash = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261).toString(16);
      if (action === 'register') {
        if (find(body.phone) || (body.email && find(body.email))) return reply(409, { error: 'account_exists' });
        const u = { id: 'u' + Date.now(), name: body.name.trim(), phone: body.phone.trim(), email: (body.email || '').trim().toLowerCase(), hash: hash(body.password) };
        this.saveUsers([...users, u]); this.setSession(u.id); return reply(201, { ok: true, user: pub(u) });
      }
      if (action === 'login') {
        const u = find(body.login); if (!u || u.hash !== hash(body.password)) return reply(401, { error: 'bad_login' });
        this.setSession(u.id); return reply(200, { ok: true, user: pub(u) });
      }
      if (action === 'logout') { this.setSession(''); return reply(200, { ok: true }); }
      const u = users.find((x) => x.id === this.session()); if (!u) return reply(401, { error: 'not_logged_in' });
      if (action === 'me') {
        const today = this.now().date;
        return reply(200, { user: pub(u), bookings: this.stored().filter((b) => b.userId === u.id && b.date >= today && (b.status || 'confirmed') === 'confirmed').sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)) });
      }
      if (action === 'update') {
        if (users.some((x) => x.id !== u.id && (digits(x.phone) === digits(body.phone) || (body.email && x.email === body.email.trim().toLowerCase())))) return reply(409, { error: 'account_exists' });
        Object.assign(u, { name: body.name.trim(), phone: body.phone.trim(), email: (body.email || '').trim().toLowerCase() }); this.saveUsers(users); return reply(200, { ok: true, user: pub(u) });
      }
      if (action === 'reschedule') {
        const list = this.stored(); const b = list.find((x) => x.id === body.id && x.userId === u.id); if (!b) return reply(404, {});
        const s0 = this.raw.services.find((s) => s.id === b.serviceId);
        const slot = this.slots(s0, body.date, b.location, b.id).find((x) => x.time === body.time);
        if (!slot || slot.remaining < 1) return reply(409, { error: 'slot_taken' });
        b.rescheduledFrom = { date: b.date, time: b.time }; b.date = body.date; b.time = body.time;
        try { localStorage.setItem('fa_demo_bookings', JSON.stringify(list)); } catch {}
        return reply(200, { ok: true, booking: b });
      }
      if (action === 'cancel') {
        const list = this.stored(); const b = list.find((x) => x.id === body.id && x.userId === u.id); if (!b) return reply(404, {});
        b.status = 'cancelled'; b.cancelledBy = 'patient'; try { localStorage.setItem('fa_demo_bookings', JSON.stringify(list)); } catch {} return reply(200, { ok: true });
      }
      return reply(404, {});
    },
    users() { try { return JSON.parse(localStorage.getItem('fa_demo_users') || '[]'); } catch { return []; } },
    saveUsers(v) { try { localStorage.setItem('fa_demo_users', JSON.stringify(v)); } catch {} },
    session() { try { return localStorage.getItem('fa_demo_session') || ''; } catch { return ''; } },
    setSession(id) { try { localStorage.setItem('fa_demo_session', id); } catch {} },
  };

  // ---------------- Mi cuenta ----------------
  let me = null; // { user, bookings } when logged in
  const dlg = $('#acctDialog');
  async function refreshMe() {
    try { const r = await api.account('me'); me = r.ok ? await r.json() : null; } catch { me = null; }
    renderAccountUI();
  }
  function renderAccountUI() {
    const btn = $('#acctBtn');
    $('#acctBtnLabel').textContent = me ? me.user.name.split(' ')[0] : 'Mi cuenta';
    btn.classList.toggle('is-in', !!me);
    btn.setAttribute('aria-label', me ? `Mi cuenta (${me.user.name})` : 'Mi cuenta');
    $('#acctAuth').hidden = !!me; $('#acctProfile').hidden = !me;
    $('#createAcctBox').hidden = !!me;
    $('#acctNote').innerHTML = me
      ? `Reservando como <strong>${esc(me.user.name)}</strong>. Completamos tus datos desde tu cuenta. <button type="button" class="link-btn" data-open-acct>¿No eres tú?</button>`
      : '¿Ya tienes cuenta? <button type="button" class="link-btn" data-open-acct="login">Inicia sesión</button> y completamos tus datos.';
    if (!me) return;
    $('#pName').textContent = me.user.name;
    $('#p-name').value = me.user.name; $('#p-phone').value = me.user.phone; $('#p-email').value = me.user.email || '';
    $('#myBookings').innerHTML = me.bookings.length ? me.bookings.map((b) => {
      const s0 = cfg && svc(b.serviceId);
      return `<div class="my-bk" data-id="${esc(b.id)}">
        <strong>${esc(s0 ? L(s0.name) : b.serviceId)}</strong>
        <small>${esc(fmtDate(b.date, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(b.time)}${b.location ? ' · ' + esc(b.location) : ''} · <span class="code">${esc(b.id)}</span></small>
        <div class="acts"><button type="button" class="btn btn-ghost btn-sm" data-move>Cambiar</button><button type="button" class="btn btn-ghost btn-sm" data-cancel>Cancelar</button></div>
      </div>`;
    }).join('') : '<p class="my-empty">No tienes citas próximas.</p>';
  }
  function prefillFromAccount() {
    if (!me) return;
    if (!fields.name.value) fields.name.value = me.user.name;
    if (!fields.phone.value) fields.phone.value = me.user.phone;
    if (!fields.email.value) fields.email.value = me.user.email || '';
  }
  function openAccount(tab) {
    if (!me && tab) selectTab(tab);
    renderAccountUI();
    if (!dlg.open) dlg.showModal();
    (me ? $('#acctProfile .btn') : $(`#${$('#tab-login').getAttribute('aria-selected') === 'true' ? 'l-login' : 'r-name'}`)).focus();
  }
  function selectTab(which) {
    const login = which === 'login';
    $('#tab-login').setAttribute('aria-selected', String(login)); $('#tab-register').setAttribute('aria-selected', String(!login));
    $('#tab-login').tabIndex = login ? 0 : -1; $('#tab-register').tabIndex = login ? -1 : 0;
    $('#loginPanel').hidden = !login; $('#registerPanel').hidden = login;
  }
  $('#acctBtn').addEventListener('click', () => openAccount());
  document.addEventListener('click', (e) => { const o = e.target.closest('[data-open-acct]'); if (o) openAccount(o.dataset.openAcct || null); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
  $('#tab-login').addEventListener('click', () => { selectTab('login'); $('#l-login').focus(); });
  $('#tab-register').addEventListener('click', () => { selectTab('register'); $('#r-name').focus(); });
  $('.tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const toLogin = $('#tab-register') === document.activeElement; selectTab(toLogin ? 'login' : 'register'); $(toLogin ? '#tab-login' : '#tab-register').focus();
  });
  $('#f-create').addEventListener('change', (e) => { $('#pwField').hidden = !e.target.checked; if (e.target.checked) fields.password.focus(); else setError('password', ''); });

  async function submitAcct(formEl, action, body, onOk) {
    const err = formEl.querySelector('.form-error'); err.textContent = '';
    const btn = formEl.querySelector('[type="submit"]'); btn.classList.add('is-loading'); btn.disabled = true;
    try {
      const r = await api.account(action, body);
      if (r.status === 401) err.textContent = 'Teléfono, correo o contraseña incorrectos.';
      else if (r.status === 409) err.textContent = 'Ya existe una cuenta con este teléfono o correo. Inicia sesión.';
      else if (r.status === 422) err.textContent = 'Revisa los datos: nombre, teléfono válido y contraseña de al menos 6 caracteres.';
      else if (r.status === 429) err.textContent = t('err.rate');
      else if (!r.ok) throw new Error();
      else { await refreshMe(); onOk(); return; }
      formEl.querySelector('input').focus();
    } catch { err.textContent = 'No pudimos conectar. Inténtalo de nuevo.'; }
    finally { btn.classList.remove('is-loading'); btn.disabled = false; }
  }
  $('#loginForm').addEventListener('submit', (e) => {
    e.preventDefault(); const f = e.target;
    if (!f.login.value.trim() || !f.password.value) { f.querySelector('.form-error').textContent = 'Escribe tu teléfono o correo y tu contraseña.'; return; }
    submitAcct(f, 'login', { login: f.login.value, password: f.password.value }, () => { f.reset(); prefillIfBooking(); toast(`Hola, ${me.user.name.split(' ')[0]}`); $('#acctProfile .btn').focus(); });
  });
  $('#registerForm').addEventListener('submit', (e) => {
    e.preventDefault(); const f = e.target; const err = f.querySelector('.form-error');
    if (f.name.value.trim().length < 2) { err.textContent = t('err.name'); f.name.focus(); return; }
    if (!/^[+\d][\d\s().-]{6,}$/.test(f.phone.value.trim())) { err.textContent = t('err.phone'); f.phone.focus(); return; }
    if (f.email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim())) { err.textContent = t('err.email'); f.email.focus(); return; }
    if (f.password.value.length < 6) { err.textContent = 'La contraseña debe tener al menos 6 caracteres.'; f.password.focus(); return; }
    submitAcct(f, 'register', { name: f.name.value, phone: f.phone.value, email: f.email.value, password: f.password.value }, () => { f.reset(); prefillIfBooking(); toast('Cuenta creada'); $('#acctProfile .btn').focus(); });
  });
  $('#profileForm').addEventListener('submit', (e) => {
    e.preventDefault(); const f = e.target;
    submitAcct(f, 'update', { name: f.name.value, phone: f.phone.value, email: f.email.value }, () => toast('Datos guardados'));
  });
  $('#logoutBtn').addEventListener('click', async () => {
    try { await api.account('logout'); } catch {}
    me = null; selectTab('login'); renderAccountUI(); dlg.close(); toast('Sesión cerrada');
  });
  function prefillIfBooking() { if (state.step === 3) { ['name', 'phone', 'email'].forEach((k) => { fields[k].value = ''; setError(k, ''); }); prefillFromAccount(); } }
  $('#myBookings').addEventListener('click', async (e) => {
    const row = e.target.closest('.my-bk'); if (!row) return;
    if (e.target.closest('[data-cancel]')) {
      row.querySelector('.acts').innerHTML = '<button type="button" class="btn btn-primary btn-sm" data-yes>Sí, cancelar</button><button type="button" class="btn btn-ghost btn-sm" data-no>No</button>';
      row.querySelector('[data-yes]').focus(); return;
    }
    if (e.target.closest('[data-no]')) { renderAccountUI(); return; }
    if (e.target.closest('[data-move]')) { startReschedule(me.bookings.find((b) => b.id === row.dataset.id)); return; }
    if (e.target.closest('[data-yes]')) {
      const r = await api.account('cancel', { id: row.dataset.id }).catch(() => null);
      if (!r || !r.ok) { toast('No se pudo cancelar. Escríbenos por WhatsApp.'); return; }
      toast(`Cita ${row.dataset.id} cancelada`); await refreshMe(); if (state.date) loadSlots();
    }
  });

  // ---------------- Reprogramar una cita ----------------
  function setRescheduleUI() {
    const r = state.reschedule;
    $('#reschedBanner').hidden = !r;
    $('#step2Back').hidden = !!r;
    $('#toDetailsLabel').textContent = r ? 'Confirmar cambio' : 'Continuar';
    if (r) $('#reschedText').innerHTML = `Estás cambiando la cita <strong>${esc(r.id)}</strong> del ${esc(fmtDate(r.date, { weekday: 'long', day: 'numeric', month: 'long' }))} a las ${esc(r.time)}. Elige la nueva fecha y hora.`;
  }
  function startReschedule(b) {
    if (!b) return;
    dlg.close();
    state.reschedule = { id: b.id, date: b.date, time: b.time };
    if (b.location) setLocation(b.location);
    state.date = null; state.time = null; state.month = b.date.slice(0, 7);
    selectService(b.serviceId, false);
    setRescheduleUI();
    goStep(2);
  }
  function endReschedule() { state.reschedule = null; setRescheduleUI(); }
  $('#reschedCancel').addEventListener('click', () => { endReschedule(); state.date = null; state.time = null; renderCalendar(); renderSlotsPlaceholder(); goStep(1); openAccount(); });
  $('#toDetails').addEventListener('click', async (e) => {
    if (!state.reschedule || !state.time) return;
    e.stopImmediatePropagation();
    const btn = $('#toDetails'); btn.classList.add('is-loading'); btn.disabled = true;
    try {
      const r = await api.account('reschedule', { id: state.reschedule.id, date: state.date, time: state.time });
      const data = await r.json().catch(() => ({}));
      if (r.status === 409) { toast(t('err.taken')); state.time = null; loadSlots(); return; }
      if (r.status === 401) { toast('Tu sesión terminó. Inicia sesión de nuevo.'); endReschedule(); openAccount('login'); return; }
      if (!r.ok) throw new Error();
      endReschedule();
      showDone(data.booking, { rescheduled: true });
    } catch { toast('No pudimos cambiar la cita. Inténtalo de nuevo o escríbenos por WhatsApp.'); }
    finally { btn.classList.remove('is-loading'); btn.disabled = !state.time; }
  }, true);

  // ---------------- init ----------------
  applyLang();
  api.config().then((c) => {
    cfg = c; state.month = c.today.slice(0, 7);
    applyTheme(c);
    // Recordatorio por WhatsApp: solo se ofrece si la clínica lo tiene activado
    if (c.reminders?.on) { $('#remindBox').hidden = false; $('#remindHours').textContent = c.reminders.hours; }
    if (api.demo) { $('#demoBanner').hidden = false; $('#icsLink').hidden = true; }
    applyLang();
    refreshMe();
  }).catch(() => toast(t('err.generic')));
})();
