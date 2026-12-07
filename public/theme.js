// Colores y orden de secciones del sitio. Se eligen en el panel (Sitio web → Diseño).
// Lo usan el sitio y el panel: FA_THEME.apply(theme) pone los colores elegidos.
//
// Un tema guardado es: { palette, mode, colors: { clave: '#hex' }, dark: { clave: '#hex' } }
//   palette  paleta de base (rosa, azul…)
//   mode     'auto' (según el dispositivo), 'light' (siempre claro) o 'dark' (siempre oscuro)
//   colors   colores cambiados a mano para el modo claro
//   dark     colores cambiados a mano para el modo oscuro
'use strict';
(() => {
  // [nombre, fondo, fondo 2, tarjetas, líneas, color principal, color suave]
  const PALETTES = {
    rosa: ['Rosa (original)', '#f6f1ea', '#efe7dc', '#fffdf9', '#ddd2c4', '#b4234c', '#f6dde3'],
    terracota: ['Terracota', '#f7f1eb', '#efe4d9', '#fffcf8', '#e0d0c0', '#a8471f', '#f5e0d4'],
    oro: ['Oro', '#f7f3ea', '#eee6d5', '#fffdf8', '#ded3bd', '#8a6110', '#f3e7cc'],
    salvia: ['Verde salvia', '#f2f4ef', '#e6ebe2', '#fcfdfb', '#d3dbcd', '#2f6b4f', '#dcebe2'],
    turquesa: ['Turquesa', '#eff5f4', '#e1ecea', '#fbfdfd', '#cbdcd9', '#0f6e6a', '#d6ecea'],
    azul: ['Azul', '#f1f4f7', '#e4eaf0', '#fcfdfe', '#cfd9e3', '#1f5fa8', '#dce8f5'],
    ciruela: ['Ciruela', '#f5f2f6', '#ebe5ee', '#fdfcfe', '#dcd2e0', '#6b3fa0', '#e9def5'],
    grafito: ['Grafito', '#f4f4f2', '#e9e9e6', '#ffffff', '#d6d6d2', '#2f2f2f', '#e6e6e3'],
  };
  // Cada color que se puede cambiar: [clave, nombre en el panel, dónde se ve]
  const COLOR_KEYS = [
    ['paper', 'Fondo de la página', 'El color de fondo general.'],
    ['paper2', 'Fondo de secciones alternas', 'Secciones como «Nuestro enfoque» y la reserva.'],
    ['card', 'Tarjetas y recuadros', 'Servicios, sedes, equipo, calendario.'],
    ['ink', 'Texto principal', 'Títulos y textos. En el sitio original es el negro.'],
    ['ink2', 'Texto secundario', 'Textos pequeños y descripciones.'],
    ['line', 'Bordes y líneas', 'Contornos de tarjetas y separadores.'],
    ['accent', 'Color principal', 'Botones, enlaces y palabras resaltadas.'],
    ['accentInk', 'Texto de los botones', 'Letras sobre el color principal.'],
    ['soft', 'Color suave', 'Fondo de íconos y avisos.'],
    ['contactBg', 'Fondo de «Contacto»', 'La sección de contacto al final (en el original, negra).'],
    ['contactFg', 'Texto de «Contacto»', 'Letras de la sección de contacto.'],
    ['wa', 'Botón de WhatsApp', 'El botón flotante de WhatsApp.'],
  ];
  const KEYS = COLOR_KEYS.map((c) => c[0]);
  // Secciones que se pueden mover u ocultar (la portada va siempre primero).
  const SECTIONS = [
    ['servicios', 'Servicios'], ['enfoque', 'Nuestro enfoque'], ['equipo', 'Nuestro equipo'], ['grupos', 'Servicios especiales / grupos'],
    ['sedes', 'Sedes'], ['reservar', 'Reserva en línea'], ['insta', 'Redes sociales'], ['faq', 'Preguntas frecuentes'], ['contacto', 'Contacto'],
  ];
  const ALWAYS = ['reservar']; // no se puede ocultar: todos los botones «Reservar» llevan ahí
  const MODES = ['auto', 'light', 'dark'];

  const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hex = (c) => '#' + c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, p) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v * p + y[i] * (1 - p))); }; // p = parte de «a»
  function lum(h) {
    const c = rgb(h).map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  // Mismo tono y saturación con otra claridad (0–1): así el modo oscuro conserva el color
  function withL(h, L) {
    const [r, g, b] = rgb(h).map((x) => x / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l0 = (mx + mn) / 2, d = mx - mn;
    let hue = 0, sat = 0;
    if (d) { sat = d / (1 - Math.abs(2 * l0 - 1)); hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hue *= 60; if (hue < 0) hue += 360; }
    sat = Math.min(sat, 0.6);
    const c = (1 - Math.abs(2 * L - 1)) * sat, x = c * (1 - Math.abs(((hue / 60) % 2) - 1)), m = L - c / 2;
    const [a, bb, cc] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
    return hex([a + m, bb + m, cc + m].map((v) => v * 255));
  }
  const readableOn = (bg) => (contrast('#ffffff', bg) >= contrast('#171412', bg) ? '#ffffff' : '#171412');

  // Tema guardado → tema completo (acepta el formato anterior { palette: 'custom', accent, paper }).
  function normalize(theme) {
    const t = theme || {};
    const colors = {}, dark = {};
    for (const k of KEYS) { if (isHex(t.colors?.[k])) colors[k] = t.colors[k].toLowerCase(); if (isHex(t.dark?.[k])) dark[k] = t.dark[k].toLowerCase(); }
    let palette = PALETTES[t.palette] ? t.palette : 'rosa';
    if (t.palette === 'custom') { if (isHex(t.accent)) colors.accent ??= t.accent; if (isHex(t.paper)) colors.paper ??= t.paper; }
    return { palette, mode: MODES.includes(t.mode) ? t.mode : 'auto', colors, dark };
  }
  // Colores de base (sin cambios a mano) para un modo
  function base(t, which) {
    const p = PALETTES[t.palette];
    const L = { paper: p[1], paper2: p[2], card: p[3], ink: '#171412', ink2: '#4a433d', line: p[4], accent: p[5], soft: p[6], wa: '#1a7f45' };
    if (which === 'light') {
      const accent = t.colors.accent || L.accent;
      return { ...L, accent, accentInk: readableOn(accent), soft: t.colors.accent ? mix(accent, '#ffffff', 0.16) : L.soft,
        contactBg: t.colors.ink || L.ink, contactFg: t.colors.paper || L.paper };
    }
    const accent = t.dark.accent || mix(t.colors.accent || L.accent, '#ffffff', 0.55);
    const D = { paper: '#14110f', paper2: '#1c1815', card: '#211c19', ink: '#f3ece3', ink2: '#c3b8ab', line: '#3a322c',
      accent, accentInk: readableOn(accent), soft: mix(t.colors.accent || L.accent, '#14110f', 0.3), contactBg: '#1c1815', contactFg: '#f3ece3', wa: '#3ccf7a' };
    // Si eligieron colores propios para el modo claro, el modo oscuro usa esos mismos tonos (oscurecidos), no negro.
    const own = (k) => t.colors[k];
    if (own('paper')) { D.paper = withL(own('paper'), 0.11); D.paper2 = withL(own('paper2') || own('paper'), 0.14); D.contactBg = D.paper2; D.line = withL(own('paper'), 0.26); }
    if (own('paper2')) D.paper2 = withL(own('paper2'), 0.14);
    if (own('card') || own('paper')) D.card = withL(own('card') || own('paper'), 0.16);
    if (own('line')) D.line = withL(own('line'), 0.26);
    if (own('paper')) { D.ink = withL(own('paper'), 0.94); D.ink2 = withL(own('paper'), 0.78); D.contactFg = D.ink; }
    if (own('contactBg')) { D.contactBg = withL(own('contactBg'), 0.16); D.contactFg = D.ink; }
    if (own('soft')) D.soft = withL(own('soft'), 0.2);
    return D;
  }
  // Colores finales de un modo ('light' o 'dark'): base + cambios a mano
  function colors(theme, which = 'light') {
    const t = normalize(theme);
    const c = { ...base(t, which), ...(which === 'light' ? t.colors : t.dark) };
    // Si cambiaron el fondo de una tarjeta o el principal sin tocar el texto de encima, el texto se ajusta solo.
    const own = which === 'light' ? t.colors : t.dark;
    if (!own.accentInk) c.accentInk = readableOn(c.accent);
    if (!own.contactBg && which === 'light') c.contactBg = c.ink;
    if (!own.contactFg && which === 'light') c.contactFg = c.paper;
    if (!own.contactFg && which === 'dark' && own.contactBg) c.contactFg = readableOn(c.contactBg);
    return c;
  }
  const vars = (c) => `--paper: ${c.paper}; --paper-2: ${c.paper2}; --card: ${c.card}; --ink: ${c.ink}; --ink-2: ${c.ink2}; --line: ${c.line};`
    + ` --accent: ${c.accent}; --accent-ink: ${c.accentInk}; --accent-soft: ${c.soft};`
    + ` --contact-bg: ${c.contactBg}; --contact-fg: ${c.contactFg}; --contact-line: ${mix(c.contactFg, c.contactBg, 0.22)}; --contact-muted: ${mix(c.contactFg, c.contactBg, 0.72)};`
    + ` --wa: ${c.wa}; --wa-ink: ${readableOn(c.wa)};`;
  function css(theme) {
    const L = vars(colors(theme, 'light')), D = vars(colors(theme, 'dark'));
    return `:root { ${L} }\n@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${D} } }\n:root[data-theme="dark"] { ${D} }`;
  }
  function applyMode(mode) {
    const el = document.documentElement;
    if (mode === 'light' || mode === 'dark') el.dataset.theme = mode; else el.removeAttribute('data-theme');
  }
  function apply(theme) {
    let el = document.getElementById('faTheme');
    if (!el) { el = document.createElement('style'); el.id = 'faTheme'; document.head.appendChild(el); }
    el.textContent = css(theme);
    applyMode(normalize(theme).mode);
    return el.textContent;
  }
  // Orden completo: lo guardado primero, luego cualquier sección nueva que falte
  function order(layout) {
    const keys = SECTIONS.map((s) => s[0]);
    const saved = (layout?.order || []).filter((k) => keys.includes(k));
    return [...new Set([...saved, ...keys])];
  }
  const hidden = (layout) => (layout?.hidden || []).filter((k) => !ALWAYS.includes(k));

  window.FA_THEME = { PALETTES, COLOR_KEYS, KEYS, SECTIONS, ALWAYS, MODES, isHex, contrast, normalize, colors, css, apply, applyMode, order, hidden };
})();
