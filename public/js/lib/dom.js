// ZeroWichtel – DOM-Hilfen. Es gibt bewusst kein innerHTML im ganzen Projekt:
// Text gelangt ausschließlich über textContent bzw. Textknoten ins Dokument.

import { t } from './i18n.js';

const PROP_KEYS = new Set(['value', 'checked', 'selected', 'indeterminate']);
// Erlaubt: https, mailto, sms, Fragment und relative Pfade – aber keine protokollrelativen URLs (//fremd.example).
const SAFE_URL = /^(https:|mailto:|sms:|#|\/(?!\/))/i;
// Blob-URLs nur aus der eigenen Herkunft (2.13: entschlüsselte Fotos, PDF-Download) – die erzeugt nur die App selbst
const ownBlob = (v) => typeof location !== 'undefined' && String(v).startsWith(`blob:${location.origin}/`);

/** Gerät bittet um weniger Bewegung. */
export const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) {
    children.unshift(props);
    props = null;
  }
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = Array.isArray(v) ? v.filter(Boolean).join(' ') : v;
    else if (k === 'text') el.textContent = String(v);
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (PROP_KEYS.has(k)) el[k] = v;
    else if (/^on/i.test(k)) throw new Error('Inline-Handler sind nicht erlaubt');
    else if ((k === 'href' || k === 'src' || k === 'action') && !SAFE_URL.test(String(v)) && !(k !== 'action' && ownBlob(v))) throw new Error(`Unsichere URL in ${k}`);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** Wie Element.append, ignoriert aber null/undefined/false (natives append schreibt sonst „null“). */
export function add(el, ...children) {
  return append(el, children);
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of children.flat(Infinity)) if (c) el.appendChild(c);
  return el;
}

// ---------- Meldungen ----------

// Seit 2.15 steht eine Rückmeldung dort, wo geklickt wurde: als Zeile direkt unter dem Knopf. Sie bleibt bis zur nächsten
// Aktion stehen und verdeckt nichts. Schwebende Meldungen gibt es nur noch für Ereignisse ohne Knopf auf der Seite.
//
// Schwebend: Hinweise höflich angesagt, 7 s sichtbar, pausieren bei Maus oder Fokus; Fehler sofort angesagt (role=alert)
// und bleiben stehen, bis man sie schließt (WCAG 2.2.1, 4.1.3).

/** Wiedererkennbarer Schlüssel für ein Bedienelement, damit es nach dem Neuzeichnen wiedergefunden wird. */
function elementKey(el) {
  const row = el.closest('li')?.querySelector('.person-name')?.textContent ?? '';
  const input = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';
  return [el.tagName, el.type || '', el.getAttribute('aria-label') || '', el.getAttribute('placeholder') || '',
    (input ? el.labels?.[0]?.textContent ?? '' : el.textContent).trim().slice(0, 60), row].join('|');
}
const cardTitle = (el) => el.closest('.card')?.querySelector('h2, summary')?.textContent.trim() ?? '';
const CONTROLS = 'button, a, input, textarea, select, summary';

/** Merkt sich ein Bedienelement samt Karte und Abschnitt (mehrere Karten haben z. B. einen Knopf „Speichern“). */
export function describeControl(el) {
  return { key: elementKey(el), title: cardTitle(el), nav: el.closest('[data-nav]')?.dataset.nav ?? '' };
}

/** Findet das gemerkte Element wieder; strict: nur in derselben Karte bzw. demselben Abschnitt. */
export function findControl(ref, root = document, strict = false) {
  const same = [...root.querySelectorAll(CONTROLS)].filter((el) => elementKey(el) === ref.key);
  const inCard = same.find((el) => cardTitle(el) === ref.title && (el.closest('[data-nav]')?.dataset.nav ?? '') === ref.nav)
    ?? same.find((el) => ref.nav && el.closest('[data-nav]')?.dataset.nav === ref.nav)
    ?? same.find((el) => ref.title && cardTitle(el) === ref.title);
  return inCard ?? (strict ? null : same[0] ?? null);
}

