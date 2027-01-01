// ZeroWichtel – Anlass einer Runde (2.18): Weihnachten, Ostern, Sommerfest oder ohne besonderen Anlass.
//
// Das Muster auf dem Geschenkpapier gehört der Person (pattern.js), die Farbe dem Anlass. Er steht verschlüsselt in den
// Angaben der Runde (meta.occasion); der Server erfährt ihn nicht. Farben: app.css, [data-occasion]. Runden von vor 2.18
// haben keinen Anlass: Sie behalten Farben, Siegel und Texte.
//
// Texte: In den Ansichten steht die Weihnachtsfassung. Bei anderen Anlässen tauscht i18n.js sie über neutralText() aus.

/** Anlass → Name für die Auswahl und Zeichen im Siegel (Pfad auf 100 × 100; null = Würfel). */
export const OCCASIONS = {
  weihnachten: { label: 'Weihnachten', seal: 'M50 29l6.2 14.3 15.5 1.4-11.7 10.2 3.5 15.2L50 63.1 36.5 71.1l3.5-15.2-11.7-10.2 15.5-1.4z' },
  ostern: { label: 'Ostern', seal: 'M50 27c9.5 0 17.5 15.5 17.5 26.5a17.5 17.5 0 0 1-35 0C32.5 42.5 40.5 27 50 27zM34 50l5.3 5 5.3-5 5.4 5 5.4-5 5.3 5 5.3-5' },
  sommer: { label: 'Sommerfest', seal: 'M62 50a12 12 0 1 1-24 0 12 12 0 0 1 24 0zM50 25v7M50 68v7M25 50h7M68 50h7M32.3 32.3l5 5M62.7 62.7l5 5M67.7 32.3l-5 5M37.3 62.7l-5 5' },
  ohne: { label: 'Ohne besonderen Anlass', seal: null },
};

/** Gültiger Anlass oder null (ältere Runde, unbekannter Wert). */
export const readOccasion = (v) => (typeof v === 'string' && Object.hasOwn(OCCASIONS, v) ? v : null);

// ---------- Anlass der gerade gezeigten Runde

let current = null;

/** Beim Anzeigen einer Runde setzen; der Router setzt bei jedem Seitenwechsel auf null zurück. */
export function setOccasion(v) {
  current = readOccasion(v);
  const root = globalThis.document?.documentElement;
  if (!root) return;
  if (current) root.dataset.occasion = current;
  else delete root.dataset.occasion;
}

export const occasion = () => current;
/** Weihnachtliche Texte, Türchen und Adventssonntage? Auch für Runden von vor 2.18. */
export const isChristmas = () => current === null || current === 'weihnachten';
/** Warme Jahreszeit: Der Ideen-Würfel lässt dann Handwärmer und Wollsocken weg. */
export const isWarm = () => current === 'ostern' || current === 'sommer';

// ---------- Termine

/** Ostersonntag als [Monat 1–12, Tag] (gregorianisch, Verfahren nach Meeus/Jones/Butcher). */
export function easterSunday(y) {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return [Math.floor(n / 31), (n % 31) + 1];
}

/** Naheliegender Anlass zu einem Datum: Advent bis Dreikönig, zwei Wochen vor bis eine nach Ostern, Juni bis August. */
export function occasionFor(date) {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  if (m === 12 || (m === 11 && d >= 15) || (m === 1 && d <= 6)) return 'weihnachten';
  const [em, ed] = easterSunday(date.getFullYear());
  const days = Math.round((Date.UTC(2000, m - 1, d) - Date.UTC(2000, em - 1, ed)) / 86400000);
  if (days >= -14 && days <= 8) return 'ostern';
  return m >= 6 && m <= 8 ? 'sommer' : 'ohne';
}

/** Nächster Festtag des Anlasses (12 Uhr Ortszeit); null ohne festes Datum oder wenn weniger als minDays Tage bleiben. */
export function nextDate(occ, now = new Date(), minDays = 10) {
  if (occ !== 'weihnachten' && occ !== 'ostern') return null;
  const inYear = (y) => {
    const [m, d] = occ === 'ostern' ? easterSunday(y) : [12, 24];
    return new Date(y, m - 1, d, 12);
  };
  let at = inYear(now.getFullYear());
  if (at < now) at = inYear(now.getFullYear() + 1);
  return at - now >= minDays * 86400000 ? at : null;
}

/** Vorschlag für eine neue Runde: Ostern, wenn es in 10 bis 45 Tagen ist, sonst Heiligabend, kurz davor in 30 Tagen. */
export function suggestedDate(now = new Date()) {
  const easter = nextDate('ostern', now);
  if (easter && easter - now <= 45 * 86400000) return easter;
  const eve = new Date(now.getFullYear(), 11, 24, 12);
  return eve - now >= 10 * 86400000 ? eve : new Date(now.getTime() + 30 * 86400000);
}

// ---------- Texte

/** Ganze Sätze, bei denen ein Wort zu tauschen nicht reicht. */
export const NEUTRAL_TEXTS = {
  'Heute ist Bescherung.': 'Heute ist Geschenkübergabe.',
  'Noch {n} Tag bis zur Bescherung.': 'Noch {n} Tag bis zur Geschenkübergabe.',
  'Noch {n} Tage bis zur Bescherung.': 'Noch {n} Tage bis zur Geschenkübergabe.',
  'Advent {year}': 'Fotos {year}',
  'z. B. Unser Advent 2026 – danke für die schönen Momente!': 'z. B. Danke für die schönen Momente!',
  'z. B. Erste Plätzchen 🍪': 'z. B. Die ersten Vorbereitungen',
  'Noch keine Fotos. Plätzchen gebacken, Weihnachtsmarkt besucht, die erste Kerze angezündet? Teil es hier mit der Runde.': 'Noch keine Fotos. Etwas gebastelt, gebacken oder zusammen unternommen? Teil es hier mit der Runde.',
  'Momente aus der Vorweihnachtszeit: Plätzchen backen, Weihnachtsmarkt, die erste Kerze. Sichtbar nur für alle in dieser Runde, Ende-zu-Ende-verschlüsselt.': 'Momente aus der Zeit vor dem Fest. Sichtbar nur für alle in dieser Runde, Ende-zu-Ende-verschlüsselt.',
  'Teilnehmende, die zugesagt haben, können Fotos aus der Vorweihnachtszeit teilen – verschlüsselt, nur für diese Runde. Du kannst jedes Foto löschen.': 'Teilnehmende, die zugesagt haben, können Fotos teilen – verschlüsselt, nur für diese Runde. Du kannst jedes Foto löschen.',
};

/** Deutscher Text für die gerade gezeigte Runde: unverändert zu Weihnachten, sonst ohne Bescherung und Advent. */
export function neutralText(text) {
  if (isChristmas() || typeof text !== 'string') return text;
  return NEUTRAL_TEXTS[text] ?? text.replaceAll('Bescherung', 'Übergabe').replaceAll('Adventsalbum', 'Fotoalbum').replaceAll('Lieblings-Weihnachtslieder', 'Lieblingslieder');
}
