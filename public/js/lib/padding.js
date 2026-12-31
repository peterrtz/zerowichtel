// ZeroWichtel – Klartexte vor dem Verschlüsseln auf feste Größen auffüllen (2.15).
//
// AES-GCM verbirgt den Inhalt, nicht die Länge. Ohne Auffüllen konnte der Server ablesen, wie lang ein Name, eine
// Wunschliste oder eine Nachricht ist – und weil die versiegelte Zuordnung den Namen der beschenkten Person enthält,
// in kleinen Runden sogar eingrenzen, wer wen beschenkt.
//
// Aufgefüllt wird das JSON mit Leerzeichen am Ende. JSON.parse überliest sie: Ältere App-Versionen lesen neue Daten
// und neue Versionen alte. Kein neues Format, keine Migration; alte Chiffretexte bekommen die feste Größe beim
// nächsten Speichern.

/**
 * Feldart (erster Teil der AAD) → [Mindestgröße, Höchstgröße] in Byte Klartext. Dazwischen Verdopplung.
 * Die Höchstgröße passt immer unter die Grenze des Servers (L in server/app.mjs; geprüft in padding.test.mjs).
 */
export const PAD = {
  name: [256, 256],
  assign: [320, 320],
  mailbox: [160, 160],
  meta: [1024, 17920],
  admin: [1024, 44928],
  teams: [1024, 5952],
  team: [96, 96],
  invite: [64, 64],
  join: [64, 64],
  recovery: [256, 256],
  email: [320, 320],
  orgemail: [320, 320],
  done: [64, 64],
  wish: [2048, 24576],
  mbwish: [2048, 24576],
  msg: [1024, 2176],
  hint: [1024, 1408],
  mix: [1024, 2944],
  photo: [512, 1728],
  q: [1024, 4416],
  qown: [1024, 4416],
  qownanon: [1024, 4416],
  qa: [1024, 4416],
  ann: [1024, 6144],
};

/** Zielgröße für len Byte einer Feldart. Unbekannte Feldart oder schon über der Höchstgröße: unverändert. */
export function paddedSize(kind, len) {
  const range = Object.hasOwn(PAD, kind) ? PAD[kind] : null;
  if (!range || len > range[1]) return len;
  let size = range[0];
  while (size < len) size *= 2;
  return Math.min(size, range[1]);
}

/** Bytes mit Leerzeichen auf size auffüllen. */
export function padBytes(bytes, size) {
  if (size <= bytes.length) return bytes;
  const out = new Uint8Array(size).fill(0x20);
  out.set(bytes);
  return out;
}

/** Gemeinsame Größe für mehrere Werte, deren Länge untereinander nichts verraten soll (Team-Zuordnungen). */
export function commonSize(values, step = 128) {
  const te = new TextEncoder();
  return Math.ceil(Math.max(0, ...values.map((v) => te.encode(JSON.stringify(v)).length)) / step) * step;
}
