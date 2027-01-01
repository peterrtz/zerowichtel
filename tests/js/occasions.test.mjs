// 2.18: Anlass der Runde – Termine, Texte, Ideen, verschlüsselte Angabe.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as O from '../../public/js/lib/occasions.js';
import { EN } from '../../public/js/lib/en.js';
import { t, tn, setLang } from '../../public/js/lib/i18n.js';
import { validateMeta } from '../../public/js/lib/model.js';
import { buildClasses, rollIdeaItem } from '../../public/js/lib/ideas.js';
import { encryptJson, newKey } from '../../public/js/lib/crypto.js';
import { frontendKeys, serverKeys } from '../../bin/i18n-keys.mjs';

afterEach(() => { O.setOccasion(null); setLang('de'); });
const day = (y, m, d) => new Date(y, m - 1, d, 12);
const iso = (d) => d && `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

test('Ostersonntag', () => {
  // Bekannte Daten, dabei der früheste und der späteste mögliche Tag und die Sonderfälle 1954 und 1981
  for (const [y, m, d] of [[1818, 3, 22], [1943, 4, 25], [1954, 4, 18], [1981, 4, 19], [2000, 4, 23], [2024, 3, 31], [2025, 4, 20], [2026, 4, 5], [2027, 3, 28], [2028, 4, 16], [2038, 4, 25]]) {
    assert.deepEqual(O.easterSunday(y), [m, d], String(y));
  }
});

test('Anlass zum Datum', () => {
  for (const [at, occ] of [[day(2027, 12, 24), 'weihnachten'], [day(2027, 11, 15), 'weihnachten'], [day(2027, 11, 14), 'ohne'], [day(2028, 1, 6), 'weihnachten'], [day(2028, 1, 7), 'ohne'],
    [day(2027, 3, 28), 'ostern'], [day(2027, 3, 14), 'ostern'], [day(2027, 3, 13), 'ohne'], [day(2027, 4, 5), 'ostern'], [day(2027, 4, 6), 'ohne'],
    [day(2027, 5, 31), 'ohne'], [day(2027, 6, 1), 'sommer'], [day(2027, 8, 31), 'sommer'], [day(2027, 9, 1), 'ohne']]) assert.equal(O.occasionFor(at), occ, iso(at));
});

test('Vorgeschlagene Termine', () => {
  assert.equal(iso(O.nextDate('ostern', day(2027, 1, 1))), '2027-3-28');
  assert.equal(iso(O.nextDate('ostern', day(2027, 4, 1))), '2028-4-16', 'nach Ostern das nächste Jahr');
  assert.equal(O.nextDate('ostern', day(2027, 3, 25)), null, 'zu knapp: kein Vorschlag');
  assert.equal(iso(O.nextDate('weihnachten', day(2027, 12, 27))), '2028-12-24');
  assert.equal(O.nextDate('sommer', day(2027, 1, 1)), null);
  assert.equal(O.nextDate('ohne', day(2027, 1, 1)), null);
  assert.equal(iso(O.suggestedDate(day(2027, 1, 1))), '2027-12-24');
  assert.equal(iso(O.suggestedDate(day(2027, 2, 15))), '2027-3-28');
  assert.equal(iso(O.suggestedDate(day(2027, 3, 25))), '2027-12-24');
  assert.equal(iso(O.suggestedDate(day(2027, 12, 20))), '2028-1-19');
});

test('Texte: zu Weihnachten und ohne Angabe wie bisher, sonst nirgends Bescherung, Advent oder Weihnachten', () => {
  // „4. Advent“ zeigt nur das Album zu Weihnachten (isChristmas), „Weihnachten“ die Auswahl, die Adventstipps die Lizenzseite
  const keys = [...frontendKeys(), ...serverKeys()].map(([k]) => k).filter((k) => !['Weihnachten', '{n}. Advent', 'Ideen-Würfel und Adventstipps: eigene Texte, Teil von ZeroWichtel (EUPL-1.2).'].includes(k));
  for (const occ of [null, 'weihnachten']) {
    O.setOccasion(occ);
    for (const k of keys) assert.equal(t(k), k);
  }
  for (const occ of ['ostern', 'sommer', 'ohne']) {
    O.setOccasion(occ);
    for (const k of keys) {
      setLang('de');
      assert.doesNotMatch(t(k), /bescherung|advent|weihnacht|plätzchen|heiligabend/i, k);
      setLang('en');
      assert.doesNotMatch(t(k), /christmas|advent/i, k);
      if (k in EN && EN[k] !== k) assert.notEqual(t(k), O.neutralText(k), `ohne Übersetzung: ${k}`);
    }
  }
  setLang('de');
  assert.equal(t('Bescherung am {date}', { date: '28. März' }), 'Übergabe am 28. März');
  assert.equal(tn(86, 'Noch {n} Tag bis zur Bescherung.', 'Noch {n} Tage bis zur Bescherung.'), 'Noch 86 Tage bis zur Geschenkübergabe.');
});

test('Jeder ersetzte Satz kommt in der App noch vor', () => {
  const keys = frontendKeys();
  for (const k of Object.keys(O.NEUTRAL_TEXTS)) assert.ok(keys.has(k), k);
});

test('Anlass in den Angaben der Runde: nur bekannte Werte, sonst gar nicht', () => {
  const base = { title: 'Test', greeting: '', budget: 10 };
  for (const occ of Object.keys(O.OCCASIONS)) assert.equal(validateMeta({ ...base, occasion: occ }).occasion, occ);
  for (const bad of [undefined, null, '', 'halloween', '__proto__', 'constructor', 'toString', { a: 1 }, ['ostern']]) {
    assert.ok(!('occasion' in validateMeta({ ...base, occasion: bad })));
    O.setOccasion(bad);
    assert.equal(O.occasion(), null);
  }
});

test('Ideen-Würfel: zu Ostern und im Sommer nichts zum Wärmen', () => {
  const texts = () => {
    const out = new Set();
    for (let i = 0; i < 60; i++) { let k = i; out.add(rollIdeaItem(null, null, (n) => k++ % n, buildClasses())?.text); }
    return [...out].join('|');
  };
  const warm = /Handwärmer|Wollsocken|Kuscheldecke/;
  assert.match(texts(), warm);
  for (const occ of ['ostern', 'sommer']) { O.setOccasion(occ); assert.doesNotMatch(texts(), warm); }
  O.setOccasion('ohne');
  assert.match(texts(), warm);
});

test('Der Anlass ändert die Länge der verschlüsselten Angaben nicht', async () => {
  const key = newKey();
  const sizes = new Set();
  for (const occ of [undefined, ...Object.keys(O.OCCASIONS)]) sizes.add((await encryptJson(key, validateMeta({ title: 'Test', greeting: 'Hallo', budget: 10, occasion: occ }), ['meta', 'r'])).length);
  assert.equal(sizes.size, 1);
});
