// Colores y orden de secciones del sitio. Se eligen en el panel (Sitio web → Diseño).
// Lo usan el sitio y el panel: FA_THEME.css(theme) devuelve el CSS de la paleta elegida.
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
  // Secciones que se pueden mover u ocultar (la portada va siempre primero).
  const SECTIONS = [
    ['servicios', 'Servicios'], ['enfoque', 'Nuestro enfoque'], ['equipo', 'Nuestro equipo'], ['grupos', 'Servicios especiales / grupos'],
    ['sedes', 'Sedes'], ['reservar', 'Reserva en línea'], ['insta', 'Redes sociales'], ['faq', 'Preguntas frecuentes'], ['contacto', 'Contacto'],
  ];
  const ALWAYS = ['reservar']; // no se puede ocultar: todos los botones «Reservar» llevan ahí

  const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));
  function lum(hex) {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

  // Colores finales de un tema guardado ({ palette, accent, paper })
  function colors(theme) {
    const t = theme || {};
    if (t.palette === 'custom' && isHex(t.accent) && isHex(t.paper)) {
      const a = t.accent, p = t.paper;
      return { paper: p, paper2: `color-mix(in srgb, ${p} 93%, #171412)`, card: `color-mix(in srgb, ${p} 35%, #ffffff)`, line: `color-mix(in srgb, ${p} 84%, #171412)`, accent: a, soft: `color-mix(in srgb, ${a} 16%, #ffffff)` };
    }
    const p = PALETTES[t.palette] || PALETTES.rosa;
    return { paper: p[1], paper2: p[2], card: p[3], line: p[4], accent: p[5], soft: p[6] };
  }
  function css(theme) {
    const c = colors(theme);
    const accentInk = contrast('#ffffff', c.accent) >= 4.5 ? '#ffffff' : '#171412';
    const dark = `--accent: color-mix(in srgb, ${c.accent} 55%, #ffffff); --accent-ink: #14110f; --accent-soft: color-mix(in srgb, ${c.accent} 30%, #14110f);`;
    return `:root { --paper: ${c.paper}; --paper-2: ${c.paper2}; --card: ${c.card}; --line: ${c.line}; --accent: ${c.accent}; --accent-ink: ${accentInk}; --accent-soft: ${c.soft}; }\n`
      + `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${dark} } }\n:root[data-theme="dark"] { ${dark} }`;
  }
  function apply(theme) {
    let el = document.getElementById('faTheme');
    if (!el) { el = document.createElement('style'); el.id = 'faTheme'; document.head.appendChild(el); }
    el.textContent = css(theme);
    return el.textContent;
  }
  // Orden completo: lo guardado primero, luego cualquier sección nueva que falte
  function order(layout) {
    const keys = SECTIONS.map((s) => s[0]);
    const saved = (layout?.order || []).filter((k) => keys.includes(k));
    return [...new Set([...saved, ...keys])];
  }
  const hidden = (layout) => (layout?.hidden || []).filter((k) => !ALWAYS.includes(k));

  window.FA_THEME = { PALETTES, SECTIONS, ALWAYS, isHex, contrast, colors, css, apply, order, hidden };
})();
