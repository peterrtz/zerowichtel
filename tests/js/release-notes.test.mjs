import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changelogSection, releaseNotes } from '../../bin/release-notes.mjs';

const log = '# Änderungen\n\n## 2.15.0 – 2027-01-01\n\nText A\n\n- Punkt\n\n## 2.1 – alt\n\nText B\n';

test('Release-Text: genau der Abschnitt der Version', () => {
  assert.equal(changelogSection(log, '2.15.0'), 'Text A\n\n- Punkt');
  assert.equal(changelogSection(log, '2.1'), 'Text B', 'letzter Abschnitt');
  assert.equal(changelogSection(log, '2.15'), null, 'kein Teiltreffer');
});

test('Release-Text: Tag, Version und CHANGELOG müssen zusammenpassen', () => {
  const o = { tag: 'v2.15.0', version: '2.15.0', changelog: log, zipName: 'zerowichtel-2.15.0.zip', sha256: 'ab'.repeat(32) };
  const text = releaseNotes(o);
  assert.match(text, /^Text A/);
  assert.match(text, /blob\/v2\.15\.0\/CHANGELOG\.md/);
  assert.match(text, /```\n(ab){32}\n```\n$/);
  assert.throws(() => releaseNotes({ ...o, tag: 'v2.15.1' }), /passt nicht/);
  assert.throws(() => releaseNotes({ ...o, tag: 'v3.0', version: '3.0' }), /CHANGELOG/);
});
