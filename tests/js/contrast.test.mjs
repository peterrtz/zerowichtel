// 2.16: Kontraste der Farbvariablen, gerechnet nach WCAG 2.x aus app.css – Schrift mindestens 4,5:1, Feldrahmen 3:1,
// jeweils auf jedem Grund, auf dem die Farbe steht, in hell und dunkel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../public/css/app.css', import.meta.url), 'utf8');
/** Alle Blöcke mit vollständiger Palette: hell, dunkel nach Gerät, dunkel gewählt (ohne die Druckfarben). */
const themes = [...css.matchAll(/\{([^{}]*--paper:[^{}]*)\}/g)].map((m) => Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((x) => [x[1], x[2]]))).filter((v) => v['field-line']);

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
    ...['ink', 'ink-2', 'link', 'mark', 'err'].flatMap((c) => grounds.map((g) => [c, g, 4.5])),
    ...grounds.map((g) => ['field-line', g, 3]), ['field-line', 'field', 3], ['ink-2', 'field', 4.5],
    ...grounds.map((g) => ['focus', g, 3]),
    ['ok', 'surface', 4.5], ['warn', 'surface', 4.5], ['ok', 'ok-soft', 3], ['warn', 'warn-soft', 3],
    ['ink', 'ok-soft', 4.5], ['ink', 'warn-soft', 4.5], ['ink-2', 'warn-soft', 4.5], ['ink-2', 'ok-soft', 4.5],
    ['btn-ink', 'btn', 4.5], ['btn-ink', 'btn-hover', 4.5], ['btn', 'paper', 3], ['mark-ink', 'mark', 4.5], ['paper', 'mark', 4.5], ['paper', 'err', 4.5],
    ['white', 'mine', 4.5],
    // Päckchen, in beiden Designs gleich
    ['band-ink', 'band', 4.5], ['gift-name', 'band', 4.5], ['band-focus', 'band', 3], ['wrap-line', 'wrap', 3], ['seal', 'band', 3], ['band', 'wrap', 3],
  ];
  const bad = [];
  themes.forEach((own, i) => {
    const v = { ...themes[0], ...own, white: '#ffffff' };
    for (const [c, g, min] of pairs) {
      assert.ok(v[c] && v[g], `Variable fehlt: ${c} oder ${g}`);
      const x = contrast(v[c], v[g]);
      if (x < min) bad.push(`${i ? 'dunkel' : 'hell'}: --${c} auf --${g} ${x.toFixed(2)}:1 statt ${min}:1`);
    }
  });
  assert.deepEqual(bad, []);
});

test('Anlässe (2.18): Kontraste am Päckchen, jeder Anlass mit allen Farben', () => {
  const sets = [...css.matchAll(/\n\[data-occasion(?:="(\w+)")?\] \{([^}]*)\}/g)].map((m) => [m[1] ?? 'Vorgabe', Object.fromEntries([...m[2].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6}|transparent)/g)].map((x) => [x[1], x[2]]))]);
  assert.deepEqual(sets.map(([n]) => n), ['Vorgabe', 'ostern', 'sommer']);
  for (const k of Object.keys(sets[0][1])) if (k !== 'band-edge') assert.equal(sets[0][1][k], themes[0][k], `Vorgabe wie ohne Anlass: --${k}`);
  for (const [name, v] of sets) {
    assert.deepEqual(Object.keys(v), Object.keys(sets[0][1]), name);
    const c = { ...themes[0], ...v };
    for (const [a, b, min] of [['band-ink', 'band', 4.5], ['gift-name', 'band', 4.5], ['band-focus', 'band', 3], ['wrap-line', 'wrap', 3], ['seal', 'band', 3]]) {
      assert.ok(contrast(c[a], c[b]) >= min, `${name}: --${a} auf --${b} ${contrast(c[a], c[b]).toFixed(2)}:1 statt ${min}:1`);
    }
    // Band auf Papier: hebt sich selbst ab oder hat eine Kante, die es tut
    const edge = c['band-edge'];
    assert.ok(edge === 'transparent' ? contrast(c.band, c.wrap) >= 3 : contrast(edge, c.band) >= 3 && contrast(edge, c.wrap) >= 3, `${name}: Band auf Papier`);
  }
});