/** Klappt den eingeklappten Bereich eines Abschnitts auf (Sprungmenü, „Frage an die Organisator:in“). */
export function openFold(el) {
  const d = el?.matches?.('details') ? el : el?.querySelector?.('details.card-fold');
  if (d) d.open = true;
}

// Zählt Seitenwechsel: Eine Antwort, die erst nach dem Wechsel eintrifft, gehört nicht auf die neue Seite – sonst stünde
// „Wünsche gespeichert.“ aus Runde A unter dem gleichnamigen Knopf von Runde B.
let pageCount = 0;
export const currentPage = () => pageCount;
export function pageChanged() {
  pageCount++;
  active = null;
}

// Auch Häkchen, Auswahlfelder und Formularknöpfe merken sich, auf welcher Seite sie benutzt wurden (toast mit at)
if (typeof document !== 'undefined') {
  const mark = (el) => { if (el) el.actionPage = pageCount; };
  document.addEventListener('change', (ev) => mark(ev.target), true);
  document.addEventListener('click', (ev) => mark(ev.target.closest?.('button')), true);
  document.addEventListener('submit', (ev) => mark(ev.submitter ?? ev.target.querySelector('button')), true);
}

const running = [];     // Seitenzähler der laufenden Aktionen
let active = null;    // Knopf, dessen Aktion gerade läuft
let lastNote = null;  // letzte Rückmeldung – muss ein Neuzeichnen der Seite überleben
const NOTE_ROWS = '.form-actions, .share-bar, .inline-form, .rsvp, .msg-compose, .calendar-row, .add-person, .ex-add, .person-actions, .team-choice, label, p';
const NOTE_KEEP_MS = 15000;
const NOTE_NAV_MS = 1500;

/** Stelle für die Rückmeldung: hinter der Knopfzeile; in zugeklappten Bereichen dahinter, sonst wäre sie unsichtbar. */
function noteAnchor(el) {
  let anchor = el.closest(NOTE_ROWS) ?? el;
  for (let d = el.closest('details'); d; d = d.parentElement?.closest('details')) {
    if (!d.open && !d.querySelector('summary')?.contains(el)) anchor = d;
  }
  return anchor;
}

/** Ersatz, wenn es den Knopf nicht mehr gibt (z. B. nach „Festlegen“): unter der Überschrift derselben Karte. */
function noteFallback(ref) {
  const section = (ref.nav && document.querySelector(`[data-nav="${ref.nav}"]`))
    || (ref.title && [...document.querySelectorAll('.card')].find((c) => cardTitle(c) === ref.title));
  if (!section) return null;
  const head = section.querySelector('h2, summary');
  const fold = head?.closest('details');
  if (!fold) return head;
  return fold.open ? fold.querySelector('summary') : fold;
}

/** Rückmeldung als Zeile im Seitenfluss. */
export function noteLine(message, kind = 'ok', role = null) {
  return h('p', { class: ['action-note', `action-note-${kind}`], role },
    h('span', { class: 'action-note-icon', 'aria-hidden': 'true' }, kind === 'error' ? '!' : kind === 'ok' ? '✓' : 'i'), h('span', null, message));
}

function placeNote(anchor, { message, kind, ref }, fresh) {
  const el = noteLine(message, kind, fresh && kind === 'error' ? 'alert' : null);
  el.noteKey = ref.key;
  anchor.after(el);
  return el;
}

/**
 * Vorlesen lassen, ohne den Fokus zu bewegen. Eine frisch eingefügte role=status wird oft nicht angesagt, die dauerhafte
 * Ansage-Region schon.
 */
export function announce(message) {
  const live = document.getElementById('announcer');
  if (!live) return;
  live.textContent = '';
  setTimeout(() => { live.textContent = message; }, 50);
}

