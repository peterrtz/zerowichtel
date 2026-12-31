#!/usr/bin/env node
// Beschreibung für ein GitHub-Release: Abschnitt der Version aus dem CHANGELOG, Links und Prüfsumme des Pakets.
//   node bin/release-notes.mjs v2.15.0      (nach „npm run release“)
// Bricht ab, wenn Tag, Version im Code und CHANGELOG nicht zusammenpassen oder das Paket fehlt.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'https://github.com/peterrtz/zerowichtel';

export function changelogSection(text, version) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l === `## ${version}` || l.startsWith(`## ${version} `));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n').trim() || null;
}

export function releaseNotes({ tag, version, changelog, zipName, sha256 }) {
  if (tag !== `v${version}`) throw new Error(`Tag ${tag} passt nicht zur Version ${version} im Code.`);
  const section = changelogSection(changelog, version);
  if (!section) throw new Error(`Kein Abschnitt „## ${version}“ im CHANGELOG.`);
  return `${section}

Alle Änderungen: [CHANGELOG.md](${REPO}/blob/${tag}/CHANGELOG.md) · Update: [docs/INSTALL-DOCKER-CADDY.md](${REPO}/blob/${tag}/docs/INSTALL-DOCKER-CADDY.md)

**SHA-256** \`${zipName}\`
\`\`\`
${sha256}
\`\`\`
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const version = readFileSync(join(ROOT, 'server/app.mjs'), 'utf8').match(/VERSION = '([^']+)'/)[1];
    const zipName = `zerowichtel-${version}.zip`;
    const zip = join(ROOT, 'dist', zipName);
    if (!existsSync(zip)) throw new Error(`dist/${zipName} fehlt – erst „npm run release“ ausführen.`);
    process.stdout.write(releaseNotes({
      tag: process.argv[2] ?? '', version, zipName,
      changelog: readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8'),
      sha256: createHash('sha256').update(readFileSync(zip)).digest('hex'),
    }));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
