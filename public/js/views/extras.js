// Kleine Extras rund ums Wichteln: Countdown mit Adventstürchen, Enthüllungsmoment, Ideen-Würfel.
// Alles läuft nur im Browser; nichts davon erreicht den Server.

import { h, add, clear } from '../lib/dom.js';
import { t, tn } from '../lib/i18n.js';
import { isChristmas } from '../lib/occasions.js';
import { calendarDaysUntil, formatDate, euro } from '../lib/dates.js';
import { rollIdeaItem, adventTip, loadIdeas, AGE_GROUPS } from '../lib/ideas.js';
import { parcel, revealedCard, unwrapAnimation } from './gift.js';

// ---------- Countdown

/** Countdown bis zum Wichteldatum als Zeile unter dem Titel; im Advent darunter ein Türchen mit Tipp. Danach: null. */
export function countdownLine(round, now = new Date()) {
  const days = calendarDaysUntil(round.eventDate, now.getTime());
  if (days < 0) return null;
  const wichteln = round.mode === 'wichteln';
  const text = days === 0
    ? (wichteln ? t('Heute ist Bescherung.') : t('Heute ist Spieleabend.'))
    : wichteln
      ? tn(days, 'Noch {n} Tag bis zur Bescherung.', 'Noch {n} Tage bis zur Bescherung.')
      : tn(days, 'Noch {n} Tag bis zum Spieleabend.', 'Noch {n} Tage bis zum Spieleabend.');
  const advent = isChristmas() && now.getMonth() === 11 && now.getDate() <= 24 ? now.getDate() : null;
  return h('div', { class: 'countdown' },
    h('p', { class: 'countdown-line' }, h('strong', null, text), days === 0 ? null : ` ${formatDate(round.eventDate)}`),
    advent
      ? h('div', { class: 'advent' },
        h('span', { class: 'advent-door', 'aria-hidden': 'true' }, String(advent)),
        h('p', null, h('strong', null, t('Türchen {n}:', { n: advent })), ' ', adventTip(advent)))
      : null);
}

/** Budget und Tag in einem Satz, für Einladung und ausgepacktes Päckchen. */
export function giftFacts(round, meta) {
  const date = formatDate(round.eventDate);
  return meta.budget === null || meta.budget === undefined ? t('Bescherung am {date}', { date }) : t('bis {budget}, Bescherung am {date}', { budget: euro(meta.budget), date });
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

/** Ist dieses Päckchen auf diesem Gerät schon ausgepackt? */
export const isRevealed = (key) => revealedSet().has(key);

/**
 * Beim ersten Ansehen nach der Ziehung liegt die Zuordnung in einem Päckchen, das man auspackt.
 * key: z. B. Personen-ID plus Zeitpunkt der Ziehung (nach einer Neuziehung gibt es wieder ein Päckchen).
 * gift: { code (Papier), forName, hint, kicker, name, facts }; rest: alles Weitere der Karte (Wünsche, Nachfragen).
 * Solange das Päckchen zu ist, steht es allein, und der Name steht noch nicht im Dokument (2.15.1).
 */
export function revealBox(key, gift, rest = []) {
  const open = () => revealedCard(gift, rest);
  if (isRevealed(key)) return open();
  const art = parcel(gift.code, gift.forName);
  // Päckchen und Beschriftung sind ein Knopf: Wer auf das Siegel tippt, packt auch aus (2.17)
  const box = h('button', { type: 'button', class: 'gift', 'aria-label': t('Päckchen auspacken, nur für {name}', { name: gift.forName }), 'aria-describedby': 'gift-hint' },
    art, h('span', { class: 'gift-label' }, t('Päckchen auspacken')));
  const all = h('div', { class: 'gift-stage' }, box, h('p', { class: 'hint', id: 'gift-hint' }, gift.hint));
  box.addEventListener('click', (ev) => {
    markRevealed(key);
    const rect = art.getBoundingClientRect();
    // Tastatur: kein Tipppunkt, also von der Mitte aus
    const point = ev.clientX || ev.clientY ? { x: ev.clientX - rect.left, y: ev.clientY - rect.top } : { x: rect.width / 2, y: rect.height / 2 };
    clear(all);
    add(all, open());
    // Unter dem Finger liegt jetzt die Wunschliste: Ein Doppelklick dürfte dort keinen Link öffnen (der Shop sähe die
    // Adresse der schenkenden Person). Darum kurz gesperrt, auch ohne Animation.
    const body = all.querySelector('.reveal-rest');
    body.inert = true;
    setTimeout(() => { body.inert = false; }, 700);
    all.querySelector('.reveal-head').focus({ preventScroll: true });
    unwrapAnimation(all, art, rect, point);
  });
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
