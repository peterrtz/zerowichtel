// Geschenkpapier, Päckchen und Auspacken (2.17). Farben und Maße: app.css, Abschnitt 2.17.
import { h, svg, field, reducedMotion } from '../lib/dom.js';
import { t } from '../lib/i18n.js';
import { NEUTRAL, TILE, paperCells } from '../lib/pattern.js';
import { OCCASIONS, occasion } from '../lib/occasions.js';

const COLS = 12;
const ROWS = 10;

/** Bogen Geschenkpapier, füllt das umgebende Element. code null = unbedruckt. Reiner Schmuck, darum stumm. */
export function wrapPaper(code, cols = COLS, rows = ROWS) {
  const ground = [];
  const lines = [];
  for (const c of paperCells(code, cols, rows)) {
    const at = (el) => {
      el.dataset.x = c.x;
      el.dataset.y = c.y;
      el.style.transformBox = 'view-box';
      el.style.transformOrigin = `${(c.x + 0.5) * TILE}px ${(c.y + 0.5) * TILE}px`;
      return el;
    };
    // Etwas größer als die Kachel, damit keine Haarlinien zwischen den Feldern stehen
    ground.push(at(svg('rect', { class: 'bg', x: c.x * TILE - 0.4, y: c.y * TILE - 0.4, width: TILE + 0.8, height: TILE + 0.8 })));
    if (c.d) {
      lines.push(at(svg('g', { class: 'ln' }, svg('path', {
        d: c.d,
        transform: `translate(${(c.x + (c.flipX ? 1 : 0)) * TILE} ${(c.y + (c.flipY ? 1 : 0)) * TILE}) scale(${c.flipX ? -1 : 1} ${c.flipY ? -1 : 1})`,
      }))));
    }
  }
  return svg('svg', { class: 'wrap', viewBox: `0 0 ${cols * TILE} ${rows * TILE}`, preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true', focusable: 'false' }, ground, lines);
}

const WAX = (() => {
  const p = [];
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const r = 42 + 2.1 * Math.sin(3 * a + 0.6) + 1.5 * Math.sin(7 * a) + 0.8 * Math.cos(11 * a);
    p.push(`${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${p.join('L')}Z`;
})();

/** Siegel mit dem Zeichen des Anlasses; ohne Anlass der Würfel. */
export function seal(occ = occasion()) {
  const sign = occ ? OCCASIONS[occ].seal : null;
  return svg('svg', { class: 'seal', viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' },
    svg('path', { class: 'seal-wax', d: WAX }),
    svg('circle', { class: 'seal-ring', cx: 50, cy: 50, r: 33 }),
    sign
      ? svg('path', { class: 'seal-sign', d: sign })
      : [svg('rect', { class: 'seal-die', x: 33, y: 33, width: 34, height: 34, rx: 9 }), [42, 50, 58].map((c) => svg('circle', { class: 'seal-dot', cx: c, cy: c, r: 3.5 }))]);
}

/** Päckchen mit Band, Siegel und „Nur für …“. */
export function parcel(code, name) {
  return h('span', { class: 'parcel' }, wrapPaper(code), h('span', { class: 'parcel-ribbon' }),
    h('span', { class: 'parcel-band' }, h('small', null, t('Nur für')), h('b', null, name)), seal());
}

/** Streifen für die Startseite: neutrales Papier, Band und Siegel. */
export function heroStrip() {
  return h('div', { class: 'hero-strip', 'aria-hidden': 'true' }, wrapPaper(NEUTRAL, 16, 6), h('span', { class: 'tape' }), h('span', { class: 'parcel-ribbon' }), seal());
}

export const paperStrip = (code, cls = 'paper-strip') => h('div', { class: cls, 'aria-hidden': 'true' }, wrapPaper(code, COLS, 4));

/** Auswahl des Anlasses mit Papiermuster: { el, select, set(occ) }. */
export function occasionField(occ, hint) {
  const preview = occasionPreview(occ);
  const select = h('select', null, Object.entries(OCCASIONS).map(([v, o]) => h('option', { value: v, selected: v === occ }, t(o.label))));
  select.addEventListener('change', () => preview.set(select.value));
  const el = field(t('Anlass'), select, hint);
  select.after(preview.el);
  return { el, select, set: (v) => { select.value = v; preview.set(v); } };
}

/** Streifen Papier mit Band und Siegel; set(occ) wechselt Farben und Zeichen. */
function occasionPreview(occ) {
  const el = h('div', { class: 'occasion-preview', 'aria-hidden': 'true' });
  const set = (v) => {
    el.dataset.occasion = v;
    el.replaceChildren(wrapPaper(NEUTRAL, COLS, 4), h('span', { class: 'tape' }), h('span', { class: 'parcel-ribbon' }), seal(v));
  };
  set(occ);
  return { el, set };
}

/** Kleine Päckchen mit neutralem Papier: Die Verwaltung kennt die Schlüssel der anderen nicht. */
export function parcels(n) {
  return h('ul', { class: 'parcels', 'aria-hidden': 'true' }, Array.from({ length: Math.min(n, 24) }, () => h('li', null, wrapPaper(NEUTRAL, 4, 4))));
}

/** Papier bekommt sein Muster (Einladung gerade angenommen). */
export function printPaper(root) {
  if (reducedMotion()) return;
  for (const el of root.querySelectorAll('.wrap .ln')) {
    const d = Math.hypot(el.dataset.x - (COLS - 1) / 2, el.dataset.y - (ROWS - 1) / 2) / 7.2;
    el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: d * 420, fill: 'backwards', easing: 'ease-out' });
  }
}

// ---------- Name: so groß wie möglich, ohne ein Wort zu trennen

const MAX = 88;
const MIN = 28; // „Nussknackerinnen“ auf 320 px

function fitName(name) {
  const band = name.closest('.reveal-band');
  const cs = getComputedStyle(band);
  const room = band.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2;
  if (!(room > 0)) return;
  const probe = h('span', { class: 'reveal-name', 'aria-hidden': 'true' });
  Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'nowrap', fontSize: '100px' });
  band.append(probe);
  let widest = 1;
  for (const w of name.textContent.match(/[^\s-]+-*|-+/g) ?? []) {
    probe.textContent = w;
    widest = Math.max(widest, probe.getBoundingClientRect().width);
  }
  probe.remove();
  name.style.fontSize = `${Math.max(MIN, Math.min(MAX, Math.floor((room / widest) * 100)))}px`;
}

