// 2.15: Chiffretext-Längen verraten nichts über Namen, Wünsche und Zuordnung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../../public/js/lib/crypto.js';
import { ANNOUNCE_MAX } from '../../public/js/lib/announce.js';
import { PAD, paddedSize, padBytes, commonSize } from '../../public/js/lib/padding.js';
import { AAD, LIMITS, TEAM_LIMITS, WISH_LIMITS } from '../../public/js/lib/model.js';

const src = readFileSync(new URL('../../server/app.mjs', import.meta.url), 'utf8');
const L = Object.fromEntries([.../^const L = \{(.*)\};$/m.exec(src)[1].matchAll(/(\w+): (\d+)/g)].map((m) => [m[1], Number(m[2])]));
// Feldart → Grenze des Servers und Art der Verschlüsselung (v1 = symmetrisch, s1 = versiegelt)
const FIELD = {
  name: ['NAME', 'v1'], assign: ['SEALED', 's1'], mailbox: ['SEALED', 's1'], meta: ['META', 'v1'], admin: ['ADMIN', 'v1'],
  teams: ['TEAMS', 'v1'], team: ['TEAM', 'v1'], invite: ['INVITE', 'v1'], join: ['JOIN', 'v1'], recovery: ['RECOVERY', 'v1'],
  email: ['EMAIL_VIEW', 'v1'], orgemail: ['EMAIL_VIEW', 'v1'], done: ['DONE', 'v1'], wish: ['WISH', 'v1'], mbwish: ['WISH', 'v1'],
  msg: ['MESSAGE', 'v1'], hint: ['HINT', 'v1'], mix: ['MIX', 'v1'], photo: ['PHOTO_META', 'v1'], q: ['QUESTION', 's1'],
  qown: ['OWN', 's1'], qownanon: ['OWN', 'v1'], qa: ['ANSWER', 'v1'], ann: ['ANNOUNCE', 'v1'],
};
const ctLength = (pt, kind) => 3 + Math.ceil(((pt + 28 + (kind === 's1' ? 32 : 0)) * 4) / 3);

test('jede Feldart hat eine Größe, und die größte Stufe passt unter die Grenze des Servers', () => {
  assert.deepEqual(Object.keys(PAD).sort(), Object.keys(FIELD).sort());
  for (const [kind, [limit, form]] of Object.entries(FIELD)) {
    const [min, max] = PAD[kind];
    assert.ok(min <= max && min > 0, kind);
    assert.ok(ctLength(max, form) <= L[limit], `${kind}: ${ctLength(max, form)} > ${L[limit]}`);
  }
});

