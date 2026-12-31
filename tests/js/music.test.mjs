// 2.15: Hintergrundmusik kommt vom Betreiber, nicht aus dem Repository oder Paket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeConfig } from '../../server/config.mjs';
import { loadMusic, loadStatic } from '../../server/http.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const base = { db_path: 'x.sqlite', server_key: Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString('base64') };
const music = (m) => normalizeConfig({ ...base, music: m }, '/etc/zw').music;

test('Repository und App enthalten keine Audiodatei', () => {
  const audio = (f) => /\.(mp3|m4a|ogg|opus|wav|aac|flac)$/i.test(f);
  assert.deepEqual([...loadStatic(join(ROOT, 'public')).keys()].filter(audio), []);
  let files;
  try { files = execFileSync('git', ['ls-files'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n'); } catch { return; }
  assert.deepEqual(files.filter(audio), []);
});

test('Musik in config.json: nur ein Dateiname im selben Ordner, nur https-Links', () => {
  assert.equal(normalizeConfig(base).music, null);
  assert.equal(music({ file: 'music.mp3' }).path, '/etc/zw/music.mp3');
  for (const file of ['../config.json', '/etc/passwd', 'a/b.mp3', 'config.json', '..mp3', '.mp3', '', null, 'x.mp3\n']) assert.equal(music({ file }), null, String(file));
  const m = music({ file: 'a.ogg', author: ' A\n B ', author_url: 'javascript:alert(1)', source_url: 'http://x.example', license_url: 'https://x.example/l' });
  assert.deepEqual([m.author, m.author_url, m.source_url, m.license_url], ['A B', '', '', 'https://x.example/l']);
});

test('Musikdatei laden: fehlend, leer oder zu groß → ohne Musik weiter', (t) => {
  t.mock.method(console, 'error', () => {});
  const dir = mkdtempSync(join(tmpdir(), 'zw-music-'));
  try {
    const at = (name, size) => { writeFileSync(join(dir, name), Buffer.alloc(size, 1)); return loadMusic({ path: join(dir, name) }); };
    assert.equal(loadMusic(null), null);
    assert.equal(loadMusic({ path: join(dir, 'fehlt.mp3') }), null);
    assert.equal(at('leer.mp3', 0), null);
    assert.equal(at('gross.mp3', 10 * 1024 * 1024 + 1), null);
    assert.equal(at('gut.MP3', 100).type, 'audio/mpeg');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
