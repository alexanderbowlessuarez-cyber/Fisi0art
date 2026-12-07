// Editor del sitio dentro del panel: textos, fotos, servicios y horarios, sedes, contacto y reglas de reserva.
'use strict';
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const A = () => window.FA_ADMIN; // { api, demo, toast, esc }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DEFAULTS = window.FISIOART_TEXTS || {};
  const DAYS = [['1', 'Lunes'], ['2', 'Martes'], ['3', 'Miércoles'], ['4', 'Jueves'], ['5', 'Viernes'], ['6', 'Sábado'], ['0', 'Domingo']];
  const PHOTOS = [
    ['hero', 'Foto principal', 'Arriba de todo, junto al título.', 'assets/manual.jpg'],
    ['approach', 'Nuestro enfoque', 'Sección «Ciencia en las manos».', 'assets/massage.jpg'],
    ['groups', 'Grupos y empresas', 'Foto grande de la sección de grupos.', 'assets/group.jpg'],
    ['events', 'Eventos', 'Foto pequeña de la sección de grupos.', 'assets/sports.jpg'],
  ];
  // [título del grupo, [[clave, etiqueta, multilínea]]]
  const TEXTS = [
    ['Inicio', [['hero.eyebrow', 'Frase pequeña sobre el título'], ['hero.title', 'Título principal'], ['hero.lead', 'Texto bajo el título', true], ['cta.book', 'Botón principal'], ['cta.services', 'Botón secundario']]],
    ['Cifras bajo el título', [['proof.1n', 'Cifra 1'], ['proof.1t', 'Texto de la cifra 1'], ['proof.2n', 'Cifra 2'], ['proof.2t', 'Texto de la cifra 2'], ['proof.3n', 'Cifra 3'], ['proof.3t', 'Texto de la cifra 3']]],
    ['Servicios', [['services.eyebrow', 'Etiqueta'], ['services.title', 'Título']]],
    ['Nuestro enfoque', [['approach.eyebrow', 'Etiqueta'], ['approach.title', 'Título'], ['approach.s1t', 'Paso 1: título'], ['approach.s1', 'Paso 1: texto', true], ['approach.s2t', 'Paso 2: título'], ['approach.s2', 'Paso 2: texto', true], ['approach.s3t', 'Paso 3: título'], ['approach.s3', 'Paso 3: texto', true]]],
    ['Nuestro equipo', [['team.eyebrow', 'Etiqueta'], ['team.title', 'Título'], ['team.sub', 'Texto']]],
    ['Grupos y empresas', [['groups.eyebrow', 'Etiqueta'], ['groups.title', 'Título'], ['groups.body', 'Texto', true], ['groups.cta1', 'Botón principal'], ['groups.cta2', 'Botón secundario']]],
    ['Sedes', [['sedes.eyebrow', 'Etiqueta'], ['sedes.title', 'Título'], ['sedes.sub', 'Texto']]],
    ['Reserva en línea', [['booking.eyebrow', 'Etiqueta'], ['booking.title', 'Título'], ['booking.sub', 'Texto']]],
    ['Instagram', [['insta.eyebrow', 'Etiqueta'], ['insta.title', 'Título'], ['insta.body', 'Texto', true]]],
    ['Preguntas frecuentes', [['faq.eyebrow', 'Etiqueta'], ['faq.title', 'Título'], ['faq.q1', 'Pregunta 1'], ['faq.a1', 'Respuesta 1', true], ['faq.q2', 'Pregunta 2'], ['faq.a2', 'Respuesta 2', true], ['faq.q3', 'Pregunta 3'], ['faq.a3', 'Respuesta 3', true], ['faq.q4', 'Pregunta 4'], ['faq.a4', 'Respuesta 4', true]]],
    ['Contacto', [['contact.eyebrow', 'Etiqueta'], ['contact.title', 'Título'], ['contact.sub', 'Texto']]],
  ];
  // El título usa *palabra* para el resaltado en color.
  const toEditable = (s) => String(s ?? '').replace(/<em>(.*?)<\/em>/g, '*$1*');
  const defaultText = (k) => toEditable(typeof DEFAULTS[k] === 'string' ? DEFAULTS[k] : '');

  let cfg = null;        // configuración cargada
  let baseline = '';     // JSON guardado, para saber si hay cambios
  let loaded = false;
  const root = () => $('#siteView');

  // ---------- pestañas ----------
  function showTab(which) {
    const site = which === 'site';
    $('#tabAgenda').setAttribute('aria-selected', String(!site)); $('#tabSite').setAttribute('aria-selected', String(site));
    $('#tabAgenda').tabIndex = site ? -1 : 0; $('#tabSite').tabIndex = site ? 0 : -1;
    $('#agendaView').hidden = site; $('#siteView').hidden = !site;
    if (site && !loaded) load();
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('#tabAgenda')) showTab('agenda');
    if (e.target.closest('#tabSite')) showTab('site');
  });
  document.addEventListener('keydown', (e) => {
    if (!e.target.closest('.admin-tabs') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    const toSite = $('#tabAgenda') === document.activeElement;
    showTab(toSite ? 'site' : 'agenda'); (toSite ? $('#tabSite') : $('#tabAgenda')).focus();
  });

  // ---------- carga ----------
  async function load() {
    root().innerHTML = '<p class="muted" style="padding:2rem 0">Cargando el contenido del sitio…</p>';
    try {
      if (A().demo) {
        let saved = null; try { saved = JSON.parse(localStorage.getItem('fa_demo_config') || 'null'); } catch {}
        cfg = JSON.parse(JSON.stringify(saved || window.FISIOART_CONFIG));
      } else {
        const r = await A().api('/api/admin/site');
        if (!r.ok) throw new Error();
        cfg = (await r.json()).config;
      }
      cfg.content = cfg.content || {};
      loaded = true;
      render();
    } catch {
      root().innerHTML = '<p class="error-summary">No pudimos cargar el contenido. <button type="button" class="link-btn" id="siteRetry">Reintentar</button></p>';
      $('#siteRetry').onclick = load;
    }
  }

  // ---------- render ----------
  const field = (id, label, value, opts = {}) => `
    <div class="field${opts.wide ? ' field-wide' : ''}">
      <label for="${id}">${esc(label)}${opts.hint ? ` <span class="opt">${esc(opts.hint)}</span>` : ''}</label>
      ${opts.multi
        ? `<textarea id="${id}" rows="${opts.rows || 3}" ${opts.attrs || ''}>${esc(value)}</textarea>`
        : `<input id="${id}" type="${opts.type || 'text'}" value="${esc(value)}" ${opts.attrs || ''}>`}
      ${opts.help ? `<p class="helper">${opts.help}</p>` : ''}
      <p class="field-error" data-err-for="${id}"></p>
    </div>`;

  function render() {
    const b = cfg.business || {};
    const r = root();
    r.innerHTML = `
      ${A().demo ? '<p class="demo-banner" style="border-radius:12px;margin:1rem 0">Modo demostración: los cambios se guardan solo en este navegador y los verás al abrir el sitio aquí mismo.</p>' : ''}
      <div class="error-summary" id="siteErrors" tabindex="-1" hidden></div>
      <div class="ed-layout">
        <nav class="ed-nav" aria-label="Partes del sitio">
          <a href="#ed-design">Diseño</a><a href="#ed-texts">Textos</a><a href="#ed-photos">Fotos</a><a href="#ed-team">Equipo</a><a href="#ed-services">Servicios y horarios</a>
          <a href="#ed-sedes">Sedes</a><a href="#ed-contact">Contacto</a><a href="#ed-rules">Reglas de reserva</a>
        </nav>
        <div class="ed-main">
          <section class="ed-sec" id="ed-design" aria-labelledby="ed-design-h">
            <h2 id="ed-design-h">Diseño</h2>
            <h3 class="ed-sub">Colores</h3>
            <p class="muted">Elige una paleta como punto de partida y luego cambia cualquier color abajo. El panel cambia al instante para que veas cómo queda; el sitio cambia al guardar.</p>
            ${designColors()}
            <h3 class="ed-sub">Orden de las secciones</h3>
            <p class="muted">La portada va siempre primero. Mueve las secciones con «Subir» y «Bajar», y desmarca «Mostrar» para ocultar una sin borrar su contenido.</p>
            <ol class="ed-order" id="edOrder">${FA_THEME.order(cfg.layout).map((k) => orderRow(k, !FA_THEME.hidden(cfg.layout).includes(k))).join('')}</ol>
          </section>

          <section class="ed-sec" id="ed-texts" aria-labelledby="ed-texts-h">
            <h2 id="ed-texts-h">Textos</h2>
            <p class="muted">Cambia lo que dice cada sección. Si dejas un campo vacío, ese texto no se muestra en el sitio; para recuperarlo usa «Volver al texto original». Las cifras de servicios y de sedes se cuentan solas si no las cambias. En el título principal escribe la palabra entre asteriscos (<code>*moverte*</code>) para resaltarla en color. </p>
            ${TEXTS.map(([group, keys], gi) => `
              <details class="ed-group"${gi === 0 ? ' open' : ''}>
                <summary>${esc(group)}</summary>
                <div class="ed-fields">
                  ${keys.map(([k, label, multi]) => {
                    const id = 'tx-' + k.replace(/\./g, '-');
                    const val = cfg.content[k] === '-' ? '' : (cfg.content[k] ?? defaultText(k));
                    const changed = cfg.content[k] != null && cfg.content[k] !== defaultText(k);
                    return `<div class="field field-wide" data-text-key="${esc(k)}">
                      <label for="${id}">${esc(label)} ${changed ? '<span class="ed-badge">Modificado</span>' : ''}</label>
                      ${multi ? `<textarea id="${id}" rows="3" maxlength="800">${esc(val)}</textarea>` : `<input id="${id}" type="text" maxlength="300" value="${esc(val)}">`}
                      ${changed ? `<button type="button" class="link-btn ed-reset" data-reset-text="${esc(k)}">Volver al texto original</button>` : ''}
                    </div>`;
                  }).join('')}
                </div>
              </details>`).join('')}
          </section>

          <section class="ed-sec" id="ed-photos" aria-labelledby="ed-photos-h">
            <h2 id="ed-photos-h">Fotos</h2>
            <p class="muted">Sube fotos en JPG o PNG. Las achicamos automáticamente para que el sitio cargue rápido. Funcionan mejor las horizontales.</p>
            <div class="ed-photos">
              ${PHOTOS.map(([slot, title, where, def]) => {
                const cur = cfg.content['img.' + slot];
                return `<figure class="ed-photo" data-slot="${slot}">
                  <img src="${esc(cur || def)}" alt="${esc(title)}">
                  <figcaption><strong>${esc(title)}</strong><small>${esc(where)}</small>
                    <span class="ed-photo-acts">
                      <label class="btn btn-ghost btn-sm" for="ph-${slot}">Cambiar foto</label>
                      <input id="ph-${slot}" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" data-photo="${slot}">
                      ${cur ? `<button type="button" class="link-btn" data-photo-reset="${slot}">Volver a la original</button>` : ''}
                    </span>
                  </figcaption>
                </figure>`;
              }).join('')}
            </div>
          </section>

          <section class="ed-sec" id="ed-team" aria-labelledby="ed-team-h">
            <h2 id="ed-team-h">Nuestro equipo</h2>
            <p class="muted">Cada terapeuta aparece en la sección «Nuestro equipo» con su foto, nombre y especialidad. Funcionan mejor las fotos verticales, con la cara centrada. Si no agregas a nadie, la sección no se muestra.</p>
            <div id="edTeam">${(cfg.team || []).map(teamCard).join('')}</div>
            <button type="button" class="btn btn-ghost" id="addTeam">Añadir terapeuta</button>
          </section>

          <section class="ed-sec" id="ed-services" aria-labelledby="ed-services-h">
            <h2 id="ed-services-h">Servicios y horarios</h2>
            <p class="muted">Horario: escribe los rangos separados por comas, por ejemplo <code>08:00-12:00, 14:00-18:00</code>. Deja vacío el día que no se atiende. Si un servicio ya no se ofrece, desmarca «Visible» en lugar de eliminarlo, así sus reservas pasadas conservan el nombre.</p>
            <div id="edServices">${cfg.services.map(serviceCard).join('')}</div>
            <button type="button" class="btn btn-ghost" id="addService">Añadir servicio</button>
          </section>

          <section class="ed-sec" id="ed-sedes" aria-labelledby="ed-sedes-h">
            <h2 id="ed-sedes-h">Sedes</h2>
            <p class="muted">Cada sede tiene sus propios fisioterapeutas: el máximo de reservas por horario se cuenta por separado en cada una. Si cambias el nombre de una sede, sus reservas se actualizan solas.</p>
            <div id="edSedes">${(b.locations || []).map(sedeCard).join('')}</div>
            <button type="button" class="btn btn-ghost" id="addSede">Añadir sede</button>
          </section>

          <section class="ed-sec" id="ed-contact" aria-labelledby="ed-contact-h">
            <h2 id="ed-contact-h">Contacto</h2>
            <div class="ed-fields two">
              ${field('ct-phone', 'Teléfono', b.phone, { type: 'tel' })}
              ${field('ct-whatsapp', 'WhatsApp (número)', b.whatsapp, { type: 'tel' })}
              ${field('ct-whatsappUrl', 'Enlace de WhatsApp', b.whatsappUrl, { hint: '(opcional)', help: 'Por ejemplo https://wa.link/… Si lo dejas vacío, usamos el número.' })}
              ${field('ct-email', 'Correo', b.email, { type: 'email', hint: '(opcional)' })}
              ${field('ct-instagram', 'Instagram (usuario)', b.instagram, { help: 'Sin @, por ejemplo fisioart.scz' })}
              ${field('ct-facebook', 'Facebook (enlace)', b.facebook, { hint: '(opcional)' })}
              ${field('ct-tiktok', 'TikTok (usuario)', b.tiktok, { hint: '(opcional)' })}
            </div>
          </section>

          <section class="ed-sec" id="ed-rules" aria-labelledby="ed-rules-h">
            <h2 id="ed-rules-h">Reglas de reserva</h2>
            <div class="ed-fields two">
              ${field('rl-min', 'Anticipación mínima (horas)', cfg.minNoticeHours, { type: 'number', attrs: 'min="0" max="168" inputmode="numeric"', help: 'Por ejemplo 2: no se puede reservar para dentro de menos de 2 horas.' })}
              ${field('rl-max', 'Reservar con hasta (días)', cfg.maxDaysAhead, { type: 'number', attrs: 'min="1" max="365" inputmode="numeric"' })}
              <div class="field"><label for="rl-slot">Intervalo entre horarios</label>
                <select id="rl-slot">${[10, 15, 20, 30, 45, 60].map((n) => `<option value="${n}" ${Number(cfg.slotMinutes) === n ? 'selected' : ''}>Cada ${n} minutos</option>`).join('')}</select>
              </div>
            </div>
            <h3 class="ed-sub">Recordatorios por WhatsApp</h3>
            <p class="muted">Cada paciente recibe un mensaje antes de su cita (si al reservar dejó marcada la casilla). En las horas de descanso no se envía nada: si el recordatorio cae ahí, se manda la noche anterior antes del descanso o al terminar el descanso, lo que quede más cerca de las horas elegidas.</p>
            <label class="check" for="rm-on" style="margin-bottom:1rem"><input type="checkbox" id="rm-on" ${cfg.reminders?.enabled !== false ? 'checked' : ''}> <span>Enviar recordatorios</span></label>
            <div class="ed-fields two">
              ${field('rm-hours', 'Horas antes de la cita', cfg.reminders?.hoursBefore ?? 12, { type: 'number', attrs: 'min="1" max="48" inputmode="numeric"' })}
              <div class="field"><label for="rm-qs">Descanso: no enviar desde</label><input id="rm-qs" type="time" value="${esc(cfg.reminders?.quietStart || '22:00')}"><p class="field-error" data-err-for="rm-qs"></p></div>
              <div class="field"><label for="rm-qe">hasta</label><input id="rm-qe" type="time" value="${esc(cfg.reminders?.quietEnd || '07:00')}"><p class="field-error" data-err-for="rm-qe"></p></div>
            </div>
            <h3 class="ed-sub">Días cerrados</h3>
            <p class="muted">Feriados, vacaciones o días sin atención. Ese día no se podrá reservar en ninguna sede.</p>
            <ul class="ed-chips" id="edClosed">${(cfg.closedDates || []).map(closedChip).join('')}</ul>
            <div class="ed-add-date"><label for="rl-newdate" class="sr-only">Fecha a cerrar</label><input id="rl-newdate" type="date"><button type="button" class="btn btn-ghost btn-sm" id="addClosed">Añadir día cerrado</button></div>
          </section>
        </div>
      </div>
      <div class="ed-savebar" id="edSavebar">
        <p id="edState" aria-live="polite">Sin cambios</p>
        <div><button type="button" class="btn btn-ghost btn-sm" id="edDiscard" disabled>Descartar</button>
        <button type="button" class="btn btn-primary btn-sm" id="edSave" disabled>Guardar cambios</button></div>
      </div>`;
    previewTheme();
    baseline = JSON.stringify(collect());
    markDirty();
  }

  const fmtDay = (d) => new Intl.DateTimeFormat('es', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d + 'T00:00:00Z'));
  const closedChip = (d) => `<li data-date="${esc(d)}"><span>${esc(fmtDay(d))}</span><button type="button" aria-label="Quitar ${esc(fmtDay(d))}" data-remove-date>×</button></li>`;
  const rangesText = (rs) => (rs || []).map((r) => `${r[0]}-${r[1]}`).join(', ');
  let uid = 0;
  function serviceCard(s) {
    const n = ++uid;
    return `<article class="ed-card" data-service data-id="${esc(s.id || '')}">
      <div class="ed-card-head"><h3>${esc(s.name?.es || 'Servicio nuevo')}</h3>
        <label class="check" for="sv-act-${n}"><input type="checkbox" id="sv-act-${n}" data-k="active" ${s.active !== false ? 'checked' : ''}> <span>Visible y reservable</span></label></div>
      <div class="ed-fields two">
        ${field(`sv-name-${n}`, 'Nombre', s.name?.es || '', { attrs: 'data-k="name" maxlength="80"' })}
        ${field(`sv-price-${n}`, 'Precio', s.price || '', { hint: '(opcional)', attrs: 'data-k="price" maxlength="40" placeholder="Ej.: Bs 150"' })}
        ${field(`sv-desc-${n}`, 'Descripción', s.description?.es || '', { multi: true, wide: true, attrs: 'data-k="description" maxlength="400"' })}
        ${field(`sv-dur-${n}`, 'Duración (minutos)', s.duration || 60, { type: 'number', attrs: 'data-k="duration" min="10" max="480" inputmode="numeric"' })}
        <div class="field"><label for="sv-pool-${n}">Tipo</label><select id="sv-pool-${n}" data-k="pool">
          <option value="clinic" ${s.pool !== 'group' ? 'selected' : ''}>Individual (usa un fisioterapeuta)</option>
          <option value="group" ${s.pool === 'group' ? 'selected' : ''}>Reunión / Evento (usa el cupo de reuniones / eventos)</option></select></div>
      </div>
      <fieldset class="ed-week"><legend>Horario</legend>
        ${DAYS.map(([d, name]) => `<div class="ed-day"><label for="sv-d${d}-${n}">${name}</label>
          <input id="sv-d${d}-${n}" data-day="${d}" value="${esc(rangesText(s.schedule?.[d]))}" placeholder="Cerrado" inputmode="numeric">
          <p class="field-error" data-err-for="sv-d${d}-${n}"></p></div>`).join('')}
      </fieldset>
      <div class="ed-card-foot"><button type="button" class="link-btn ed-danger" data-remove-card>Eliminar servicio</button></div>
    </article>`;
  }
  // ---------- diseño ----------
  function designColors() {
    const t = FA_THEME.normalize(cfg.theme);
    const grid = (which) => {
      const c = FA_THEME.colors(t, which), mine = which === 'light' ? t.colors : t.dark;
      return `<div class="ed-colors">${FA_THEME.COLOR_KEYS.map(([k, name, hint]) => `
        <div class="ed-color" data-ck="${k}" data-which="${which}" ${mine[k] ? 'data-own="1"' : ''}>
          <input type="color" id="c-${which}-${k}" value="${esc(c[k])}" aria-describedby="h-${which}-${k}">
          <div><label for="c-${which}-${k}">${esc(name)}</label><p class="helper" id="h-${which}-${k}">${esc(hint)}</p>
          <input type="text" class="ed-hex" data-hex value="${esc(c[k])}" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Código del color: ${esc(name)}">
          <button type="button" class="link-btn" data-color-reset>Volver al de la paleta</button></div>
        </div>`).join('')}</div>`;
    };
    return `<div class="ed-palettes" role="radiogroup" aria-label="Paleta de colores">
      ${Object.entries(FA_THEME.PALETTES).map(([k, p]) => `
        <label class="ed-pal" for="pal-${k}"><input type="radio" name="palette" id="pal-${k}" value="${k}" ${t.palette === k ? 'checked' : ''}>
          <span class="ed-sw" aria-hidden="true"><i style="background:${p[1]}"></i><i style="background:${p[6]}"></i><i style="background:${p[5]}"></i></span>
          <span>${esc(p[0])}</span></label>`).join('')}
    </div>
    <div class="ed-more" id="edColors">
      <h4 class="ed-sub" style="margin-top:0">Elige cualquier color</h4>
      <p class="muted">Toca un cuadro de color para elegir el que quieras (fondo, texto, botones, contacto…), o escribe su código, por ejemplo <code>#f7c6d9</code>. La paleta de arriba es solo un punto de partida: si eliges otra paleta, estos cambios se borran.</p>
      <div id="edColorsLight"><h4 class="ed-sub">Modo claro</h4>${grid('light')}</div>
      <div id="edColorsDark"><h4 class="ed-sub">Modo oscuro</h4><p class="muted">Lo ven quienes tienen el celular en modo oscuro. Usa tus mismos tonos, más oscuros; también puedes cambiarlos aquí.</p>${grid('dark')}</div>
    </div>
    <div class="field ed-mode"><label for="th-mode">Celulares en modo oscuro</label>
      <select id="th-mode">
        <option value="auto" ${t.mode === 'auto' ? 'selected' : ''}>Mostrar la versión oscura de mis colores</option>
        <option value="light" ${t.mode === 'light' ? 'selected' : ''}>Mostrar siempre mis colores del modo claro</option>
        <option value="dark" ${t.mode === 'dark' ? 'selected' : ''}>Mostrar a todos la versión oscura</option>
      </select>
      <p class="helper">Para que todos vean exactamente los colores que elegiste, usa «Mostrar siempre mis colores del modo claro».</p></div>
    <p class="ed-warn" id="thWarn" role="status"></p>`;
  }
  const SECTION_NAMES = Object.fromEntries(FA_THEME.SECTIONS);
  function orderRow(k, shown) {
    const always = FA_THEME.ALWAYS.includes(k);
    return `<li data-order="${k}">
      <span class="ed-order-name">${esc(SECTION_NAMES[k])}</span>
      <label class="check" for="sh-${k}"><input type="checkbox" id="sh-${k}" data-show ${shown || always ? 'checked' : ''} ${always ? 'disabled' : ''}> <span>Mostrar</span></label>
      <span class="ed-order-acts"><button type="button" class="link-btn" data-order-move="-1" aria-label="Subir ${esc(SECTION_NAMES[k])}">Subir</button><button type="button" class="link-btn" data-order-move="1" aria-label="Bajar ${esc(SECTION_NAMES[k])}">Bajar</button></span>
      ${always ? '<small class="ed-order-note">Siempre visible: los botones «Reservar» llevan aquí.</small>' : ''}
    </li>`;
  }
  function readTheme() {
    const palette = $('input[name="palette"]:checked', root())?.value || 'rosa';
    const mode = $('#th-mode')?.value || 'auto';
    const colors = {}, dark = {};
    $$('.ed-color[data-own]', root()).forEach((el) => { (el.dataset.which === 'dark' ? dark : colors)[el.dataset.ck] = el.querySelector('input[type=color]').value.toLowerCase(); });
    return { palette, mode, colors, dark };
  }
  // Problemas de lectura con los colores elegidos: [id del campo, mensaje, grave]
  function themeProblems(th) {
    const out = [], names = Object.fromEntries(FA_THEME.COLOR_KEYS.map((c) => [c[0], c[1]]));
    const modes = th.mode === 'light' ? ['light'] : th.mode === 'dark' ? ['dark'] : ['light', 'dark'];
    for (const which of modes) {
      const c = FA_THEME.colors(th, which), label = which === 'light' ? 'modo claro' : 'modo oscuro';
      const check = (fg, bg, min, serious) => { if (FA_THEME.contrast(c[fg], c[bg]) < min) out.push([`c-${which}-${fg}`, `${names[fg]} y ${names[bg][0].toLowerCase() + names[bg].slice(1)} (${label}) se parecen demasiado: costará leer.`, serious]); };
      check('ink', 'paper', 3, true); check('ink', 'paper', 4.5, false); check('ink', 'card', 4.5, false); check('ink2', 'paper', 3, false);
      check('accent', 'paper', 3, false); check('accentInk', 'accent', 3, false); check('contactFg', 'contactBg', 3, true);
    }
    return out.filter((p, i, a) => a.findIndex((q) => q[0] === p[0]) === i);
  }
  function previewTheme(fromPalette) {
    if (fromPalette) $$('.ed-color[data-own]', root()).forEach((el) => { el.dataset.own = ''; });
    $$('.ed-color[data-own=""]', root()).forEach((el) => el.removeAttribute('data-own'));
    const th = readTheme();
    FA_THEME.apply(th);
    // Los colores que no se cambiaron a mano muestran el valor que resulta de la paleta
    for (const which of ['light', 'dark']) {
      const c = FA_THEME.colors(th, which);
      $$(`.ed-color[data-which="${which}"]:not([data-own])`, root()).forEach((el) => { el.querySelector('input[type=color]').value = c[el.dataset.ck]; });
      $$(`.ed-color[data-which="${which}"]`, root()).forEach((el) => { const h = el.querySelector('[data-hex]'); if (h !== document.activeElement) { h.value = el.querySelector('input[type=color]').value; h.removeAttribute('aria-invalid'); } });
    }
    $('#edColorsLight').hidden = th.mode === 'dark';
    $('#edColorsDark').hidden = th.mode === 'light';
    const probs = themeProblems(th);
    $('#thWarn').textContent = probs.length ? probs[0][1] + (probs.length > 1 ? ` (y ${probs.length - 1} aviso${probs.length > 2 ? 's' : ''} más)` : '') : '';
  }

  const teamInitials = (n) => String(n || '').split(/\s+/).filter((w) => w && !w.endsWith('.')).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  function teamCard(m) {
    const n = ++uid;
    const sedes = (cfg.business?.locations || []).map((l) => l.label);
    return `<article class="ed-card ed-team-card" data-team data-photo-url="${esc(m.photo || '')}">
      <div class="ed-team-photo">
        ${m.photo ? `<img src="${esc(m.photo)}" alt="Foto de ${esc(m.name || 'terapeuta')}">` : `<span class="team-ph" aria-hidden="true">${esc(teamInitials(m.name))}</span>`}
        <input id="tm-ph-${n}" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" data-team-photo>
        <label class="btn btn-ghost btn-sm" for="tm-ph-${n}">${m.photo ? 'Cambiar foto' : 'Subir foto'}</label>
      </div>
      <div class="ed-fields two">
        ${field(`tm-name-${n}`, 'Nombre', m.name || '', { attrs: 'data-k="name" maxlength="80" placeholder="Ej.: Lic. Ana Pérez"' })}
        ${field(`tm-role-${n}`, 'Especialidad', m.role || '', { hint: '(opcional)', multi: true, rows: 2, attrs: 'data-k="role" maxlength="120" placeholder="Ej.: Fisioterapia deportiva"' })}
        ${sedes.length > 1 ? `<div class="field"><label for="tm-loc-${n}">Sede <span class="opt">(opcional)</span></label><select id="tm-loc-${n}" data-k="location">
          <option value="">Sin sede (no se muestra)</option>${sedes.map((s) => `<option ${s === m.location ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>` : ''}
      </div>
      <div class="ed-card-foot">
        <button type="button" class="link-btn" data-team-move="-1">Subir en la lista</button>
        <button type="button" class="link-btn" data-team-move="1">Bajar en la lista</button>
        <button type="button" class="link-btn ed-danger" data-remove-card>Eliminar terapeuta</button>
      </div>
    </article>`;
  }
  function sedeCard(l) {
    const n = ++uid;
    return `<article class="ed-card" data-sede data-prev="${esc(l.label || '')}">
      <div class="ed-fields two">
        ${field(`sd-label-${n}`, 'Nombre de la sede', l.label || '', { attrs: 'data-k="label" maxlength="60"' })}
        ${field(`sd-addr-${n}`, 'Dirección', l.address || '', { attrs: 'data-k="address" maxlength="160"' })}
        ${field(`sd-maps-${n}`, 'Enlace de Google Maps', l.mapsUrl || '', { wide: true, attrs: 'data-k="mapsUrl" maxlength="400" placeholder="https://maps.google.com/…"' })}
        ${field(`sd-cl-${n}`, 'Máximo de reservas por horario', l.capacity?.clinic ?? 3, { type: 'number', attrs: 'data-k="clinic" min="1" max="50" inputmode="numeric"', help: 'Cuántos pacientes pueden reservar la misma hora en esta sede (consultas individuales). Las reuniones / eventos usan el cupo de abajo.' })}
        ${field(`sd-gr-${n}`, 'Cupo por reunión / evento', l.capacity?.group ?? 15, { type: 'number', attrs: 'data-k="group" min="1" max="500" inputmode="numeric"' })}
      </div>
      <div class="ed-card-foot"><button type="button" class="link-btn ed-danger" data-remove-card>Eliminar sede</button></div>
    </article>`;
  }

  // ---------- leer el formulario ----------
  function parseRanges(text) {
    const parts = text.split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
    const out = [];
    for (const p of parts) {
      const m = /^(\d{1,2})(?::(\d{2}))?\s*(?:-|–|a)\s*(\d{1,2})(?::(\d{2}))?$/.exec(p);
      if (!m) return null;
      const a = `${m[1].padStart(2, '0')}:${m[2] || '00'}`, b = `${m[3].padStart(2, '0')}:${m[4] || '00'}`;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(a) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b) || a >= b) return null;
      out.push([a, b]);
    }
    return out;
  }
  const val = (id) => ($('#' + id)?.value ?? '').trim();
  function collect() {
    const content = {};
    // fotos y textos ya guardados que no se muestran como campo se conservan
    for (const [k, v] of Object.entries(cfg.content || {})) if (k.startsWith('img.')) content[k] = v;
    $$('[data-text-key]', root()).forEach((f) => {
      const k = f.dataset.textKey; const v = (f.querySelector('input,textarea').value || '').trim();
      if (v && v !== defaultText(k)) content[k] = v;
      else if (!v && defaultText(k)) content[k] = '-'; // texto vaciado a propósito: no se muestra en el sitio
    });
    const services = $$('[data-service]', root()).map((c) => {
      const g = (k) => c.querySelector(`[data-k="${k}"]`);
      const schedule = {};
      c.querySelectorAll('[data-day]').forEach((inp) => { const r = parseRanges(inp.value); if (r && r.length) schedule[inp.dataset.day] = r; });
      return { id: c.dataset.id, name: { es: g('name').value.trim() }, description: { es: g('description').value.trim() }, price: g('price').value.trim(),
        duration: Number(g('duration').value), pool: g('pool').value, active: g('active').checked, schedule };
    });
    const locations = $$('[data-sede]', root()).map((c) => {
      const g = (k) => c.querySelector(`[data-k="${k}"]`).value.trim();
      return { label: g('label'), address: g('address'), mapsUrl: g('mapsUrl'), capacity: { clinic: Number(g('clinic')), group: Number(g('group')) }, previousLabel: c.dataset.prev || '' };
    });
    const team = $$('[data-team]', root()).map((c) => {
      const g = (k) => (c.querySelector(`[data-k="${k}"]`)?.value || '').trim();
      return { name: g('name'), role: g('role'), location: g('location'), photo: c.dataset.photoUrl || '' };
    });
    return {
      theme: readTheme(),
      layout: { order: $$('#edOrder [data-order]', root()).map((li) => li.dataset.order), hidden: $$('#edOrder [data-order]', root()).filter((li) => !li.querySelector('[data-show]').checked).map((li) => li.dataset.order) },
      team,
      business: { ...(cfg.business || {}), phone: val('ct-phone'), whatsapp: val('ct-whatsapp'), whatsappUrl: val('ct-whatsappUrl'), email: val('ct-email'),
        instagram: val('ct-instagram').replace(/^@/, ''), facebook: val('ct-facebook'), tiktok: val('ct-tiktok').replace(/^@/, ''), locations },
      services,
      reminders: { enabled: $('#rm-on')?.checked ?? true, hoursBefore: Number(val('rm-hours')), quietStart: val('rm-qs'), quietEnd: val('rm-qe') },
      rules: { minNoticeHours: Number(val('rl-min')), maxDaysAhead: Number(val('rl-max')), slotMinutes: Number(val('rl-slot')),
        closedDates: $$('#edClosed li', root()).map((li) => li.dataset.date) },
      content,
    };
  }

  // ---------- validación en el navegador (el servidor vuelve a validar todo) ----------
  function validate() {
    const errs = [];
    $$('[data-err-for]', root()).forEach((p) => { p.textContent = ''; });
    $$('[aria-invalid="true"]', root()).forEach((el) => el.removeAttribute('aria-invalid'));
    const flag = (id, msg) => { const el = $('#' + id); if (el) el.setAttribute('aria-invalid', 'true'); const p = $(`[data-err-for="${id}"]`, root()); if (p) p.textContent = msg; errs.push([id, msg]); };
    $$('[data-service]', root()).forEach((c) => {
      const name = c.querySelector('[data-k="name"]'); const nm = name.value.trim() || 'Servicio';
      if (!name.value.trim()) flag(name.id, 'Escribe el nombre del servicio.');
      const dur = c.querySelector('[data-k="duration"]'); const d = Number(dur.value);
      if (!(d >= 10 && d <= 480)) flag(dur.id, `${nm}: la duración debe estar entre 10 y 480 minutos.`);
      c.querySelectorAll('[data-day]').forEach((inp) => { if (inp.value.trim() && !parseRanges(inp.value)) flag(inp.id, `${nm}: escribe el horario como 08:00-12:00, 14:00-18:00.`); });
    });
    const th = readTheme();
    themeProblems(th).filter((p) => p[2]).forEach((p) => errs.push([p[0], 'Colores: ' + p[1]]));
    $$('[data-team]', root()).forEach((c, i) => {
      const name = c.querySelector('[data-k="name"]');
      if (!name.value.trim()) flag(name.id, `Equipo: escribe el nombre del terapeuta ${i + 1} o elimínalo.`);
    });
    if (!$$('[data-service]', root()).some((c) => c.querySelector('[data-k="active"]').checked)) errs.push(['addService', 'Debe quedar al menos un servicio visible.']);
    const labels = new Set();
    const sedes = $$('[data-sede]', root());
    if (!sedes.length) errs.push(['addSede', 'Debe haber al menos una sede.']);
    sedes.forEach((c) => {
      const g = (k) => c.querySelector(`[data-k="${k}"]`);
      const lb = g('label').value.trim();
      if (!lb) flag(g('label').id, 'Escribe el nombre de la sede.');
      else if (labels.has(lb)) flag(g('label').id, `Hay dos sedes llamadas «${lb}».`);
      labels.add(lb);
      if (g('mapsUrl').value.trim() && !/^https:\/\//.test(g('mapsUrl').value.trim())) flag(g('mapsUrl').id, `${lb || 'Sede'}: el enlace debe empezar con https://`);
      if (!(Number(g('clinic').value) >= 1 && Number(g('clinic').value) <= 50)) flag(g('clinic').id, `${lb || 'Sede'}: escribe un número entre 1 y 50.`);
      if (!(Number(g('group').value) >= 1 && Number(g('group').value) <= 500)) flag(g('group').id, `${lb || 'Sede'}: escribe un número entre 1 y 500.`);
    });
    for (const id of ['ct-whatsappUrl', 'ct-facebook']) if (val(id) && !/^https:\/\//.test(val(id))) flag(id, 'El enlace debe empezar con https://');
    if (val('ct-email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('ct-email'))) flag('ct-email', 'Escribe un correo válido, por ejemplo nombre@correo.com.');
    const rh = Number(val('rm-hours'));
    if (!(Number.isInteger(rh) && rh >= 1 && rh <= 48)) flag('rm-hours', 'Recordatorios: escribe un número de horas entre 1 y 48.');
    if (!/^\d\d:\d\d$/.test(val('rm-qs'))) flag('rm-qs', 'Recordatorios: elige la hora de inicio del descanso.');
    if (!/^\d\d:\d\d$/.test(val('rm-qe'))) flag('rm-qe', 'Recordatorios: elige la hora de fin del descanso.');
    const mn = Number(val('rl-min')), mx = Number(val('rl-max'));
    if (!(Number.isInteger(mn) && mn >= 0 && mn <= 168)) flag('rl-min', 'Escribe un número de horas entre 0 y 168.');
    if (!(Number.isInteger(mx) && mx >= 1 && mx <= 365)) flag('rl-max', 'Escribe un número de días entre 1 y 365.');
    return errs;
  }
  function showErrors(list) {
    const box = $('#siteErrors');
    if (!list.length) { box.hidden = true; return; }
    box.innerHTML = `<strong>Revisa estos puntos antes de guardar:</strong><ul>${list.map(([id, m]) => `<li>${id ? `<a href="#${esc(id)}">${esc(m)}</a>` : esc(m)}</li>`).join('')}</ul>`;
    box.hidden = false; box.focus();
  }

  // ---------- cambios sin guardar ----------
  function markDirty() {
    const dirty = loaded && JSON.stringify(collect()) !== baseline;
    $('#edState').textContent = dirty ? 'Tienes cambios sin guardar' : 'Sin cambios';
    $('#edSavebar').classList.toggle('dirty', dirty);
    $('#edSave').disabled = !dirty; $('#edDiscard').disabled = !dirty;
    return dirty;
  }
  window.addEventListener('beforeunload', (e) => { if (loaded && JSON.stringify(collect()) !== baseline) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- eventos ----------
  document.addEventListener('input', (e) => { if (!e.target.closest('#siteView')) return; const cc = e.target.closest('.ed-color');
    if (cc && e.target.matches('[data-hex]')) {
      let v = e.target.value.trim().toLowerCase(); if (v && v[0] !== '#') v = '#' + v;
      if (/^#[0-9a-f]{3}$/.test(v)) v = '#' + v.slice(1).split('').map((x) => x + x).join('');
      const ok = /^#[0-9a-f]{6}$/.test(v); if (ok) e.target.removeAttribute('aria-invalid');
      if (ok) { cc.querySelector('input[type=color]').value = v; cc.dataset.own = '1'; previewTheme(); }
    } else if (cc) { cc.dataset.own = '1'; previewTheme(); }
    if (e.target.matches('[data-team] [data-k="name"]')) { const c = e.target.closest('[data-team]'); const ph = c.querySelector('.ed-team-photo .team-ph'); if (ph) ph.textContent = teamInitials(e.target.value); const im = c.querySelector('.ed-team-photo img'); if (im) im.alt = 'Foto de ' + (e.target.value.trim() || 'terapeuta'); }
    markDirty(); });
  document.addEventListener('change', async (e) => {
    if (!e.target.closest('#siteView')) return;
    const ph = e.target.closest('[data-photo]');
    if (ph && ph.files[0]) await uploadPhoto(ph.dataset.photo, ph.files[0]);
    if (e.target.matches('input[name="palette"]')) previewTheme(true);
    if (e.target.matches('#th-mode')) previewTheme();
    if (e.target.matches('[data-hex]')) { const sw = e.target.closest('.ed-color').querySelector('input[type=color]'); if (e.target.value.trim()) e.target.setAttribute('aria-invalid', String(!/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(e.target.value.trim()))); else { e.target.value = sw.value; e.target.removeAttribute('aria-invalid'); } }
    const cc = e.target.closest('.ed-color'); if (cc && e.target.type === 'color' && !cc.dataset.own) { cc.dataset.own = '1'; previewTheme(); }
    const tp = e.target.closest('[data-team-photo]');
    if (tp && tp.files[0]) await uploadTeamPhoto(tp.closest('[data-team]'), tp.files[0]);
    markDirty();
  });
  document.addEventListener('click', async (e) => {
    if (!e.target.closest('#siteView')) return;
    const t = e.target;
    if (t.closest('.ed-nav a')) { e.preventDefault(); const sec = $(t.closest('a').getAttribute('href')); sec.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); sec.querySelector('h2').setAttribute('tabindex', '-1'); sec.querySelector('h2').focus({ preventScroll: true }); return; }
    if (t.closest('#siteErrors a')) { e.preventDefault(); const el = $(t.closest('a').getAttribute('href')); el?.closest('details')?.setAttribute('open', ''); el?.focus(); return; }
    const rt = t.closest('[data-reset-text]');
    if (rt) { const f = rt.closest('[data-text-key]'); f.querySelector('input,textarea').value = defaultText(rt.dataset.resetText); rt.remove(); f.querySelector('.ed-badge')?.remove(); markDirty(); return; }
    const cr = t.closest('[data-color-reset]');
    if (cr) { const el = cr.closest('.ed-color'); el.dataset.own = ''; previewTheme(); el.querySelector('input[type=color]').focus(); markDirty(); return; }
    const pr = t.closest('[data-photo-reset]');
    if (pr) { const slot = pr.dataset.photoReset; delete cfg.content['img.' + slot]; const fig = pr.closest('.ed-photo'); fig.querySelector('img').src = PHOTOS.find((x) => x[0] === slot)[3]; pr.remove(); markDirty(); return; }
    if (t.closest('#addService')) { const wrap = $('#edServices'); wrap.insertAdjacentHTML('beforeend', serviceCard({ name: { es: '' }, duration: 60, pool: 'clinic', active: true, schedule: {} })); wrap.lastElementChild.querySelector('[data-k="name"]').focus(); markDirty(); return; }
    const om = t.closest('[data-order-move]');
    if (om) {
      const li = om.closest('li'); const up = om.dataset.orderMove === '-1';
      const sib = up ? li.previousElementSibling : li.nextElementSibling;
      if (sib) { li.parentElement.insertBefore(li, up ? sib : sib.nextElementSibling); om.focus(); markDirty(); }
      return;
    }
    if (t.closest('#addTeam')) { const wrap = $('#edTeam'); wrap.insertAdjacentHTML('beforeend', teamCard({})); wrap.lastElementChild.querySelector('[data-k="name"]').focus(); markDirty(); return; }
    const mv = t.closest('[data-team-move]');
    if (mv) {
      const card = mv.closest('[data-team]'); const up = mv.dataset.teamMove === '-1';
      const sib = up ? card.previousElementSibling : card.nextElementSibling;
      if (sib) { card.parentElement.insertBefore(card, up ? sib : sib.nextElementSibling); mv.focus(); markDirty(); }
      return;
    }
    if (t.closest('#addSede')) { const wrap = $('#edSedes'); wrap.insertAdjacentHTML('beforeend', sedeCard({ capacity: { clinic: 3, group: 15 } })); wrap.lastElementChild.querySelector('[data-k="label"]').focus(); markDirty(); return; }
    const rm = t.closest('[data-remove-card]');
    if (rm) {
      const foot = rm.closest('.ed-card-foot');
      foot.innerHTML = `<span class="ed-confirm">¿Eliminar? Las reservas ya hechas no se borran. <button type="button" class="btn btn-primary btn-sm" data-yes>Sí, eliminar</button> <button type="button" class="btn btn-ghost btn-sm" data-no>No</button></span>`;
      foot.querySelector('[data-yes]').focus(); return;
    }
    if (t.closest('.ed-card-foot [data-yes]')) { t.closest('.ed-card').remove(); markDirty(); return; }
    if (t.closest('.ed-card-foot [data-no]')) { const card = t.closest('.ed-card'); if (card.hasAttribute('data-team')) { const n = card.querySelector('[data-k="name"]').value; card.outerHTML = teamCard({ ...readTeam(card), name: n }); markDirty(); return; } card.querySelector('.ed-card-foot').innerHTML = `<button type="button" class="link-btn ed-danger" data-remove-card>${card.hasAttribute('data-sede') ? 'Eliminar sede' : 'Eliminar servicio'}</button>`; return; }
    if (t.closest('#addClosed')) {
      const d = val('rl-newdate'); if (!d) { $('#rl-newdate').focus(); return; }
      if (!$(`#edClosed li[data-date="${d}"]`)) { $('#edClosed').insertAdjacentHTML('beforeend', closedChip(d)); const items = $$('#edClosed li').sort((a, b) => a.dataset.date.localeCompare(b.dataset.date)); items.forEach((li) => $('#edClosed').appendChild(li)); }
      $('#rl-newdate').value = ''; markDirty(); return;
    }
    if (t.closest('[data-remove-date]')) { t.closest('li').remove(); markDirty(); $('#rl-newdate').focus(); return; }
    if (t.closest('#edDiscard')) { render(); FA_THEME.apply(cfg.theme); A().toast('Cambios descartados'); return; }
    if (t.closest('#edSave')) save();
  });

  // ---------- fotos ----------
  function resize(file, max, quality) {
    return new Promise((resolve, reject) => {
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad')); };
      img.src = url;
    });
  }
  async function uploadPhoto(slot, file) {
    const fig = $(`.ed-photo[data-slot="${slot}"]`);
    fig.classList.add('busy');
    try {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('type');
      const dataUrl = await resize(file, A().demo ? 1200 : 1600, A().demo ? 0.78 : 0.85);
      let src = dataUrl;
      if (!A().demo) {
        const r = await A().api('/api/admin/upload', { method: 'POST', body: JSON.stringify({ slot, dataUrl }) });
        if (!r.ok) throw new Error('upload');
        src = (await r.json()).path;
      }
      cfg.content['img.' + slot] = src;
      fig.querySelector('img').src = src;
      if (!fig.querySelector('[data-photo-reset]')) fig.querySelector('.ed-photo-acts').insertAdjacentHTML('beforeend', `<button type="button" class="link-btn" data-photo-reset="${slot}">Volver a la original</button>`);
      A().toast('Foto lista. Pulsa «Guardar cambios» para publicarla.');
    } catch (e) {
      A().toast(e.message === 'type' ? 'Usa una foto JPG, PNG o WebP.' : 'No pudimos subir la foto. Prueba con otra o inténtalo de nuevo.');
    } finally { fig.classList.remove('busy'); markDirty(); }
  }

  function readTeam(c) {
    const g = (k) => (c.querySelector(`[data-k="${k}"]`)?.value || '').trim();
    return { name: g('name'), role: g('role'), location: g('location'), photo: c.dataset.photoUrl || '' };
  }
  async function uploadTeamPhoto(card, file) {
    const box = card.querySelector('.ed-team-photo');
    box.classList.add('busy');
    try {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('type');
      const dataUrl = await resize(file, A().demo ? 600 : 900, A().demo ? 0.75 : 0.85);
      let src = dataUrl;
      if (!A().demo) {
        const r = await A().api('/api/admin/upload', { method: 'POST', body: JSON.stringify({ slot: 'equipo', dataUrl }) });
        if (!r.ok) throw new Error('upload');
        src = (await r.json()).path;
      }
      card.dataset.photoUrl = src;
      const name = card.querySelector('[data-k="name"]').value.trim() || 'terapeuta';
      box.querySelector('img, .team-ph').outerHTML = `<img src="${esc(src)}" alt="Foto de ${esc(name)}">`;
      box.querySelector('label').textContent = 'Cambiar foto';
      A().toast('Foto lista. Pulsa «Guardar cambios» para publicarla.');
    } catch (e) {
      A().toast(e.message === 'type' ? 'Usa una foto JPG, PNG o WebP.' : e.message === 'bad' ? 'No se pudo abrir ese archivo como foto. Prueba con otra foto JPG o PNG.' : 'No pudimos subir la foto. Prueba con otra o inténtalo de nuevo.');
    } finally { box.classList.remove('busy'); markDirty(); }
  }

  // ---------- guardar ----------
  async function save() {
    const errs = validate();
    if (errs.length) { showErrors(errs); return; }
    showErrors([]);
    const payload = collect();
    const btn = $('#edSave'); btn.classList.add('is-loading'); btn.disabled = true;
    try {
      let next;
      if (A().demo) {
        next = JSON.parse(JSON.stringify(cfg));
        next.business = { ...payload.business, locations: payload.business.locations.map(({ previousLabel, ...l }) => l) };
        next.services = payload.services.map((s) => {
          const prev = cfg.services.find((p) => p.id === s.id) || {};
          const id = s.id || s.name.es.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36);
          return { ...s, id, name: { ...(prev.name || {}), es: s.name.es }, description: { ...(prev.description || {}), es: s.description.es }, ...(s.pool === 'group' ? { step: s.duration } : {}) };
        });
        const sedeNames = new Set(next.business.locations.map((l) => l.label));
        next.team = payload.team.map((m) => { const r = payload.business.locations.find((l) => l.previousLabel === m.location && l.label !== m.location); const location = r ? r.label : m.location; return { ...m, location: sedeNames.has(location) ? location : '' }; });
        next.theme = payload.theme; next.layout = payload.layout; next.reminders = payload.reminders;
        Object.assign(next, { minNoticeHours: payload.rules.minNoticeHours, maxDaysAhead: payload.rules.maxDaysAhead, slotMinutes: payload.rules.slotMinutes, closedDates: payload.rules.closedDates, content: payload.content });
        // renombres de sede en las reservas de prueba
        const renames = payload.business.locations.filter((l) => l.previousLabel && l.previousLabel !== l.label);
        if (renames.length) {
          try { const list = JSON.parse(localStorage.getItem('fa_demo_bookings') || '[]'); list.forEach((bk) => { const r = renames.find((x) => x.previousLabel === bk.location); if (r) bk.location = r.label; }); localStorage.setItem('fa_demo_bookings', JSON.stringify(list)); } catch {}
        }
        try { localStorage.setItem('fa_demo_config', JSON.stringify(next)); } catch { throw new Error('storage'); }
      } else {
        const r = await A().api('/api/admin/site', { method: 'PUT', body: JSON.stringify(payload) });
        const data = await r.json().catch(() => ({}));
        if (r.status === 422) { showErrors((data.errors || []).map((m) => [null, m])); return; }
        if (r.status === 401) { A().toast('Tu sesión del panel terminó. Vuelve a entrar.'); return; }
        if (!r.ok) throw new Error();
        next = data.config;
      }
      cfg = next; cfg.content = cfg.content || {};
      render();
      A().toast('Cambios guardados. Ya se ven en el sitio.');
    } catch (e) {
      A().toast(e.message === 'storage' ? 'El navegador no tiene espacio para guardar la demostración. Usa fotos más pequeñas.' : 'No pudimos guardar. Revisa tu conexión e inténtalo de nuevo.');
    } finally { const b = $('#edSave'); if (b) { b.classList.remove('is-loading'); markDirty(); } }
  }
})();
