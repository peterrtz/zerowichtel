// 2.16: Kontraste der Farbvariablen, gerechnet nach WCAG 2.x aus app.css – Schrift mindestens 4,5:1, Feldrahmen 3:1,
// jeweils auf jedem Grund, auf dem die Farbe steht, in hell und dunkel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../public/css/app.css', import.meta.url), 'utf8');
/** Alle Blöcke mit vollständiger Palette: hell, dunkel nach Gerät, dunkel gewählt (ohne die Druckfarben). */
const themes = [...css.matchAll(/\{([^{}]*--paper:[^{}]*)\}/g)].map((m) => Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((x) => [x[1], x[2]]))).filter((v) => v['gold-ink']);

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('Farbvariablen: Kontraste in hell und dunkel', () => {
  assert.equal(themes.length, 3);
  assert.deepEqual(themes[1], themes[2], 'beide dunklen Blöcke sind gleich');
  const grounds = ['paper', 'surface', 'surface-2'];
  const pairs = [
    ...['ink', 'ink-2', 'fir', 'fir-2', 'berry', 'gold-ink', 'ok', 'err', 'warn'].flatMap((c) => grounds.map((g) => [c, g, 4.5])),
    ...grounds.map((g) => ['field-line', g, 3]),
    ...grounds.map((g) => ['focus', g, 3]),
    ['ok', 'ok-soft', 4.5], ['warn', 'warn-soft', 4.5], ['err', 'err-soft', 4.5], ['ink', 'err-soft', 4.5],
  ];
  const bad = [];
  themes.forEach((v, i) => {
    for (const [c, g, min] of pairs) {
      assert.ok(v[c] && v[g], `Variable fehlt: ${c} oder ${g}`);
      const x = contrast(v[c], v[g]);
      if (x < min) bad.push(`${i ? 'dunkel' : 'hell'}: --${c} auf --${g} ${x.toFixed(2)}:1 statt ${min}:1`);
    }
  });
  assert.deepEqual(bad, []);
});
