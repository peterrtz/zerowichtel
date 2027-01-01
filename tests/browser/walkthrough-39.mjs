// Browser-Durchlauf 2.18: Anlass der Runde – Auswahl und Terminvorschlag beim Anlegen, Farben, Siegel und Texte auf allen
// Seiten, Seitenwechsel, Ändern in der Verwaltung, Runden ohne Anlass, nichts davon im Klartext auf dem Server.
import { deutsch, settle } from './lang.mjs';
import puppeteer from 'puppeteer-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { easterSunday } from '../../public/js/lib/occasions.js';
import { startServer } from '../helpers/server.mjs';

const CHROME = process.env.CHROME_PATH;
if (!CHROME) { console.log('CHROME_PATH nicht gesetzt – übersprungen.'); process.exit(0); }
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const srv = await startServer();
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu', ...(process.env.CHROME_ARGS ? process.env.CHROME_ARGS.split('|') : [])] });
const problems = [];
let steps = 0;
let axeChecks = 0;
const PHONE = { width: 390, height: 844, deviceScaleFactor: 1 };
const expect = (ok, text) => { if (!ok) problems.push(text); };

/** csp: echte CSP der App (Standard); nur für axe wird sie umgangen. */
async function newPage({ bypass = false } = {}) {
  const page = await deutsch(await (await browser.createBrowserContext()).newPage());
  if (bypass) await page.setBypassCSP(true);
  await page.setViewport(PHONE);
  page.bodies = [];
  page.on('request', (r) => { if (r.postData()) page.bodies.push(r.postData()); });
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) problems.push(`Konsole: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`Seitenfehler: ${e.message}`));
  page.on('dialog', (d) => d.accept(d.defaultValue()));
  return page;
}
const waitText = (page, s) => page.waitForFunction((x) => document.body.textContent.includes(x) && !document.querySelector('.loading'), { timeout: 10000, polling: 100 }, s);
async function clickText(page, label) {
  const ok = await page.evaluate((l) => { const el = [...document.querySelectorAll('button, a')].find((b) => b.textContent.trim() === l); el?.click(); return !!el; }, label);
  if (!ok) throw new Error(`Kein Element „${label}“`);
}
async function step(name, fn) { steps++; await fn(); console.log(`ok   ${name}`); }
async function axe(page, name) {
  if (!(await page.evaluate(() => typeof window.axe === 'object'))) await page.addScriptTag({ content: AXE });
  for (const value of ['light', 'dark']) {
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value }]);
    await settle(page);
    const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } })).violations.map((x) => `${x.id} (${x.nodes.length}×: ${x.nodes[0].target.join(' ')})`));
    axeChecks++;
    if (v.length) problems.push(`axe ${name} (${value}): ${v.join('; ')}`);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `v39-${name}-${value}.png`), fullPage: true });
  }
  await page.emulateMediaFeatures([]);
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const occ = (page) => page.evaluate(() => document.documentElement.dataset.occasion ?? null);
const fill = (page, sel) => page.$eval(sel, (e) => getComputedStyle(e).fill);
const YELLOW = 'rgb(245, 189, 31)';
const NIGHT = 'rgb(38, 50, 125)';
const TEAL = 'rgb(11, 107, 118)';
/** Feld zu einer Beschriftung. */
const byLabel = (page, label) => page.evaluateHandle((l) => document.getElementById([...document.querySelectorAll('label')].find((x) => x.textContent.replace(' *', '') === l).htmlFor), label);
const values = async (page) => Promise.all(['Anlass', 'Antwortfrist', 'Wunschfrist', 'Wichteldatum'].map(async (l) => (await byLabel(page, l)).evaluate((e) => e.value)));
const setDate = async (page, label, v) => (await byLabel(page, label)).evaluate((e, x) => { e.value = x; e.dispatchEvent(new Event('change', { bubbles: true })); }, v);
const choose = async (page, v) => page.select(`#${await (await byLabel(page, 'Anlass')).evaluate((e) => e.id)}`, v);
const FESTIVE = /Bescherung|Advent|Weihnacht|Türchen|Plätzchen/;
const noFestive = async (page, where) => {
  const text = await page.$eval('main', (m) => { const c = m.cloneNode(true); c.querySelectorAll('select').forEach((s) => s.remove()); return c.textContent; });
  const hit = FESTIVE.exec(text + await page.evaluate(() => [...document.querySelectorAll('#main-menu [aria-label]')].map((e) => e.ariaLabel).join(' ')));
  expect(!hit, `${where}: „${hit?.[0]}“ trotz anderem Anlass: … ${hit ? text.slice(Math.max(0, hit.index - 40), hit.index + 40) : ''}`);
};
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const now = new Date();
const year = now.getFullYear() + 1;
const [em, ed] = easterSunday(year);
const names = ['Anna', 'Ben', 'Cleo'];
const pages = {};
let admin;
let adminLink;

async function create(title) {
  const p = await newPage({ bypass: true });
  await p.goto(`${srv.base}/#neu`);
  await p.waitForSelector('form.form');
  await p.type('input[placeholder^="ZW-"]', srv.organizerCode());
  await p.type('input[placeholder^="z. B. Familien"]', title);
  return p;
}
const open = async (p, ready) => { await p.$eval('form.form', (f) => f.requestSubmit()); await waitText(p, ready); await clickText(p, 'Erledigt, ich habe den Link gesichert'); };

try {
  await step('Anlegen: Anlass und Termine schlagen sich gegenseitig vor, Eigenes bleibt stehen', async () => {
    admin = await create('Osterwichteln');
    // Datum wählt den Anlass vor
    for (const [d, want] of [[`${year}-12-24`, 'weihnachten'], [`${year}-07-10`, 'sommer'], [`${year}-10-10`, 'ohne'], [iso(new Date(year, em - 1, ed)), 'ostern']]) {
      await setDate(admin, 'Wichteldatum', d);
      expect((await values(admin))[0] === want, `${d}: Anlass ${(await values(admin))[0]} statt ${want}`);
      expect(await admin.$eval('.occasion-preview', (e) => e.dataset.occasion) === want, `${d}: Vorschau zeigt einen anderen Anlass`);
    }
    // Selbst gewählte Termine ändert die Auswahl nicht
    const before = (await values(admin)).slice(1).join();
    await choose(admin, 'sommer');
    expect((await values(admin)).slice(1).join() === before, 'Anlass hat selbst gewählte Termine geändert');
    await setDate(admin, 'Wichteldatum', `${year}-12-24`);
    expect((await values(admin))[0] === 'sommer', 'Datum hat den selbst gewählten Anlass geändert');
    expect(await occ(admin) === null, 'Anlegen-Seite färbt schon die ganze Seite');
  });

  await step('Anlegen ohne eigene Termine: Ostern setzt Ostersonntag, Sommerfest lässt sie leer und fragt nach', async () => {
    await admin.close();
    admin = await create('Osterwichteln');
    await choose(admin, 'sommer');
    expect((await values(admin)).slice(1).join('') === '', `Sommerfest schlägt Termine vor: ${await values(admin)}`);
    await admin.$eval('form.form', (f) => f.requestSubmit());
    await waitText(admin, 'Bitte alle Termine ausfüllen.');
    await choose(admin, 'ostern');
    expect(await admin.$$eval('input[type=date][aria-invalid]', (x) => x.filter((i) => i.value).length) === 0, 'Vorgeschlagene Termine noch als Fehler markiert');
    const [, r, w, e] = await values(admin);
    const [m, d] = e ? easterSunday(Number(e.slice(0, 4))) : [];
    // Kurz vor Ostern gibt es keinen Vorschlag; dann hier von Hand
    if (e) expect(e.slice(5) === `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` && r < w && w < e, `Ostern schlägt ${[r, w, e]} vor`);
    else for (const [l, n] of [['Antwortfrist', 20], ['Wunschfrist', 25], ['Wichteldatum', 30]]) await setDate(admin, l, iso(new Date(now.getTime() + n * 86400000)));
    expect(await fill(admin, '.occasion-preview .bg') === YELLOW, 'Vorschau ist nicht gelb');
    expect(!!(await admin.$('.occasion-preview .seal-sign')), 'Vorschau ohne Siegelzeichen');
    await admin.setViewport({ ...PHONE, width: 320 });
    expect(await overflow(admin) <= 0, 'Anlegen scrollt bei 320 px seitlich');
    await admin.setViewport(PHONE);
    await axe(admin, 'anlegen');
    await open(admin, 'Zuerst: Admin-Link sichern');
    adminLink = await admin.evaluate(() => location.hash);
    expect(await occ(admin) === 'ostern', `Verwaltung: Anlass ${await occ(admin)}`);
    await noFestive(admin, 'Verwaltung, neu');
  });

  await step('Der Server erfährt den Anlass nicht', async () => {
    const sent = admin.bodies.filter((b) => b.includes('metaCt') || b.includes('meta'));
    expect(sent.length > 0, 'Anlegen nicht beobachtet');
    expect(!admin.bodies.some((b) => /ostern|occasion/i.test(b)), 'Anlass im Klartext übertragen');
    expect(!/ostern|occasion/i.test(srv.sql('SELECT * FROM rounds')), 'Anlass im Klartext in der Datenbank');
  });

  await step('Einladung, Zugang und Personenseite: Farben, Siegel und Texte zu Ostern', async () => {
    for (const n of names) {
      await admin.waitForSelector('.add-person input');
      await admin.type('.add-person input', n);
      await admin.$eval('.add-person', (f) => f.requestSubmit());
      await admin.waitForFunction((x) => [...document.querySelectorAll('.person-name')].some((e) => e.textContent === x), { polling: 100 }, n);
    }
    const invites = await admin.evaluate(() => Object.fromEntries([...document.querySelectorAll('.person')].map((li) => [li.querySelector('.person-name').textContent, [...li.querySelectorAll('a')].find((a) => a.textContent === 'Selbst hier öffnen').getAttribute('href')])));
    await admin.evaluate(() => document.querySelectorAll('main details').forEach((d) => { d.open = true; }));
    await admin.click('#album-on');
    await admin.evaluate(() => [...document.querySelectorAll('#adventsalbum-admin button')].find((b) => b.textContent === 'Speichern').click());
    await waitText(admin, 'Gespeichert.');
    for (const n of names) {
      const p = await newPage({ bypass: true });
      pages[n] = p;
      await p.goto(`${srv.base}/${invites[n]}`);
      await waitText(p, 'Du bist eingeladen.');
      expect(await occ(p) === 'ostern' && await fill(p, '.parcel .bg') === YELLOW, `${n}: Einladung nicht in Osterfarben`);
      expect(await p.evaluate(() => document.body.textContent.includes('Übergabe am')), `${n}: Einladung ohne „Übergabe am“`);
      await noFestive(p, 'Einladung');
      if (n === 'Anna') await axe(p, 'einladung');
      await clickText(p, 'Einladung annehmen');
      await waitText(p, 'Das ist dein Geschenkpapier.');
      await clickText(p, 'Erledigt, mein Zugang ist gesichert');
      await waitText(p, 'Bist du dabei?');
      await clickText(p, 'Ich bin dabei');
      await waitText(p, 'Deine Antwort: dabei');
      await waitText(p, 'bis zur Geschenkübergabe.');
      await noFestive(p, 'Personenseite vor der Ziehung');
    }
    expect(await pages.Anna.evaluate(() => document.body.textContent.includes('Fotoalbum')), 'Album heißt nicht Fotoalbum');
    await pages.Anna.click('#menu-toggle');
    expect(!!(await pages.Anna.$('#section-nav [aria-label="Fotoalbum"]')), 'Menü: Album heißt nicht Fotoalbum');
    await pages.Anna.keyboard.press('Escape');
    await axe(pages.Anna, 'vorher');
  });

  await step('Nach der Ziehung: gelbes Päckchen mit Ei, Name in Violett, Verwaltung ebenso', async () => {
    await admin.reload();
    await waitText(admin, 'Jetzt auslosen');
    await clickText(admin, 'Jetzt auslosen');
    await waitText(admin, 'Schon nachgesehen');
    await noFestive(admin, 'Verwaltung nach der Ziehung');
    expect(await fill(admin, '.parcels .bg') === YELLOW, 'Verwaltung: Päckchen nicht gelb');
    const p = pages.Anna;
    await p.reload();
    await p.waitForSelector('.gift .seal-sign');
    await noFestive(p, 'Personenseite mit Päckchen');
    await axe(p, 'paeckchen');
    await p.click('.gift');
    await p.waitForSelector('.reveal-name');
    expect(await p.$eval('.reveal-name', (e) => getComputedStyle(e).color) === 'rgb(91, 58, 145)', 'Name nicht violett');
    await noFestive(p, 'ausgepackt');
    await p.evaluate(() => document.querySelectorAll('main details').forEach((d) => { d.open = true; }));
    await axe(p, 'ausgepackt');
  });

  await step('Englisch: auch dort weder Christmas noch Advent', async () => {
    const p = pages.Ben;
    await p.evaluate(() => localStorage.setItem('zw.lang', 'en'));
    await p.reload();
    await p.waitForSelector('.gift');
    const text = await p.$eval('main', (m) => m.textContent);
    expect(/gift exchange/i.test(text) && !/christmas|advent|bescherung|übergabe/i.test(text), `Englisch: ${/.{30}(christmas|advent|bescherung|übergabe).{30}/i.exec(text)?.[0]}`);
  });

  await step('Wiederherstellungsbild trägt die Farben des Anlasses', async () => {
    const pixel = await pages.Anna.evaluate(async () => {
      const { recoveryPng } = await import('/js/lib/recovery-image.js');
      const bmp = await createImageBitmap(await recoveryPng({ title: 'T', name: 'N', code: 'A'.repeat(32), link: 'https://demo.example/#x' }));
      const c = new OffscreenCanvas(bmp.width, 132).getContext('2d');
      c.drawImage(bmp, 0, 0);
      const count = {};
      const d = c.getImageData(0, 0, bmp.width, 132).data;
      for (let i = 0; i < d.length; i += 4) { const k = `${d[i]},${d[i + 1]},${d[i + 2]}`; count[k] = (count[k] ?? 0) + 1; }
      return Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);
    });
    expect(pixel[0] === '245,189,31' && pixel[1] === '255,248,234', `Bild: ${pixel}`);
  });

  await step('Seitenwechsel: Startseite wieder neutral, zurück in der Runde wieder Ostern', async () => {
    const p = pages.Anna;
    await p.evaluate(() => { location.hash = '#'; });
    await p.waitForSelector('.hero-strip .seal-die');
    expect(await occ(p) === null && await fill(p, '.hero-strip .bg') === NIGHT, 'Startseite nicht neutral');
    await p.goBack();
    await p.waitForSelector('.reveal-name');
    expect(await occ(p) === 'ostern', 'Nach „Zurück“ fehlt der Anlass');
  });

  await step('Verwaltung: Anlass ändern wirkt bei allen; andere Änderungen lassen ihn stehen', async () => {
    const edit = async (fn) => {
      await admin.reload();
      await admin.waitForFunction(() => [...document.querySelectorAll('main h2')].some((e) => e.textContent === 'Runde bearbeiten'), { polling: 100 });
      await admin.evaluate(() => document.querySelectorAll('main details').forEach((d) => { d.open = true; }));
      await fn();
      await clickText(admin, 'Änderungen speichern');
      await waitText(admin, 'Gespeichert.');
    };
    await edit(async () => (await byLabel(admin, 'Titel')).evaluate((e) => { e.value = 'Neuer Titel'; }));
    await pages.Anna.reload();
    await waitText(pages.Anna, 'Neuer Titel');
    expect(await occ(pages.Anna) === 'ostern', 'Titel geändert, Anlass verloren');
    await edit(() => choose(admin, 'sommer'));
    await pages.Anna.reload();
    await pages.Anna.waitForSelector('.reveal-strip .bg');
    expect(await occ(pages.Anna) === 'sommer' && await fill(pages.Anna, '.reveal-strip .bg') === TEAL, 'Sommerfest kommt nicht an');
    await axe(pages.Anna, 'sommer');
    await edit(() => choose(admin, 'weihnachten'));
    await pages.Anna.reload();
    await waitText(pages.Anna, 'bis zur Bescherung.');
    expect(await pages.Anna.evaluate(() => document.body.textContent.includes('Adventsalbum')), 'Zu Weihnachten heißt es wieder Adventsalbum');
  });

  await step('Runde von vor 2.18 (ohne Anlass): Farben, Würfelsiegel und Texte wie bisher', async () => {
    // Angaben ohne Anlass speichern, wie es die vorige Version tat
    await admin.evaluate(async (hash) => {
      const M = await import('/js/lib/model.js');
      const { parseFragment } = await import('/js/lib/links.js');
      const ctx = parseFragment(hash);
      const { meta } = await M.loadAdmin(ctx);
      const { occasion, ...old } = meta;
      if (!occasion) throw new Error('kein Anlass');
      await M.updateRound(ctx, { meta: old });
    }, adminLink);
    const p = pages.Ben;
    await p.evaluate(() => localStorage.setItem('zw.lang', 'de'));
    await p.reload();
    await p.waitForSelector('.gift .seal-die');
    expect(await occ(p) === null && await fill(p, '.gift .bg') === NIGHT, 'alte Runde sieht anders aus');
    await waitText(p, 'bis zur Bescherung.');
    // Andere Änderungen in der Verwaltung machen daraus nicht stillschweigend eine Runde mit Anlass
    await admin.reload();
    await admin.waitForFunction(() => [...document.querySelectorAll('main h2')].some((e) => e.textContent === 'Runde bearbeiten'), { polling: 100 });
    await admin.evaluate(() => document.querySelectorAll('main details').forEach((d) => { d.open = true; }));
    await clickText(admin, 'Änderungen speichern');
    await waitText(admin, 'Gespeichert.');
    await p.reload();
    await p.waitForSelector('.gift .seal-die');
    expect(await occ(p) === null, 'Speichern hat einen Anlass gesetzt');
  });
} catch (e) {
  problems.push(`Abbruch: ${e.stack || e.message}`);
} finally {
  await browser.close();
  srv.stop();
}
if (problems.length) {
  console.log(`\n${problems.length} Problem(e):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`\n${steps} Schritte ohne Probleme (${axeChecks} axe-Prüfungen).`);