/** Vor einer neuen Aktion: alte Bestätigungen weg; ein Fehler bleibt, bis derselbe Knopf wieder benutzt wird. */
function clearNotes(ref) {
  for (const el of document.querySelectorAll('.action-note')) {
    if (!el.classList.contains('action-note-error') || el.noteKey === ref.key) el.remove();
  }
  lastNote = null;
}

function note(message, kind, el) {
  const ref = el.isConnected ? describeControl(el) : el.controlRef;
  if (!ref) return false;
  const target = el.isConnected ? el : findControl(ref, document, true);
  const anchor = target ? noteAnchor(target) : noteFallback(ref);
  if (!anchor) return false;
  clearNotes(ref);
  lastNote = { message, kind, ref, at: Date.now() };
  lastNote.el = placeNote(anchor, lastNote, true);
  if (kind !== 'error') announce(message); // Fehler: role=alert an der Meldung selbst
  return true;
}

/**
 * Nach dem Neuzeichnen (common.mount): Rückmeldung wieder an ihre Stelle setzen. Hat die Aktion auf eine andere Seite
 * geführt, erscheint sie dort schwebend.
 */
export function restoreNote(navigated) {
  const n = lastNote;
  lastNote = null;
  if (!n || Date.now() - n.at > (navigated ? NOTE_NAV_MS : NOTE_KEEP_MS)) return;
  const target = navigated ? null : findControl(n.ref, document, true);
  const anchor = target ? noteAnchor(target) : navigated ? null : noteFallback(n.ref);
  if (anchor) placeNote(anchor, n, false);
  else toast(n.message, n.kind, null);
}

let toastRoot = null;
let alertRoot = null;
const TOAST_MS = 7000;

function regions() {
  if (!toastRoot) {
    const wrap = h('div', { class: 'toasts' });
    toastRoot = h('div', { class: 'toast-stack', role: 'status', 'aria-live': 'polite' });
    alertRoot = h('div', { class: 'toast-stack', role: 'alert', 'aria-live': 'assertive' });
    wrap.append(alertRoot, toastRoot);
    document.body.appendChild(wrap);
  }
}

/**
 * Rückmeldung geben. at = Bedienelement, zu dem sie gehört; ohne Angabe der Knopf, dessen Aktion gerade läuft
 * (actionButton). null oder kein laufender Knopf: schwebende Meldung.
 */
export function toast(message, kind = 'info', at = undefined) {
  if (at?.actionPage !== undefined && at.actionPage !== pageCount) return;
  // Ohne Ziel und mit einer noch laufenden Aktion der vorigen Seite ist unklar, wem die Meldung gehört: nie an einen Knopf
  // hängen; eine Bestätigung im Zweifel weglassen, einen Fehler im Zweifel zeigen
  const unclear = at === undefined && running.some((n) => n !== pageCount);
  if (unclear && !active && kind !== 'error') return;
  const target = at === undefined ? active : at;
  if (target && !unclear && note(message, kind, target)) return;
  regions();
  const isError = kind === 'error';
  const close = h('button', { type: 'button', class: 'toast-close', 'aria-label': t('Meldung schließen') }, '✕');
  const el = h('div', { class: ['toast', `toast-${kind}`] }, h('span', { class: 'toast-text' }, message), close);
  const stack = isError ? alertRoot : toastRoot;
  // Hinweise lösen einander ab, Fehler bleiben zu zweit stehen
  while (stack.children.length >= (isError ? 2 : 1)) stack.firstChild.remove();
  stack.appendChild(el);
  const remove = () => { el.classList.add('toast-out'); setTimeout(() => el.remove(), 300); };
  close.addEventListener('click', remove);
  if (isError) return;
  let timer = setTimeout(remove, TOAST_MS);
  const pause = () => clearTimeout(timer);
  const resume = () => { clearTimeout(timer); timer = setTimeout(remove, TOAST_MS); };
  el.addEventListener('mouseenter', pause);
  el.addEventListener('mouseleave', resume);
  el.addEventListener('focusin', pause);
  el.addEventListener('focusout', resume);
}

