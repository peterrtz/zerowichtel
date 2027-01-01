// 2.15: Personenseite – Phase, Reihenfolge der Abschnitte, eigene Zeitleiste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personPhase, personLayout, nowStep } from '../../public/js/views/person.js';
import { personSteps } from '../../public/js/views/common.js';

const DAY = 86400;
const now = 1_800_000_000;
const round = (o = {}) => ({ mode: 'wichteln', status: 'offen', rsvpDeadline: now + 5 * DAY, wishDeadline: now + 10 * DAY, eventDate: now + 20 * DAY, deleteAfter: now + 34 * DAY, drawnAt: null, ...o });
const drawn = (o = {}) => round({ status: 'gezogen', drawnAt: now - DAY, ...o });
const me = (o = {}) => ({ rsvp: 'dabei', wishCt: null, wishFrozenAt: null, assignmentCt: null, ...o });
const next = (o) => { const { steps, next: i } = personSteps({ now, ...o }); return i < 0 ? null : steps[i].id; };
const ids = (o) => personSteps({ now, ...o }).steps.map((s) => s.id);

test('Phase der Person', () => {
  assert.equal(personPhase({ round: round(), me: me({ rsvp: 'offen' }), now }), 'antwort');
  assert.equal(personPhase({ round: round(), me: me(), now }), 'vorher');
  assert.equal(personPhase({ round: drawn(), me: me({ assignmentCt: 'x' }), now }), 'geschenk');
  assert.equal(personPhase({ round: drawn(), me: me({ assignmentCt: 'x' }), now: now + 20 * DAY }), 'danach');
  assert.equal(personPhase({ round: drawn(), me: me({ rsvp: 'offen' }), now }), 'zuschauen');
  assert.equal(personPhase({ round: drawn(), me: me({ rsvp: 'offen' }), now: now + 21 * DAY }), 'zuschauen');
  assert.equal(personPhase({ round: round(), me: me({ rsvp: 'raus' }), now: now + 21 * DAY }), 'raus');
  assert.equal(personPhase({ round: round({ mode: 'schrott' }), me: me(), now: now + 20 * DAY }), 'danach');
});

test('Reihenfolge: Pflichtschritte oben, nichts doppelt, nichts verloren', () => {
  const all = ['zusage', 'team', 'wuensche', 'post', 'fragen', 'schrott', 'details', 'zugang', 'email'];
  for (const phase of ['antwort', 'vorher', 'geschenk', 'danach', 'raus', 'zuschauen']) {
    for (const confirmed of [true, false]) {
      for (const postOpen of [0, 2]) {
        const { top, more } = personLayout({ phase, confirmed, postOpen });
        const both = [...top, ...more];
        assert.equal(new Set(both).size, both.length, `${phase}: doppelt`);
        for (const k of all) assert.ok(both.includes(k), `${phase}: ${k} fehlt`);
        assert.equal(top.includes('zugang'), !confirmed, `${phase}: Zugang`);
        if (postOpen) assert.equal(top[0], 'post', `${phase}: offene Wichtelpost zuerst`);
      }
    }
  }
  assert.deepEqual(personLayout({ phase: 'antwort', confirmed: false }).top, ['zugang', 'zusage', 'greeting']);
  assert.deepEqual(personLayout({ phase: 'antwort', confirmed: false, later: true }).top, ['zusage', 'zugang', 'greeting'], '„Später – erst zusagen“');
  assert.deepEqual(personLayout({ phase: 'raus', confirmed: false }).top, ['zusage', 'zugang']);
  assert.deepEqual(personLayout({ phase: 'vorher', confirmed: false }).top, ['zugang', 'team', 'wuensche']);
  assert.deepEqual(personLayout({ phase: 'geschenk', confirmed: false }).top, ['wichtel', 'zugang']);
  assert.deepEqual(personLayout({ phase: 'geschenk', confirmed: true, postOpen: 1 }).top, ['post', 'wichtel']);
  assert.deepEqual(personLayout({ phase: 'geschenk', confirmed: true, postOpen: 1, wrapped: true }).top, ['wichtel', 'post'], 'geschlossenes Päckchen vor allem anderen');
  assert.ok(!personLayout({ phase: 'antwort', confirmed: true }).more.some((k) => k === 'album' || k === 'mixtape'));
  assert.deepEqual(personLayout({ phase: 'geschenk', confirmed: true, needsWish: true, hasPost: true }).top, ['wichtel', 'wuensche', 'post']);
  assert.deepEqual(personLayout({ phase: 'danach', confirmed: true }).top, ['post', 'wichtel', 'album']);
  assert.deepEqual(personLayout({ phase: 'vorher', confirmed: true, dice: true }).top, ['team', 'wuensche', 'schrott']);
});

