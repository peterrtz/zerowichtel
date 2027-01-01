// ZeroWichtel – Geschenkpapier aus dem eigenen Schlüssel (2.17).
//
// Das Muster hat 16 Hexziffern, je Ziffer eine Strichkachel: ein Feld aus 4 × 4 Kacheln, an der Mitte waagerecht und
// senkrecht gespiegelt und wiederholt. Ohne Spiegelung sähen alle Muster für das Auge gleich aus.
// Die Ziffern leitet der Browser per HKDF aus dem persönlichen Geheimnis ab (Teams: aus dem gemeinsamen Postfach). Rückwärts kommt man vom Muster nicht zum
// Schlüssel. Der echte Geheimtext wird nie gezeigt: Ein geteiltes Bildschirmfoto ließe sich sonst einer Zeile in der
// Datenbank zuordnen.
//
// Nicht mehr ändern: Reihenfolge und Form der Kacheln, Ableitung und Spiegelung legen fest, wie das Papier einer Person
// aussieht – auch nach Updates und nach einer Wiederherstellung (tests/js/pattern.test.mjs hält Beispiele fest).

import { hkdf, b64uDecode } from './crypto.js';

export const TILE = 24;
/** Kacheln als SVG-Pfade auf 24 × 24; höchstens drei Striche je Kachel, dichtere Streifen können flimmern. */
export const TILES = [
  'M0 12h24', 'M12 0v24', 'M24 0L0 24', 'M0 0L24 24',
  'M0 6h24M0 18h24', 'M6 0v24M18 0v24', 'M12 0L0 12M24 12L12 24', 'M12 0L24 12M0 12L12 24',
  'M0 4h24M0 12h24M0 20h24', 'M4 0v24M12 0v24M20 0v24', 'M8 0L0 8M24 0L0 24M24 16L16 24', 'M16 0L24 8M0 0L24 24M0 16L8 24',
  'M12 0L0 12', 'M24 12L12 24', 'M0 12h12v12', 'M12 0v12h12',
];

/** Papier ohne Person: Startseite, Verwaltung, Vorschau. */
export const NEUTRAL = '6b2a7c31d5e0942f';

/**
 * 16 Hexziffern aus einem oder mehreren Geheimnissen (base64url). Einzeln: das persönliche Geheimnis. Teams: Schlüssel und
 * Empfangs-Token des gemeinsamen Postfachs – das schenkende Team kennt nur den Schlüssel, der Server nur den Hash des
 * Tokens, also kann keiner von beiden allein das Papier berechnen.
 */
export async function paperCode(...secrets) {
  const bytes = await hkdf(new Uint8Array(secrets.flatMap((s) => [...b64uDecode(s)])), 'gift-paper', 8);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Kacheln eines Bogens: [{ x, y, d, flipX, flipY }], x und y in Kacheln; d = '' bei unbedrucktem Papier (code null). */
export function paperCells(code, cols, rows) {
  const fold = (c) => {
    const a = (c >= 0 ? c : -1 - c) % 8;
    return [a >= 4 ? 7 - a : a, (c < 0) !== (a >= 4)];
  };
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const [a, flipX] = fold(x - cols / 2);
      const [b, flipY] = fold(y - rows / 2);
      cells.push({ x, y, flipX, flipY, d: code ? TILES[parseInt(code[b * 4 + a], 16)] : '' });
    }
  }
  return cells;
}