/** Schließt offene Fehlermeldungen (z. B. beim Seitenwechsel). */
export function clearAlerts() {
  if (alertRoot) alertRoot.replaceChildren();
}

const NOTICE_ICON = {
  ok: 'M7 12.3l3.4 3.4L17 9',
  warn: 'M12 6.5v7M12 17.3v.1',
  error: 'M12 6.5v7M12 17.3v.1',
};

/** Hinweisfläche: Farbe der Fläche, Symbol und Wort sagen dasselbe; der Text bleibt in Textfarbe (2.17). */
export function noticeBox(kind, content, props = {}) {
  const d = NOTICE_ICON[kind];
  return h('div', { class: `notice notice-${kind}`, ...props },
    d ? svg('svg', { class: 'notice-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
      svg('circle', { cx: 12, cy: 12, r: 11, fill: 'currentColor' }), svg('path', { class: 'notice-sign', d })) : null,
    h('div', { class: 'notice-body' }, content));
}

export function errorBox(err) {
  return noticeBox('error', err?.message || String(err), { role: 'alert' });
}

/** Button, der während einer asynchronen Aktion gesperrt ist; Rückmeldung und Fehler erscheinen direkt darunter. */
export function actionButton(label, fn, { cls = 'btn', title } = {}) {
  const b = h('button', { type: 'button', class: cls, title }, label);
  b.addEventListener('click', async () => {
    if (b.disabled) return;
    // Der Knopf kann während der Aktion verschwinden (Neuzeichnen) – vorher merken, wo er war
    b.controlRef = describeControl(b);
    clearNotes(b.controlRef);
    b.actionPage = pageCount;
    running.push(b.actionPage);
    active = b;
    b.disabled = true;
    b.setAttribute('aria-busy', 'true');
    try {
      await fn(b);
    } catch (e) {
      toast(e?.message || String(e), 'error', b);
    } finally {
      if (active === b) active = null;
      running.splice(running.indexOf(b.actionPage), 1);
      // Nur ein Teil der Karte wurde neu gezeichnet: Rückmeldung nachsetzen. Steht die Ladeanzeige, macht das common.mount.
      if (lastNote && b.actionPage === pageCount && !lastNote.el.isConnected && !document.querySelector('.loading')) restoreNote(false);
      b.disabled = false;
      b.removeAttribute('aria-busy');
    }
  });
  return b;
}

export function field(label, input, hint) {
  const id = input.id || `f-${Math.random().toString(36).slice(2, 9)}`;
  input.id = id;
  const hintEl = hint ? h('p', { class: 'hint', id: `${id}-hint` }, hint) : null;
  if (hintEl) input.setAttribute('aria-describedby', `${id}-hint`);
  return h('div', { class: 'field' },
    // Pflichtfeld: Sternchen sichtbar; Screenreader erfahren es über das required-Attribut
    h('label', { for: id }, label, input.required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null),
    input,
    hintEl,
  );
}

/**
 * Markiert Felder als fehlerhaft, verknüpft die Meldung (aria-describedby) und setzt den Fokus aufs erste Feld.
 * @param {HTMLElement[]} inputs
 * @param {HTMLElement} messageEl Element mit id
 */
export function markInvalid(inputs, messageEl) {
  inputs.forEach((el, i) => {
    el.setAttribute('aria-invalid', 'true');
    const ids = new Set((el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
    ids.add(messageEl.id);
    el.setAttribute('aria-describedby', [...ids].join(' '));
    const clearMark = () => {
      el.removeAttribute('aria-invalid');
      el.setAttribute('aria-describedby', [...ids].filter((x) => x !== messageEl.id).join(' '));
      el.removeEventListener('input', clearMark);
    };
    el.addEventListener('input', clearMark);
    if (i === 0) el.focus();
  });
}
