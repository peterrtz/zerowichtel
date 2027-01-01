// Menü in der Kopfzeile (2.16): „Auf dieser Seite“ mit den Abschnitten der Seite, darunter die festen Einträge aus
// index.html (Ansicht, Verschlüsselung). Ein aufklappbarer Bereich, kein modaler Dialog: Der Fokus bleibt frei, das Menü
// schließt mit Escape, per Klick daneben, beim Verlassen mit Tab, nach einem Sprung und beim Seitenwechsel.
// Abschnitte melden sich mit data-nav="schlüssel" an (navTarget); das Menü zeigt nur, was auf der Seite steht.
import { h, svg, openFold } from '../lib/dom.js';
import { t } from '../lib/i18n.js';

// Eigene Linien-Icons (24 × 24, Kontur), keine Fremdgrafiken
const P = {
  start: 'M4 11 12 4l8 7M6 9.5V20h12V9.5M10 20v-5h4v5',
  zugang: 'M14.5 9.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM13.2 12.7 20 19.5M17 16.5l2-2M15 14.5l1.5-1.5',
  zusage: 'M4 12.5 9.5 18 20 6.5',
  weg: 'M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 18h7a3.5 3.5 0 0 0 0-7H9a3 3 0 0 1 0-6h7',
  wichtel: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-1.5-3-5-3.5-5.5-1.5S9.5 7 12 7Zm0 0c1.5-3 5-3.5 5.5-1.5S14.5 7 12 7Z',
  wuensche: 'M6 4h12v16H6zM9 8.5h6M9 12h6M9 15.5h4',
  team: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5M16 4.5a3.3 3.3 0 0 1 0 6.4M18 14.8c2 .7 3.3 2.4 3.5 5.2',
  fragen: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.3 9.3a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.3-2.7 4M12 17.3v.2',
  album: 'M4 7h3.5L9 5h6l1.5 2H20v12H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  mixtape: 'M3 6h18v12H3zM7 18l1.5-3h7l1.5 3M8.5 11.5a1.5 1.5 0 1 0 0-.01M15.5 11.5a1.5 1.5 0 1 0 0-.01M10 11.5h4',
  infos: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v6M12 7.5v.2',
  email: 'M3 6h18v12H3zM3 7l9 6.5L21 7',
  schrott: 'M5 5h14v14H5zM9 9h.01M15 15h.01M15 9h.01M9 15h.01M12 12h.01',
  teilnehmende: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5M16 4.5a3.3 3.3 0 0 1 0 6.4M18 14.8c2 .7 3.3 2.4 3.5 5.2',
  analle: 'M4 10v4h3l6 4V6L7 10H4ZM16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11',
  gruppenlink: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1',
  ziehung: 'M4 7h3c4 0 6 10 10 10h3M17 14l3 3-3 3M4 17h3c1.5 0 2.7-1.4 3.7-3.2M13.3 10.2C14.3 8.4 15.5 7 17 7h3M17 4l3 3-3 3',
  checkliste: 'M9 5h10M9 12h10M9 19h10M4 5l1 1 2-2M4 12l1 1 2-2M4 19l1 1 2-2',
  bearbeiten: 'M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4',
  loeschen: 'M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  oben: 'M12 19V5M5 12l7-7 7 7',
  post: 'M3 6h18v12H3zM3 7l9 6.5L21 7M16 3.5v3M14.5 5h3',
  nachricht: 'M4 10v4h3l6 4V6L7 10H4ZM16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11',
};

const LABELS = {
  start: 'Was jetzt?',
  zugang: 'Zugang sichern',
  zusage: 'Zusage',
  weg: 'Dein Weg',
  nachricht: 'Nachricht der Organisator:in',
  wichtel: 'Dein Wichtel',
  wuensche: 'Deine Wünsche',
  team: 'Dein Team',
  post: 'Wichtelpost',
  fragen: 'Rückfragen',
  album: 'Adventsalbum',
  mixtape: 'Wichtel-Mixtape',
  infos: 'Eckdaten',
  details: 'Details zur Runde',
  email: 'E-Mail',
  schrott: 'Schrottwichtel-Würfel',
  teilnehmende: 'Teilnehmende',
  gruppenlink: 'Gruppenlink',
  analle: 'Nachricht an alle',
  ziehung: 'Ziehung',
  checkliste: 'Checkliste',
  bearbeiten: 'Runde bearbeiten',
  loeschen: 'Runde löschen',
};

const icon = (key) => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
  svg('path', { d: P[key] ?? P.infos }));

/** Abschnitt fürs Menü anmelden. */
export function navTarget(el, key) {
  if (el && el.dataset && key) el.dataset.nav = key;
  return el;
}

const $ = (id) => document.getElementById(id);
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
let targets = [];     // Abschnitte der aktuellen Seite
let lastJump = null;  // zuletzt angesprungener Abschnitt
// Zahlen am Menü (z. B. neue Fotos im Adventsalbum): Schlüssel → { n, text }
const badges = new Map();

/** Zahl an einem Menüpunkt setzen (0 = ausblenden); text = vollständige Beschreibung für Screenreader. */
export function setNavBadge(key, n, text = '') {
  if (n > 0) badges.set(key, { n, text });
  else badges.delete(key);
  applyBadges();
}

const capped = (n) => (n ? String(Math.min(n, 99)) : '');