test('Eigene Zeitleiste folgt dem, was die Person getan hat', () => {
  assert.equal(next({ round: round(), me: me({ rsvp: 'offen' }) }), 'zusage');
  assert.equal(next({ round: round(), me: me() }), 'wuensche', 'Zusagen ist mit der Antwort erledigt, nicht erst mit der Frist');
  assert.equal(next({ round: round(), me: me({ wishCt: 'x' }) }), 'auslosen', 'Wünsche sind mit dem Speichern erledigt');
  assert.equal(next({ round: drawn(), me: me({ assignmentCt: 'x' }) }), 'wuensche');
  assert.equal(next({ round: drawn(), me: me({ assignmentCt: 'x', wishCt: 'x' }) }), 'geschenk');
  assert.equal(next({ round: drawn(), me: me({ assignmentCt: 'x', wishCt: 'x' }), giftDone: true }), 'tag');
  assert.equal(next({ round: drawn(), me: me({ assignmentCt: 'x', wishCt: 'x' }), now: now + 20 * DAY }), 'danke');
  assert.equal(next({ round: drawn(), me: me({ assignmentCt: 'x', wishCt: 'x' }), now: now + 20 * DAY, facts: { thanked: true } }), 'loeschung');
  // Antwortfrist verpasst: kein „nächster Schritt“, den man nicht mehr tun kann
  const late = personSteps({ round: round(), me: me({ rsvp: 'offen' }), now: now + 6 * DAY });
  assert.equal(late.steps[0].done, false);
  assert.notEqual(late.steps[late.next].id, 'zusage');
  // Vor der Ziehung steht der eigene Schritt vorn, danach die Ziehung
  assert.deepEqual(ids({ round: round(), me: me() }).slice(0, 3), ['zusage', 'wuensche', 'auslosen']);
  assert.deepEqual(ids({ round: drawn(), me: me() }).slice(0, 3), ['zusage', 'auslosen', 'wuensche']);
  assert.ok(personSteps({ round: round(), me: me({ wishCt: 'x', wishFrozenAt: now }), now }).steps[1].note);
});

test('Eigene Zeitleiste: Teams und Schrottwichteln', () => {
  const teams = [{ id: 'a' }, { id: 'b' }];
  assert.equal(next({ round: round(), me: me(), teams, myTeam: null }), 'team');
  assert.equal(next({ round: round(), me: me(), teams, myTeam: 'weg' }), 'team', 'gelöschtes Team zählt nicht');
  assert.equal(next({ round: round(), me: me(), teams, myTeam: 'a' }), 'auslosen');
  assert.equal(next({ round: drawn(), me: me({ assignmentCt: 'x' }), teams, myTeam: 'a' }), 'wuensche');
  assert.equal(next({ round: drawn(), me: me({ assignmentCt: 'x' }), teams, myTeam: 'a', facts: { teamWish: true } }), 'geschenk');
  const s = round({ mode: 'schrott' });
  assert.deepEqual(ids({ round: s, me: me() }), ['zusage', 'geschenk', 'tag', 'loeschung']);
  assert.equal(next({ round: s, me: me() }), 'geschenk');
});

test('„Was jetzt?“ nennt genau einen Schritt, passend zur Phase', () => {
  const step = (o) => nowStep({ confirmed: true, budget: 30, now, ...o });
  const offen = me({ rsvp: 'offen' });
  const dran = me({ assignmentCt: 'x' });
  assert.match(step({ round: round(), me: offen, confirmed: false }), /Zugang, dann sag zu oder ab/);
  assert.match(step({ round: round(), me: offen, confirmed: false, later: true }), /^Sag zu oder ab/);
  assert.match(step({ round: round(), me: offen }), /^Sag zu oder ab/);
  assert.match(step({ round: round(), me: offen, confirmed: false, now: now + 6 * DAY }), /Antwortfrist ist vorbei/, 'nach der Frist nichts versprechen');
  assert.match(step({ round: round(), me: me(), confirmed: false }), /Sichere deinen Zugang/);
  assert.match(step({ round: round(), me: me() }), /Trag deine Wünsche ein/);
  assert.match(step({ round: round(), me: me({ wishCt: 'x' }) }), /Warte auf die Ziehung/);
  assert.match(step({ round: round(), me: me(), now: now + 11 * DAY }), /Warte auf die Ziehung/, 'Wunschfrist vorbei');
  assert.equal(step({ round: drawn(), me: dran, wrapped: true }), null, 'das Päckchen ist selbst der nächste Schritt');
  assert.match(step({ round: drawn(), me: dran, confirmed: false }), /Besorg ein Geschenk/);
  assert.match(step({ round: drawn(), me: dran, giftDone: true }), /Alles erledigt/);
  assert.match(step({ round: drawn(), me: dran, giftDone: true, now: now + 21 * DAY }), /Rate, wer dein Wichtel war/, 'nach dem Wichteltag zählt der Haken nicht mehr');
  assert.match(step({ round: drawn(), me: dran, now: now + 28 * DAY }), /Runde ist vorbei/);
  assert.match(step({ round: drawn(), me: me() }), /nicht dabei/);
  assert.match(step({ round: round(), me: me({ rsvp: 'raus' }), confirmed: false }), /diesmal raus/);
  const s = round({ mode: 'schrott' });
  assert.match(step({ round: s, me: me() }), /Komm am .* zum Spieleabend/);
  assert.match(step({ round: s, me: me(), giftDone: true }), /gefunden und verpackt/);
  assert.match(step({ round: s, me: me(), now: now + 21 * DAY }), /Runde ist vorbei/);
  const teams = [{ id: 'a' }, { id: 'b' }];
  assert.match(step({ round: round(), me: me(), teams }), /Wähl unten dein Team/);
  assert.match(step({ round: round(), me: me(), teams, myTeam: 'b' }), /Warte auf die Auslosung/, 'keine persönliche Wunschliste');
  assert.match(step({ round: drawn(), me: dran, teams, myTeam: 'b' }), /Besorgt gemeinsam/);
});
