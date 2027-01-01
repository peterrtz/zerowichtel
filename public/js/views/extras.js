// Kleine Extras rund ums Wichteln: Countdown mit Adventstürchen und Schnee, Enthüllungsmoment, Ideen-Würfel.
// Alles läuft nur im Browser; nichts davon erreicht den Server.

import { h, add, clear } from '../lib/dom.js';
import { t, tn } from '../lib/i18n.js';
import { calendarDaysUntil, formatDate, euro } from '../lib/dates.js';
import { rollIdeaItem, adventTip, loadIdeas, AGE_GROUPS } from '../lib/ideas.js';
import { offerSnow, withdrawSnow, reducedMotion } from '../lib/snow.js';

// ---------- Countdown

/** Countdown bis zum Wichteldatum als Zeile unter dem Titel; im Advent darunter ein Türchen mit Tipp. Danach: null. */
export function countdownLine(round, now = new Date()) {
  const days = calendarDaysUntil(round.eventDate, now.getTime());
  if (days < 0) {
    withdrawSnow();
    return null;
  }
  const wichteln = round.mode === 'wichteln';
  const text = days === 0
    ? (wichteln ? t('Heute ist Bescherung.') : t('Heute ist Spieleabend.'))
    : wichteln
      ? tn(days, 'Noch {n} Tag bis zur Bescherung.', 'Noch {n} Tage bis zur Bescherung.')
      : tn(days, 'Noch {n} Tag bis zum Spieleabend.', 'Noch {n} Tage bis zum Spieleabend.');
  const advent = now.getMonth() === 11 && now.getDate() <= 24 ? now.getDate() : null;
  offerSnow();
  return h('div', { class: 'countdown' },
    h('p', { class: 'countdown-line' }, h('strong', null, text), days === 0 ? null : ` ${formatDate(round.eventDate)}`),
    advent
      ? h('div', { class: 'advent' },
        h('span', { class: 'advent-door', 'aria-hidden': 'true' }, String(advent)),
        h('p', null, h('strong', null, t('Türchen {n}:', { n: advent })), ' ', adventTip(advent)))
      : null);
}

// ---------- Enthüllungsmoment

const REVEALED = 'zw.revealed';

function revealedSet() {
  try {
    const v = JSON.parse(localStorage.getItem(REVEALED) || '[]');
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set();
  }
}

function markRevealed(key) {
  const s = revealedSet();
  s.add(key);
  try { localStorage.setItem(REVEALED, JSON.stringify([...s].slice(-50))); } catch { /* privater Modus */ }
}

/**
 * Beim ersten Ansehen nach der Ziehung liegt die Zuordnung in einem Päckchen, das man auspackt.
 * key: z. B. Personen-ID plus Zeitpunkt der Ziehung (nach einer Neuziehung gibt es wieder ein Päckchen).
 * content: Elemente, die danach sichtbar sind; rest: alles Weitere der Karte (Wünsche, Nachfragen). Solange das Päckchen zu
 * ist, steht es allein – Wünsche darunter würden den Moment vorwegnehmen (2.15.1).
 */
/** Ist dieses Päckchen auf diesem Gerät schon ausgepackt? */
export const isRevealed = (key) => revealedSet().has(key);

export function revealBox(key, content, rest = []) {
  const wrap = h('div', { class: 'reveal-wrap' });
  const more = h('div', { class: 'reveal-rest' }, rest);
  const all = h('div', null, wrap, more);
  if (revealedSet().has(key)) {
    add(wrap, content);
    return all;
  }
  more.hidden = true;
  const box = h('button', { type: 'button', class: 'gift', 'aria-describedby': 'gift-hint' },
    h('span', { class: 'gift-lid', 'aria-hidden': 'true' }),
    h('span', { class: 'gift-box', 'aria-hidden': 'true' }),
    h('span', { class: 'gift-label' }, t('Päckchen auspacken')));
  const hint = h('p', { class: 'hint', id: 'gift-hint' }, t('Es wurde ausgelost! Im Päckchen steht, wen du beschenkst.'));
  box.addEventListener('click', () => {
    markRevealed(key);
    const show = () => {
      clear(wrap);
      add(wrap, h('div', { class: 'reveal-in' }, content));
      more.hidden = false;
      const name = wrap.querySelector('.reveal-name');
      if (name) {
        name.setAttribute('tabindex', '-1');
        name.focus();
      }
    };
    if (reducedMotion()) return show();
    box.classList.add('gift-open');
    box.disabled = true;
    setTimeout(show, 700);
  });
  add(wrap, h('div', { class: 'gift-stage' }, box), hint);
  return all;
}

// ---------- Ideen-Würfel

let diceId = 0;

/** Altersangabe zu einem Vorschlag, z. B. „ab 18“ oder „ca. 5–14 Jahre“. */
export function ageHint(minAge, maxAge) {
  if (maxAge !== null && maxAge !== undefined) return t('ca. {min}–{max} Jahre', { min: minAge, max: maxAge });
  return minAge > 0 ? t('ab {n} Jahren', { n: minAge }) : '';
}

export function ideaDice(budget) {
  let last = null;
  const id = `idea-age-${++diceId}`;
  const out = h('p', { class: 'idea-out', 'aria-live': 'polite' });
  const age = h('p', { class: 'hint idea-age' });
  const select = h('select', { id }, AGE_GROUPS.map(([v, label]) => h('option', { value: v }, t(label))));
  const btn = h('button', { type: 'button', class: 'btn btn-small' }, t('Idee würfeln'));
  // Liste des Betreibers schon beim Anzeigen holen, damit der erste Wurf nicht warten muss
  loadIdeas();
  btn.addEventListener('click', async () => {
    await loadIdeas();
    const group = AGE_GROUPS.find(([v]) => v === select.value)?.[2] ?? null;
    const item = rollIdeaItem(budget, last, undefined, undefined, group);
    last = item?.text ?? null;
    out.textContent = item?.text ?? (group === null ? t('Für dieses Betragslimit gibt es in der Liste keinen Vorschlag.') : t('Für dieses Betragslimit und Alter gibt es in der Liste keinen Vorschlag.'));
    age.textContent = item ? ageHint(item.minAge, item.maxAge) : '';
    btn.textContent = t('Noch eine Idee');
  });
  select.addEventListener('change', () => { last = null; });
  return h('div', { class: 'idea-dice' },
    h('p', { class: 'hint' }, t('Keine Idee? Der Würfel schlägt etwas vor, das zum Betragslimit ({budget}) passt – aus einer festen Liste, ohne Shop und ohne Tracking.', { budget: euro(budget) })),
    h('div', { class: 'field idea-age-pick' }, h('label', { for: id }, t('Ungefähres Alter deines Wichtels')), select),
    btn, out, age);
}