function applyBadges() {
  let total = 0;
  const news = [];
  for (const btn of document.querySelectorAll('#section-nav .nav-item[data-key]')) {
    const b = badges.get(btn.dataset.key);
    const name = b ? `${btn.dataset.label}, ${b.text}` : btn.dataset.label;
    btn.querySelector('.nav-badge').textContent = capped(b?.n);
    btn.setAttribute('aria-label', name);
    if (!b) continue;
    total += b.n;
    news.push(name);
  }
  const toggle = $('menu-toggle');
  if (!toggle) return;
  $('menu-badge').textContent = capped(total);
  // Ohne Neues ist der sichtbare Text der Name; sonst steht dabei, was neu ist und wo
  if (total) toggle.setAttribute('aria-label', `${t('Menü')}: ${news.join('; ')}`);
  else toggle.removeAttribute('aria-label');
}

export function removeSectionNav() {
  badges.clear();
  targets = [];
  lastJump = null;
  $('section-nav')?.remove();
  applyBadges();
}

// ---------- Auf- und zuklappen ----------

const isOpen = () => $('menu-toggle')?.getAttribute('aria-expanded') === 'true';

function setOpen(open) {
  const panel = $('main-menu');
  if (!panel || open === isOpen()) return;
  panel.hidden = !open;
  $('menu-toggle').setAttribute('aria-expanded', String(open));
  if (!open) return;
  panel.scrollTop = 0;
  markCurrent();
}

export const closeMenu = () => setOpen(false);

/** Einmal beim Start: Menüknopf anschließen und die Höhe der Kopfzeile für scroll-padding-top messen. */
export function initMenu() {
  const bar = $('topbar');
  const toggle = $('menu-toggle');
  const panel = $('main-menu');
  if (!bar || !toggle || !panel) return;
  toggle.addEventListener('click', () => setOpen(!isOpen()));
  // Der Erklärungs-Dialog öffnet sich aus dem Menü und gibt den Fokus dorthin zurück – solange bleibt es offen
  const inside = (el) => toggle.contains(el) || panel.contains(el) || !!el.closest?.('dialog');
  document.addEventListener('click', (ev) => { if (isOpen() && !inside(ev.target)) closeMenu(); });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !isOpen() || document.querySelector('dialog[open]')) return;
    closeMenu();
    toggle.focus();
  });
  // Die Seite bleibt hinter dem offenen Menü scrollbar (und ein Sprung läuft vielleicht noch): Markierung mitführen
  document.addEventListener('scroll', () => { if (isOpen()) markCurrent(); }, { passive: true });
  // Mit Tab aus dem Menü hinaus: schließen, sonst läge das fokussierte Element darunter
  panel.addEventListener('focusout', (ev) => { if (ev.relatedTarget && !inside(ev.relatedTarget)) closeMenu(); });
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => document.documentElement.style.setProperty('--topbar-h', `${Math.ceil(bar.offsetHeight)}px`)).observe(bar);
  }
}

// ---------- Abschnitte ----------

function jump(el) {
  lastJump = el;
  openFold(el);
  for (let d = el.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
  el.setAttribute('tabindex', '-1');
  el.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  el.focus({ preventScroll: true });
}

/** Abschnitt markieren, der gerade unter der Kopfzeile steht. */
function markCurrent() {
  const line = Math.max(0, $('topbar').getBoundingClientRect().bottom) + 40;
  const top = (el) => el.getBoundingClientRect().top;
  // Am Seitenende rückt ein Abschnitt nicht bis nach oben – dann gilt der angesprungene, solange er zu sehen ist
  const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const current = atEnd && lastJump?.isConnected && top(lastJump) >= 0 && top(lastJump) < window.innerHeight
    ? lastJump : targets.filter((el) => top(el) <= line).at(-1);
  for (const btn of document.querySelectorAll('#section-nav .nav-item[data-key]')) {
    if (current && btn.dataset.key === current.dataset.nav) btn.setAttribute('aria-current', 'true');
    else btn.removeAttribute('aria-current');
  }
}

/** „Auf dieser Seite“ für die angemeldeten Abschnitte in root bauen (ab 2 Abschnitten). */
export function sectionNav(root) {
  removeSectionNav();
  const found = [...root.querySelectorAll('[data-nav]')].filter((el) => LABELS[el.dataset.nav]);
  const panel = $('main-menu');
  if (!panel || found.length < 2) return null;
  targets = found;

  // Knöpfe statt Links: das Fragment der Seite enthält Schlüssel und soll nicht in Linkzielen stehen.
  // Beschriftung per CSS aus data-text: kein doppelter Seitentext (Suche, Vorlesen), der Name kommt aus aria-label.
  const item = (key, label, props, onClick) => {
    const b = h('button', { type: 'button', class: 'nav-item', 'aria-label': label, ...props },
      icon(key), h('span', { class: 'nav-label', 'data-text': label, 'aria-hidden': 'true' }), h('span', { class: 'nav-badge', 'aria-hidden': 'true' }));
    b.addEventListener('click', () => { closeMenu(); onClick(); });
    return b;
  };
  const items = targets.map((el) => {
    const key = el.dataset.nav;
    const label = t(LABELS[key]);
    return item(key, label, { 'data-key': key, 'data-label': label }, () => jump(el));
  });
  const top = item('oben', t('Nach oben'), {}, () => {
    lastJump = null;
    window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
    const head = document.querySelector('main h1');
    head?.setAttribute('tabindex', '-1');
    head?.focus({ preventScroll: true });
  });
  const nav = h('nav', { id: 'section-nav', class: 'menu-group', 'aria-labelledby': 'menu-nav-title' },
    h('p', { class: 'menu-title', id: 'menu-nav-title' }, t('Auf dieser Seite')),
    h('div', { class: 'nav-list' }, items, top));
  panel.prepend(nav);
  applyBadges();
  if (isOpen()) markCurrent();
  return nav;
}