test('jede in der App verwendete AAD-Feldart steht in der Tabelle', () => {
  for (const [k, fn] of Object.entries(AAD)) assert.ok(PAD[fn('r', 'x')[0]], k);
  for (const f of ['photos', 'questions', 'announce']) {
    const code = readFileSync(new URL(`../../public/js/lib/${f}.js`, import.meta.url), 'utf8');
    const kinds = [...code.matchAll(/=> \['(\w+)'/g)].map((m) => m[1]);
    assert.ok(kinds.length, f);
    for (const k of kinds) assert.ok(PAD[k], `${f}: ${k}`);
  }
});

test('Stufen: Mindestgröße, Verdopplung, Deckel; darüber und unbekannt unverändert', () => {
  assert.deepEqual([1, 2048, 2049, 5000, 17000, 24000, 24576, 24577].map((n) => paddedSize('wish', n)), [2048, 2048, 4096, 8192, 24576, 24576, 24576, 24577]);
  assert.equal(paddedSize('gibtsnicht', 33), 33);
  assert.equal(paddedSize('constructor', 33), 33, 'keine geerbten Eigenschaften');
  assert.equal(padBytes(new Uint8Array([1, 2]), 1).length, 2, 'kürzt nie');
});

test('längste erlaubte Eingaben passen in die größte Stufe', () => {
  const size = (v) => new TextEncoder().encode(JSON.stringify(v)).length;
  // Nachricht an alle: Zeichen werden nach Codepunkten gezählt, ein Emoji sind 4 Byte
  assert.ok(size({ v: 1, text: '🎄'.repeat(ANNOUNCE_MAX), todos: true }) <= PAD.ann[1]);
  const wide = '€'.repeat(LIMITS.name); // 3 Byte je Zeichen
  const id = C.newId();
  assert.ok(size(wide) <= PAD.name[1]);
  assert.ok(size({ v: 1, receiver: id, name: wide, m: C.newKey(), mid: id, t: id }) <= PAD.assign[1]);
  assert.ok(size({ v: 1, team: true, m: C.newKey(), mid: id, t: id }) <= PAD.mailbox[1]);
  assert.ok(size({ roundId: id, pid: id, kRound: C.newKey(), secret: C.newKey() }) <= PAD.recovery[1]);
  assert.ok(size('a'.repeat(254)) <= PAD.email[1]);
  assert.ok(size({ v: 1, team: id }) <= PAD.team[1]);
  assert.ok(size({ t: id }) <= PAD.invite[1]);
  assert.ok(size({ v: 1, gift: true }) <= PAD.done[1]);
  assert.ok(WISH_LIMITS.totalBytes <= PAD.wish[1]);
  assert.ok(TEAM_LIMITS.name <= LIMITS.name);
});

test('Zuordnung und Namen: gleiche Länge für jeden Namen – der Server kann die Ziehung nicht mehr eingrenzen', async () => {
  const kRound = C.newKey();
  const kp = await C.keypairFromSecret(C.newKey());
  const names = ['Bo', 'Anna', 'Elisabeth-Charlotte', 'Ömer', '🎄🎅', 'x'.repeat(40)];
  const nameCts = [];
  const assigns = [];
  for (const name of names) {
    nameCts.push((await C.encryptJson(kRound, name, AAD.name('r', 'p'))).length);
    const token = await C.sealTo(kp.publicB64, { v: 1, receiver: C.newId(), name, m: C.newKey(), mid: C.newId(), t: C.newId() }, AAD.assign('r', 'p'));
    assigns.push(token.length);
    assert.equal((await C.openSealed(kp, token, AAD.assign('r', 'p'))).name, name);
  }
  assert.equal(new Set(nameCts).size, 1, `Namen: ${nameCts}`);
  assert.equal(new Set(assigns).size, 1, `Zuordnungen: ${assigns}`);
});

test('Wunschlisten einer Stufe sind gleich lang – in der eigenen Kopie und im Postfach', async () => {
  const k = C.newKey();
  const list = (n) => ({ v: 1, items: [{ text: 'x'.repeat(n), link: '' }] });
  const len = async (n, aad) => (await C.encryptJson(k, list(n), aad)).length;
  assert.equal(await len(1, AAD.wish('r', 'p')), await len(1900, AAD.wish('r', 'p')));
  assert.equal(await len(10, AAD.wish('r', 'p')), await len(10, AAD.mbwish('m')));
  assert.notEqual(await len(10, AAD.wish('r', 'p')), await len(3000, AAD.wish('r', 'p')), 'nächste Stufe');
});

test('Verträglich in beide Richtungen: alte Chiffretexte lesbar, neue enthalten gültiges JSON', async () => {
  const k = C.newKey();
  const aad = AAD.name('r', 'p');
  const old = await C.encryptBytes(k, JSON.stringify('Anna'), aad); // Format bis 2.14
  assert.equal(await C.decryptJson(k, old, aad), 'Anna');
  const fresh = new TextDecoder().decode(await C.decryptBytes(k, await C.encryptJson(k, 'Anna', aad), aad));
  assert.equal(fresh.length, 256);
  assert.equal(JSON.parse(fresh), 'Anna', 'so liest es eine ältere App');
});

test('Team-Zuordnungen: gemeinsame Größe deckt die längste ab', () => {
  const values = [{ a: 'x' }, { a: 'x'.repeat(300) }, { a: 'ü'.repeat(100) }];
  const size = commonSize(values);
  assert.equal(size % 128, 0);
  for (const v of values) assert.ok(new TextEncoder().encode(JSON.stringify(v)).length <= size);
});
