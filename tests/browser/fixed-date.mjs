// Browser-Durchläufe an festen Tagen: Inhalte, die nur zu bestimmten Zeiten erscheinen (Adventstürchen), würden sonst
// nur zufällig geprüft – der Kontrastfehler am Türchen fiel erst im Dezember auf.
// Aufruf: node tests/browser/fixed-date.mjs [Datum …]
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (!process.env.CHROME_PATH) { console.log('CHROME_PATH nicht gesetzt – übersprungen.'); process.exit(0); }
const dir = new URL('.', import.meta.url);
const file = (rel) => fileURLToPath(new URL(rel, dir));
const year = new Date().getFullYear();
// Zweistellige Adventstage: axe bewertet den Kontrast einzelner Zeichen nicht, am 1.–9. bliebe ein Fehler unbemerkt.
const days = process.argv.slice(2).length ? process.argv.slice(2) : [`${year}-12-10`, `${year}-12-24`, `${year}-07-15`];
const RUNS = ['walkthrough-25.mjs', 'walkthrough-34.mjs', 'walkthrough-35.mjs', 'walkthrough-36.mjs', 'walkthrough-37.mjs', 'walkthrough-38.mjs', 'walkthrough-39.mjs', 'a11y.mjs'];
let failed = 0;
for (const day of days) {
  const offset = Date.parse(`${day}T09:00:00`) - Date.now();
  if (!Number.isFinite(offset)) throw new Error(`Ungültiges Datum: ${day}`);
  for (const run of RUNS) {
    console.log(`\n=== ${day} · ${run}`);
    const r = spawnSync(process.execPath, [file(run)], {
      stdio: 'inherit',
      env: { ...process.env, ZW_FAKE_OFFSET: String(offset), NODE_OPTIONS: `--import ${new URL('../helpers/fake-date.mjs', dir).href}` },
    });
    if (r.status !== 0) failed++;
  }
}
console.log(failed ? `\n${failed} Durchläufe fehlgeschlagen.` : `\n${days.length * RUNS.length} Durchläufe an ${days.length} festen Tagen ohne Probleme.`);
process.exit(failed ? 1 : 0);
