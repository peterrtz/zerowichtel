// 2.16: Verwaltung – der eine nächste Schritt und die Reihenfolge der Karten; Startseite – Code nötig oder nicht
import test from 'node:test';
import assert from 'node:assert/strict';
import { adminNextStep, adminLayout, organizerChecklist } from '../../public/js/views/admin-steps.js';
import { codeNeeded } from '../../public/js/views/home.js';

const DAY = 86400;
const now = 1_800_000_000;
const round = (o) => ({ mode: 'wichteln', status: 'offen', rsvpDeadline: now + 5 * DAY, wishDeadline: now + 10 * DAY, eventDate: now + 20 * DAY, deleteAfter: now + 34 * DAY, ...o });
const drawn = (o) => round({ status: 'gezogen', ...o });
const offen = (o) => ({ claimed: false, rsvp: 'offen', inDraw: false, drawSeen: false, ...o });
const da = (o) => offen({ claimed: true, rsvp: 'dabei', ...o });
const step = (o) => adminNextStep({ round: round(), participants: [], confirmed: true, selfDone: true, now, ...o });

test('Nächster Schritt vor der Ziehung: der Reihe nach', () => {
  assert.equal(step({ confirmed: false }).id, 'sichern');
  assert.equal(step({ selfDone: false }).id, 'selbst');
  assert.equal(step({}).id, 'personen');
  assert.equal(step({ selfDone: false, participants: [offen()] }).id, 'personen', 'erst alle eintragen, dann die eigene Einladung');
  assert.deepEqual(step({ joinOpen: true, participants: [da()] }), { id: 'gruppenlink', item: 'personen' });
  assert.deepEqual(step({ selfDone: false, participants: [offen(), offen(), offen()] }), { id: 'selbst-annehmen', item: 'selbst' });
  assert.equal(step({ participants: [da(), da(), offen()] }).id, 'einladen');
  assert.equal(step({ participants: [da(), da(), da({ rsvp: 'offen' })] }).id, 'zusagen');
  assert.equal(step({ participants: [da(), da(), da()] }).id, 'auslosen');
});

test('Nächster Schritt: eigene Einladung auf einem anderen Gerät angenommen – keine Sackgasse', () => {
  assert.equal(step({ selfDone: false, participants: [da(), da(), da()] }).id, 'auslosen');
});

test('Nächster Schritt: zu wenige Zusagen, Frist vorbei', () => {
  assert.deepEqual(step({ participants: [da(), da(), da({ rsvp: 'raus' })] }), { id: 'zuwenig', item: 'personen' });
  const late = now + 6 * DAY;
  assert.equal(step({ now: late, participants: [da(), da(), da(), offen(), da({ rsvp: 'offen' })] }).id, 'auslosen', 'nach der Frist hilft Einladen nicht mehr');
  assert.deepEqual(step({ now: late, participants: [da(), da(), offen()] }), { id: 'frist', item: 'zusagen' });
  assert.equal(step({ now: now + 21 * DAY, participants: [da()] }).id, 'ruhe');
});

test('Nächster Schritt: Rückfragen und Bitte um Freigabe gehen vor Warten, nicht vor dem Admin-Link', () => {
  const people = [da(), da(), da({ rsvp: 'offen' })];
  assert.deepEqual(step({ participants: people, questionsOpen: 1 }), { id: 'fragen', item: null });
  assert.equal(step({ participants: people, questionsOpen: 1, confirmed: false }).id, 'sichern');
  assert.equal(step({ participants: [da({ unlockRequested: true }), da(), da()] }).id, 'freigabe');
  assert.equal(step({ now: now + 11 * DAY, round: drawn(), participants: [da({ unlockRequested: true, inDraw: true, drawSeen: true })] }).id, 'ruhe', 'nach der Wunschfrist geht Freigeben nicht mehr');
});

test('Nächster Schritt nach der Ziehung und beim Schrottwichteln', () => {
  const p = [da({ inDraw: true, drawSeen: true }), da({ inDraw: true })];
  assert.equal(step({ round: drawn(), participants: p }).id, 'nachsehen');
  assert.deepEqual(step({ round: drawn(), participants: [p[0]] }), { id: 'ruhe', item: 'tag' });
  assert.deepEqual(step({ round: drawn(), participants: p, now: now + 21 * DAY }), { id: 'ruhe', item: null });
  const schrott = round({ mode: 'schrott', wishDeadline: null });
  assert.equal(step({ round: schrott, participants: [da()] }).id, 'personen');
  assert.equal(step({ round: schrott, participants: [da(), da()] }).id, 'ruhe', 'beim Schrottwichteln wird nicht ausgelost');
});

test('Jeder Schritt zeigt auf einen Punkt der Checkliste, der noch offen ist', () => {
  for (const o of [{ confirmed: false }, { selfDone: false }, {}, { participants: [offen(), offen(), offen()] }, { selfDone: false, participants: [offen(), offen(), offen()] },
    { participants: [da(), da(), da({ rsvp: 'offen' })] }, { participants: [da(), da(), da()] }, { round: drawn(), participants: [da({ inDraw: true })] }, { round: drawn(), participants: [da({ inDraw: true, drawSeen: true })] }]) {
    const all = { round: round(), participants: [], confirmed: true, selfDone: true, now, ...o };
    const s = adminNextStep(all);
    const item = organizerChecklist(all).find((i) => i.id === s.item);
    assert.ok(item && !item.done, `${s.id} → ${s.item}`);
  }
});

test('Reihenfolge der Karten', () => {
  const vor = adminLayout({ mode: 'wichteln', open: true });
  assert.deepEqual(vor.top, ['jetzt', 'teilnehmende', 'ziehung']);
  assert.deepEqual(vor.tools, ['gruppenlink', 'analle', 'fragen', 'teams', 'analog', 'regeln', 'album', 'infos', 'bearbeiten', 'zugang', 'loeschen']);
  const nach = adminLayout({ mode: 'wichteln', open: false });
  assert.deepEqual(nach.top, ['jetzt', 'ziehung', 'teilnehmende']);
  assert.deepEqual(nach.tools, ['analle', 'fragen', 'album', 'infos', 'bearbeiten', 'zugang', 'loeschen']);
  assert.deepEqual(adminLayout({ mode: 'schrott', open: true }).top, ['jetzt', 'teilnehmende', 'schrott']);
  const ungesichert = adminLayout({ mode: 'wichteln', open: true, confirmed: false, teams: true, people: false, album: false }).tools;
  assert.deepEqual(ungesichert, ['gruppenlink', 'fragen', 'teams', 'infos', 'bearbeiten', 'loeschen'], 'der Link steht dann oben; Teams schließen Untergruppen und „ohne Smartphone“ aus');
  for (const open of [true, false]) assert.equal(adminLayout({ mode: 'wichteln', open }).tools.at(-1), 'loeschen');
});

test('Startseite: Ist ein Code nötig?', () => {
  assert.equal(codeNeeded({ requireOrganizerCode: true, openCreation: { available: false } }), true);
  assert.equal(codeNeeded({ requireOrganizerCode: false, openCreation: { available: true, limited: true } }), false);
  assert.equal(codeNeeded({ requireOrganizerCode: false }), false);
  assert.equal(codeNeeded(null), null, 'ohne Antwort unbekannt');
});