/** Ausgepackte Karte: Papierstreifen, Name, darunter alles Weitere. kicker z. B. „Du beschenkst“. */
export function revealedCard({ code, kicker, name, facts }, rest) {
  const nameEl = h('span', { class: 'reveal-name' }, name);
  const band = h('div', { class: 'reveal-band' },
    h('h2', { class: 'reveal-head', tabindex: '-1' }, kicker, ' ', nameEl),
    h('p', null, facts));
  if (typeof ResizeObserver === 'function') {
    let last = 0;
    new ResizeObserver(() => {
      if (band.clientWidth === last) return;
      last = band.clientWidth;
      fitName(nameEl);
    }).observe(band);
    document.fonts?.ready.then(() => { if (band.isConnected) fitName(nameEl); });
  }
  return h('div', { class: 'reveal' }, paperStrip(code, 'reveal-strip'), band, h('div', { class: 'reveal-rest' }, rest));
}

// ---------- Auspacken: Kacheln klappen vom Tipppunkt aus weg, zusammen 600 ms

const SPREAD = 320;
const FLIP = 280;

/** source = Päckchen, das gerade ersetzt wurde (Maße vorher gemessen), über host legen und wegklappen lassen. */
export function unwrapAnimation(host, source, rect, point) {
  if (reducedMotion() || typeof source.animate !== 'function' || window.matchMedia?.('(forced-colors: active)').matches) return;
  const layer = h('div', { class: 'unwrap-layer', 'aria-hidden': 'true' }, source);
  source.style.width = `${rect.width}px`;
  source.style.height = `${rect.height}px`;
  host.append(layer);
  const unit = Math.max(rect.width / COLS, rect.height / ROWS);
  const ox = rect.width / 2 - (COLS / 2) * unit;
  const oy = rect.height / 2 - (ROWS / 2) * unit;
  const cells = [...source.querySelectorAll('.wrap [data-x]')].map((el) => {
    const x = Number(el.dataset.x);
    const y = Number(el.dataset.y);
    return { el, odd: (x + y) % 2 === 1, d: Math.hypot(ox + (x + 0.5) * unit - point.x, oy + (y + 0.5) * unit - point.y) };
  });
  const far = Math.max(...cells.map((c) => c.d));
  const all = cells.map(({ el, odd, d }) => el.animate([
    { transform: 'none', opacity: 1 },
    { transform: 'scale(.9) rotate(3deg)', opacity: 1, offset: 0.25 },
    { transform: odd ? 'scale(0, .9) rotate(12deg)' : 'scale(.9, 0) rotate(-12deg)', opacity: 0.3 },
  ], { duration: FLIP, delay: (d / far) * SPREAD, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'both' }));
  const fly = (sel, frames, duration, delay = 0) => {
    const el = source.querySelector(sel);
    if (el) all.push(el.animate(frames, { duration, delay, easing: 'cubic-bezier(.4,0,.9,.5)', fill: 'both' }));
  };
  fly('.seal', [{ transform: 'none', opacity: 1 }, { transform: 'scale(1.18) rotate(-8deg)', opacity: 1, offset: 0.35 }, { transform: 'scale(.5) rotate(18deg)', opacity: 0 }], 300);
  fly('.parcel-ribbon', [{ transform: 'none' }, { transform: 'translateY(-105%)' }], 340, 90);
  fly('.parcel-band', [{ transform: 'none' }, { transform: 'translateX(-105%)' }], 340, 120);
  const end = () => layer.remove();
  Promise.all(all.map((a) => a.finished)).then(end, end);
  setTimeout(end, 1000); // falls der Browser Animationen im Hintergrund anhält
}
