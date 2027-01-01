// 2.17: Geschenkpapier aus dem Schlüssel – bleibt über Versionen gleich, unterscheidet Personen, verrät nichts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TILES, TILE, paperCode, paperCells } from '../../public/js/lib/pattern.js';
import { b64uEncode, newKey } from '../../public/js/lib/crypto.js';

const key = (n) => b64uEncode(new Uint8Array(32).fill(n));

test('Gleicher Schlüssel, gleiches Papier – festgehalten, damit kein Update es ändert', async () => {
  assert.equal(await paperCode(key(1)), 'b67aa2b44e5b2b5b');
  assert.equal(await paperCode(key(2)), 'afafff193a575b87');
  assert.equal(TILES.length, 16);
  assert.equal(new Set(TILES).size, 16);
  assert.ok(TILES.every((d) => d.split('M').length - 1 <= 3), 'höchstens drei Striche je Kachel');
});

test('Team-Papier: erst Schlüssel und Empfangs-Token zusammen ergeben es', async () => {
  const both = await paperCode(key(1), key(2));
  assert.notEqual(both, await paperCode(key(1)));
  assert.notEqual(both, await paperCode(key(1), key(3)));
  assert.equal(both, await paperCode(key(1), key(2)));
});

test('1.000 Schlüssel ohne Dublette', async () => {
  const seen = new Set();
  for (let i = 0; i < 1000; i++) {
    const code = await paperCode(newKey());
    assert.match(code, /^[0-9a-f]{16}$/);
    seen.add(code);
  }
  assert.equal(seen.size, 1000);
});

test('Bogen: an der Mitte gespiegelt, jede Ziffer kommt vor, unbedruckt ohne Striche', () => {
  const code = '0123456789abcdef';
  const cells = paperCells(code, 12, 10);
  assert.equal(cells.length, 120);
  const at = (x, y) => cells[y * 12 + x];
  for (const c of cells) {
    const m = at(11 - c.x, c.y);
    assert.equal(m.d, c.d);
    assert.notEqual(m.flipX, c.flipX);
    const v = at(c.x, 9 - c.y);
    assert.equal(v.d, c.d);
    assert.notEqual(v.flipY, c.flipY);
  }
  assert.equal(new Set(cells.map((c) => c.d)).size, 16);
  assert.ok(paperCells(null, 4, 4).every((c) => c.d === ''));
  assert.equal(TILE, 24);
});
