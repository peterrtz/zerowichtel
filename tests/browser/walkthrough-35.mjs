// Browser-Durchlauf 2.15: Personenseite je Phase (Reihenfolge, Seitenlänge), eigene Zeitleiste, ein Hauptknopf bei den
// Wünschen, Rückmeldung am Knopf statt schwebender Meldung, eingeklappte Karten, Schneefall im Menü,
// „Nachricht an alle“ erst mit Teilnehmenden. axe, 320 px und 200 % Zoom in jeder Phase.
import { deutsch, settle, openCards } from './lang.mjs';
import puppeteer from 'puppeteer-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { startServer } from '../helpers/server.mjs';

const CHROME = process.env.CHROME_PATH;
if (!CHROME) { console.log('CHROME_PATH nicht gesetzt – übersprungen.'); process.exit(0); }
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

const srv = await startServer();
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu', ...(process.env.CHROME_ARGS ? process.env.CHROME_ARGS.split('|') : [])] });
const problems = [];
let axeChecks = 0;
let steps = 0;
let shots = 0;
const PHONE = { width: 390, height: 844, deviceScaleFactor: 1 };
const expect = (ok, text) => { if (!ok) problems.push(text); };

async function newPage() {
  const page = await deutsch(await (await browser.createBrowserContext()).newPage());
  await page.setBypassCSP(true); // nur, damit axe eingebunden werden kann
  await page.setViewport(PHONE);
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d|ERR_INTERNET_DISCONNECTED/.test(m.text())) problems.push(`Konsole: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`Seitenfehler: ${e.message}`));
  page.on('dialog', (d) => d.accept(d.defaultValue()));
  return page;
}
const waitText = (page, s, timeout = 10000) => page.waitForFunction((x) => document.body.textContent.includes(x), { timeout, polling: 100 }, s);
async function clickText(page, label, within = 'body') {
  const ok = await page.evaluate((l, w) => {
    const el = [...document.querySelector(w).querySelectorAll('button, a, summary')].find((b) => b.textContent.trim() === l);
    if (el) el.click();
    return !!el;
  }, label, within);
  if (!ok) throw new Error(`Kein Element „${label}“`);
}
async function step(name, fn) {
  steps++;
  await fn();
  console.log(`ok   ${name}`);
}
/** Karten der Seite in Anzeigereihenfolge; eingeklappte mit „+“ davor. */
const cards = (page) => page.evaluate(() => [...document.querySelectorAll('main .card')].filter((c) => !c.parentElement.closest('.card')).map((c) => {
  const title = c.matches('.card-reveal') ? 'Dein Wichtel' : (c.querySelector('h2, summary')?.textContent ?? '').trim();
  return (c.tagName === 'DETAILS' && !c.open ? '+' : '') + title;
}));
const pageHeight = (page) => page.evaluate(() => document.documentElement.scrollHeight);
const waitCards = (page, first) => page.waitForFunction((x) => [...document.querySelectorAll('main .card')].some((c) => c.textContent.includes(x)) && !document.querySelector('.loading'), { polling: 100, timeout: 10000 }, first);

/** axe in hell und dunkel, kein seitliches Scrollen bei 320 px und bei 200 % Zoom (1280 px → 640 CSS-px). */
async function check(page, name) {
  if (!(await page.evaluate(() => typeof window.axe === 'object'))) await page.addScriptTag({ content: AXE });
  for (const scheme of ['light', 'dark']) {
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
    await settle(page);
    const v = await page.evaluate(async () => (await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
    })).violations.map((x) => `${x.id} (${x.nodes.length}×: ${x.nodes[0].target.join(' ')})`));
    axeChecks++;
    if (v.length) problems.push(`axe ${name} (${scheme}): ${v.join('; ')}`);
  }
  await page.emulateMediaFeatures([]);
  for (const vp of [{ width: 320, height: 640, deviceScaleFactor: 1 }, { width: 640, height: 400, deviceScaleFactor: 2 }]) {
    await page.setViewport(vp);
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(r.sw <= r.cw + 1, `${name}: seitliches Scrollen bei ${vp.width} px (${r.sw} > ${r.cw})`);
    // 2.15.1: Bedienelemente kleben nicht am Text darüber, Knöpfe werden nicht zu Kugeln, Listentexte stehen neben der Nummer
    const layout = await page.evaluate(() => {
      const vis = (e) => e.getClientRects().length > 0;
      const box = (e) => e.getBoundingClientRect();
      const bad = [];
      for (const p of document.querySelectorAll('main p.hint')) {
        const n = p.nextElementSibling;
        if (n && vis(p) && vis(n) && n.matches('.field, .btn, .check, label, .form-actions, .inline-form, .mode-pick') && box(n).top - box(p).bottom < 8) bad.push(`klebt: ${n.textContent.trim().slice(0, 30)}`);
      }
      for (const b of document.querySelectorAll('main .btn')) if (vis(b) && box(b).height > 70) bad.push(`Knopf ${Math.round(box(b).height)} px hoch: ${b.textContent.trim()}`);
      for (const li of document.querySelectorAll('.checklist li')) if (vis(li) && box(li.querySelector('.check-mark').nextElementSibling).left < box(li.querySelector('.check-mark')).right) bad.push(`Checkliste: ${li.textContent.trim()}`);
      return bad;
    });
    expect(layout.length === 0, `${name} (${vp.width} px): ${layout.join('; ')}`);
    if (SHOTS && vp.width === 320) await page.screenshot({ path: join(SHOTS, `v35-${String(++shots).padStart(2, '0')}-${name}-320.png`), fullPage: true });
  }
  await page.setViewport(PHONE);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `v35-${String(++shots).padStart(2, '0')}-${name}.png`), fullPage: true });
}

/** Die Rückmeldung steht sichtbar beim Knopf, im sichtbaren Bereich, und nichts schwebt über der Seite. */
async function noteAt(page, text, where) {
  await page.waitForFunction((x) => [...document.querySelectorAll('.action-note')].some((n) => n.textContent.includes(x)) && !document.querySelector('.loading'), { polling: 50, timeout: 10000 }, text);
  const r = await page.evaluate((x) => {
    const n = [...document.querySelectorAll('.action-note')].find((e) => e.textContent.includes(x));
    const b = n.getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return { inView: b.top >= 0 && b.bottom <= innerHeight, visible: b.height > 0 && getComputedStyle(n).position === 'static', free: !!hit && (n.contains(hit) || hit === n), title: n.closest('.card-reveal') ? 'Dein Wichtel' : n.closest('.card')?.querySelector('h2, summary')?.textContent ?? '', toasts: [...document.querySelectorAll('.toast')].filter((e) => e.textContent.includes(x)).length };
  }, text);
  expect(r.visible && r.free, `„${text}“ ist nicht sichtbar oder verdeckt: ${JSON.stringify(r)}`);
  expect(r.inView, `„${text}“ liegt außerhalb des sichtbaren Bereichs`);
  expect(r.title.includes(where), `„${text}“ steht in „${r.title}“ statt „${where}“`);
  expect(r.toasts === 0, `„${text}“: zusätzlich schwebende Meldung`);
}
const clickAt = (page, label, within) => page.evaluate((l, w) => {
  const el = [...document.querySelector(w).querySelectorAll('button')].find((b) => b.textContent.trim() === l);
  el.scrollIntoView({ block: 'center' });
  el.click();
}, label, within);
const next = (page) => page.$eval('.tl-next', (e) => ({ step: e.dataset.step, chip: e.querySelector('.tl-chip').textContent }));
const heights = {};
/** Abstand der Oberkante vom Seitenanfang (erster sichtbarer Treffer). */
const topOf = (page, sel, text = null) => page.evaluate((x, l) => {
  const el = [...document.querySelectorAll(x)].find((e) => e.checkVisibility({ contentVisibilityAuto: true }) && (l === null || e.textContent.trim() === l));
  return el ? Math.round(el.getBoundingClientRect().top + scrollY) : null;
}, sel, text);

try {
  const admin = await newPage();
  const names = ['Anna', 'Ben', 'Cleo'];
  let invites = {};
  await step('Verwaltung: „Nachricht an alle“ erst, wenn jemand eingetragen ist', async () => {
    await admin.goto(`${srv.base}/#neu`);
    await admin.waitForSelector('form.form');
    await admin.type('input[placeholder^="ZW-"]', srv.organizerCode());
    await admin.type('input[placeholder^="z. B. Familien"]', 'Phasenrunde');
    await admin.$eval('form.form textarea', (x) => { x.value = 'Treffpunkt: 18 Uhr im Wohnzimmer'; x.dispatchEvent(new Event('input', { bubbles: true })); });
    await admin.$eval('form.form', (f) => f.requestSubmit());
    await waitText(admin, 'Zuerst: Admin-Link sichern');
    expect(!(await cards(admin)).some((c) => c.includes('Nachricht an alle')), '„Nachricht an alle“ schon ohne Teilnehmende');
    await clickText(admin, 'Erledigt, ich habe den Link gesichert');
    for (const name of names) {
      await admin.waitForSelector('.add-person input');
      await admin.type('.add-person input', name);
      await admin.$eval('.add-person', (f) => { f.scrollIntoView({ block: 'center' }); f.requestSubmit(); });
      await admin.waitForFunction((x) => [...document.querySelectorAll('.person-name')].some((e) => e.textContent === x), { polling: 100 }, name);
    }
    await noteAt(admin, 'Hinzugefügt – jetzt einladen.', 'Teilnehmende');
    await check(admin, 'Verwaltung');
    await openCards(admin);
    await check(admin, 'Verwaltung, aufgeklappt');
    expect((await cards(admin)).some((c) => c.includes('Nachricht an alle')), '„Nachricht an alle“ fehlt mit Teilnehmenden');
    invites = await admin.evaluate(() => Object.fromEntries([...document.querySelectorAll('.person')].map((li) => [
      li.querySelector('.person-name').textContent,
      [...li.querySelectorAll('a')].find((a) => a.textContent === 'Selbst hier öffnen').getAttribute('href'),
    ])));
  });

  const anna = await newPage();
  const others = {};
  let held = null; // zurückgehaltene Anfragen (siehe „Cleo sagt zu“)
  await step('Phase 1 – vor der Antwort: Einladung, Zugang, Zusage oben; Mixtape und Album noch nicht', async () => {
    await anna.goto(`${srv.base}/${invites.Anna}`);
    await waitText(anna, 'Hallo Anna!');
    await clickText(anna, 'Einladung annehmen');
    await waitCards(anna, 'Zugang sichern');
    const c = await cards(anna);
    expect(c.slice(0, 4).join('|') === 'Was jetzt?|Zugang sichern|Bist du dabei?|', `Reihenfolge vor der Antwort: ${c.join(' / ')}`);
    expect(c[4] === 'Dein Weg' && c.slice(5).every((x) => x.startsWith('+')), `Unter „Mehr“ ist etwas aufgeklappt: ${c.join(' / ')}`);
    expect(!c.some((x) => /Mixtape|Album/.test(x)), 'Mixtape oder Album schon vor der Antwort');
    const n = await next(anna);
    expect(n.step === 'zusage' && n.chip === 'Dein nächster Schritt', `Nächster Schritt: ${JSON.stringify(n)}`);
    expect(await anna.$eval('.countdown-line', (e) => /Noch \d+ Tag/.test(e.textContent)), 'Countdown-Zeile fehlt');
    // 2.16: Zusage spätestens auf dem zweiten Bildschirm; „Später – erst zusagen“ holt sie auf den ersten
    const yes = () => topOf(anna, 'main button', 'Ich bin dabei');
    expect(await yes() < 2 * PHONE.height, `Zusage erst bei ${await yes()} px`);
    expect(await anna.$$eval('.card-now p:not(.action-note)', (p) => p.length) === 1, 'Mehr als ein Schritt in „Was jetzt?“');
    expect(await anna.$$eval('[data-nav="zugang"] .btn-primary', (b) => b.filter((x) => x.checkVisibility({ contentVisibilityAuto: true })).map((x) => x.textContent).join('|')) === 'Als Bild speichern', 'Zugang: nicht genau ein Hauptknopf');
    heights.antwort = await pageHeight(anna);
    await check(anna, 'vor-der-Antwort');
  });

  await step('„Später – erst zusagen“: Zusage rückt nach vorn, der Zugang bleibt als offene Aufgabe stehen', async () => {
    const ben = await newPage();
    others.Ben = ben;
    await ben.goto(`${srv.base}/${invites.Ben}`);
    await waitText(ben, 'Hallo Ben!');
    await clickText(ben, 'Einladung annehmen');
    await waitCards(ben, 'Zugang sichern');
    await clickText(ben, 'Später – erst zusagen');
    await ben.waitForFunction(() => document.querySelectorAll('main .card')[1]?.textContent.includes('Bist du dabei?'), { polling: 100 });
    const y = await topOf(ben, 'main button', 'Ich bin dabei');
    expect(y < PHONE.height, `Zusage nach „Später“ bei ${y} px`);
    expect((await ben.$eval('.next-step', (e) => e.textContent)).startsWith('Sag zu oder ab'), 'Nächster Schritt nach „Später“');
    await check(ben, 'spaeter');
    await clickText(ben, 'Ich bin dabei');
    await waitCards(ben, 'Deine Antwort: dabei');
    const c = await cards(ben);
    expect(c[1] === 'Zugang sichern' && (await ben.$eval('.next-step', (e) => e.textContent)).startsWith('Sichere deinen Zugang'), `Nach der Zusage wird nicht an den Zugang erinnert: ${c.join(' / ')}`);
    await clickText(ben, 'Erledigt, mein Zugang ist gesichert');
    await ben.waitForFunction(() => document.querySelector('.next-step')?.textContent.startsWith('Trag deine Wünsche ein'), { polling: 100 });
  });

  await step('Zusage: Rückmeldung dort, wo geantwortet wurde; Zeitleiste springt zu den Wünschen', async () => {
    await clickText(anna, 'Erledigt, mein Zugang ist gesichert');
    await waitCards(anna, 'Bist du dabei?');
    await clickAt(anna, 'Ich bin dabei', '[data-nav="zusage"]');
    await anna.waitForFunction(() => document.querySelector('.tl-next')?.dataset.step === 'wuensche', { polling: 100 });
    // Die Karte „Bist du dabei?“ ist jetzt eingeklappt weiter unten: Rückmeldung in „Was jetzt?“, die Seite steht dort
    await noteAt(anna, 'Schön, dass du dabei bist!', 'Was jetzt?');
    expect(await anna.evaluate(() => document.activeElement.classList.contains('card-now')), 'Fokus nach der Zusage nicht in „Was jetzt?“');
    const c = await cards(anna);
    expect(c[0] === 'Was jetzt?' && c[1] === 'Deine Wünsche', `Reihenfolge nach der Zusage: ${c.join(' / ')}`);
    expect(c.includes('+Deine Antwort: dabei') && c.includes('+Wichtel-Mixtape') && c.includes('+Details zur Runde') && c.includes('+Mein Zugang und Wiederherstellung'), `Eingeklappt fehlt: ${c.join(' / ')}`);
    expect(await anna.$eval('.tl-finished summary', (e) => e.textContent.includes('1 Schritt erledigt')), 'Erledigte Schritte nicht zusammengefasst');
    heights.vorher = await pageHeight(anna);
    await check(anna, 'vor-der-Ziehung');
  });

  await step('Wünsche: ein Hauptknopf, Stand darunter, „Festlegen“ erst nach dem Speichern', async () => {
    const wishes = '[data-nav="wuensche"]';
    const buttons = () => anna.$$eval(`${wishes} button`, (b) => b.map((x) => x.textContent.trim()));
    expect(!(await buttons()).includes('Wünsche festlegen …'), '„Festlegen“ schon vor dem Speichern');
    expect(await anna.$$eval(`${wishes} .btn-primary`, (b) => b.length) === 1, 'nicht genau ein Hauptknopf');
    expect(await anna.$eval('.wish-status', (e) => e.textContent) === 'Noch nicht gespeichert.', 'Stand vor dem Speichern');
    await anna.type('.wish-item textarea', 'Ein gutes Buch');
    expect(await anna.$eval('.wish-status', (e) => e.textContent) === 'Änderungen noch nicht gespeichert.', 'Stand nach dem Tippen');
    await clickAt(anna, 'Wünsche speichern', wishes);
    await noteAt(anna, 'Wünsche gespeichert.', 'Deine Wünsche');
    expect(/^Gespeichert – Stand /.test(await anna.$eval('.wish-status', (e) => e.textContent)), 'Stand nach dem Speichern');
    expect((await buttons()).includes('Wünsche festlegen …'), '„Festlegen“ fehlt nach dem Speichern');
    expect(await anna.$eval('#announcer', (e) => e.textContent) === 'Wünsche gespeichert.' || await anna.waitForFunction(() => document.getElementById('announcer').textContent === 'Wünsche gespeichert.', { timeout: 1000 }).then(() => true, () => false), 'Rückmeldung wird nicht angesagt');
    // bleibt stehen (keine Zeitbegrenzung, WCAG 2.2.1)
    await new Promise((r) => setTimeout(r, 7600));
    expect(await anna.$('.action-note') !== null, 'Rückmeldung verschwindet von selbst');
    await anna.reload();
    await waitCards(anna, 'Deine Wünsche');
    const n = await next(anna);
    expect(n.step === 'auslosen' && n.chip === 'Als Nächstes', `Nach den Wünschen: ${JSON.stringify(n)}`);
    expect(await anna.$eval('.tl-finished summary', (e) => e.textContent.includes('2 Schritte erledigt')), 'Wünsche nicht als erledigt gezählt');
  });

  await step('Fehler steht am Knopf und bleibt, bis derselbe Knopf wieder benutzt wird', async () => {
    await anna.setOfflineMode(true);
    await clickAt(anna, 'Wünsche speichern', '[data-nav="wuensche"]');
    await anna.waitForSelector('.action-note-error[role="alert"]');
    expect(await anna.$$eval('.toast', (x) => x.length) === 0, 'Fehler zusätzlich schwebend');
    await anna.setOfflineMode(false);
    await clickAt(anna, 'Wünsche speichern', '[data-nav="wuensche"]');
    await noteAt(anna, 'Wünsche gespeichert.', 'Deine Wünsche');
    expect(await anna.$('.action-note-error') === null, 'Fehler bleibt nach Erfolg stehen');
  });

  await step('Festlegen: eigener Schritt; danach steht die Rückmeldung in derselben Karte', async () => {
    await clickAt(anna, 'Wünsche festlegen …', '[data-nav="wuensche"]');
    await waitText(anna, 'Festgelegt am');
    await anna.waitForFunction(() => [...document.querySelectorAll('[data-nav="wuensche"] .action-note')].some((n) => n.textContent.includes('festgelegt')), { polling: 100, timeout: 5000 });
    expect(await anna.$eval('.tl-finished', (e) => e.textContent.includes('festgelegt')), 'Zeitleiste zeigt „festgelegt“ nicht');
  });

  await step('Eingeklappte Karte: bleibt nach dem Speichern offen, Rückmeldung darin; Sprungmenü klappt auf', async () => {
    await anna.evaluate(() => { document.querySelector('#mixtape details.card-fold').open = true; });
    await anna.$eval('#mixtape .mix-row input', (x) => { x.value = 'Stille Nacht'; });
    await clickAt(anna, 'Lieder speichern', '#mixtape');
    await anna.waitForFunction(() => [...document.querySelectorAll('.action-note')].some((n) => n.textContent.includes('Lieder gespeichert.') && n.getBoundingClientRect().height > 0) && !document.querySelector('.loading'), { polling: 100, timeout: 10000 });
    expect(await anna.$eval('#mixtape details.card-fold', (d) => d.open), 'Mixtape klappt nach dem Speichern zu');
    await anna.evaluate(() => document.querySelector('#section-nav .nav-item[data-key="details"]').click());
    expect(await anna.$eval('[data-nav="details"]', (d) => d.open), 'Sprungmenü klappt „Details zur Runde“ nicht auf');
    expect(await anna.$eval('[data-nav="details"]', (d) => d.textContent.includes('Treffpunkt: 18 Uhr')), 'Einladungstext fehlt in den Details');
  });

  await step('Schneefall über das Menü; auf der Startseite ausgeblendet; bei „Bewegung reduzieren“ nicht angeboten', async () => {
    await anna.$eval('#menu-toggle', (b) => b.click());
    expect(await anna.$eval('#snow-toggle', (b) => b.getBoundingClientRect().width > 0 && b.getAttribute('aria-pressed') === 'false'), 'Schalter fehlt');
    await anna.$eval('#snow-toggle', (b) => b.click()); // nicht per Koordinate: Das Sprungmenü scrollt evtl. noch
    expect(await anna.$('canvas.snow') !== null && await anna.$eval('#snow-toggle', (b) => b.getAttribute('aria-pressed')) === 'true', 'Schnee startet nicht');
    await anna.$eval('#snow-toggle', (b) => b.click()); // nicht per Koordinate: Das Sprungmenü scrollt evtl. noch
    expect(await anna.$('canvas.snow') === null, 'Schnee stoppt nicht');
    await anna.$eval('#menu-toggle', (b) => b.click());
    const calm = await newPage();
    await calm.goto(srv.base);
    await calm.waitForSelector('h1');
    await calm.click('#menu-toggle');
    // Ohne Musikdatei des Betreibers: kein Schalter, keine Musikangaben
    expect(await calm.$eval('#music-toggle', (b) => b.getBoundingClientRect().width === 0), 'Musikschalter ohne Musikdatei');
    expect(await calm.$eval('.footer-legal', (e) => e.textContent) === 'EUPL-1.2', 'Fußzeile nennt Musik, obwohl es keine gibt');
    expect(await calm.$eval('#snow-toggle', (b) => b.getBoundingClientRect().width === 0), 'Schalter auf der Startseite sichtbar');
    await calm.close();
  });

  // Cleo sagt zu (Ben schon oben), dann Auslosung
  for (const n of ['Cleo']) {
    const p = await newPage();
    others[n] = p;
    await p.goto(`${srv.base}/${invites[n]}`);
    await waitText(p, `Hallo ${n}!`);
    await clickText(p, 'Einladung annehmen');
    await waitCards(p, 'Zugang sichern');
    await clickText(p, 'Erledigt, mein Zugang ist gesichert');
    await waitCards(p, 'Bist du dabei?');
    // Die Seite lädt nach der Zusage erst weiter, wenn inzwischen ausgelost ist: kein „Was jetzt?“, aber auch kein Abbruch
    await p.setRequestInterception(true);
    p.on('request', (q) => { if (held && q.method() === 'GET' && q.url().endsWith('/api/me')) held.push(q); else q.continue(); });
    held = [];
    await clickText(p, 'Ich bin dabei');
    for (let i = 0; i < 100 && !held.length; i++) await new Promise((r) => setTimeout(r, 50));
    expect(held.length === 1, 'Nachladen nach der Zusage nicht abgefangen');
  }
  await step('Phase 2 – nach der Ziehung: Dein Wichtel oben, gespeicherte Wünsche eingeklappt', async () => {
    await admin.reload();
    await waitText(admin, 'Jetzt auslosen');
    await clickText(admin, 'Jetzt auslosen');
    await waitText(admin, 'Schon nachgesehen');
    const late = held;
    held = null;
    for (const q of late) await q.continue();
    await waitCards(others.Cleo, 'Päckchen auspacken');
    await others.Cleo.waitForSelector('#section-nav .nav-item', { timeout: 5000 }).catch(() => problems.push('Ausgelost, während Cleo zusagte: Seite bricht ab, das Menü fehlt'));
    await anna.reload();
    await waitCards(anna, 'Anonym nachfragen');
    const shown = () => anna.$eval('.card-reveal', (x) => x.innerText);
    const closed = await shown();
    expect(closed.includes('Päckchen auspacken') && !/nachfragen|Wünsche|Ideen-Würfel|Betragslimit/i.test(closed), `Neben dem geschlossenen Päckchen steht schon mehr: ${closed}`);
    const gift = await anna.$eval('.gift', (e) => Math.round(e.getBoundingClientRect().bottom + scrollY));
    expect(gift < PHONE.height, `Päckchen endet erst bei ${gift} px`);
    expect((await cards(anna))[0] === 'Dein Wichtel', 'Über dem geschlossenen Päckchen steht noch eine Karte');
    await check(anna, 'Paeckchen-zu');
    await anna.evaluate(() => document.querySelector('.gift').click());
    await anna.waitForSelector('.reveal-name');
    expect(/nachfragen/i.test(await shown()) && await anna.evaluate(() => document.activeElement.classList.contains('reveal-name')), 'Nach dem Auspacken fehlen Nachfragen oder der Fokus steht nicht auf dem Namen');
    await anna.reload();
    await waitCards(anna, 'Anonym nachfragen');
    expect(/nachfragen/i.test(await shown()), 'Nach dem Neuladen ist die ausgepackte Karte wieder zu');
    const c = await cards(anna);
    expect(c[0] === 'Was jetzt?' && c[1] === 'Dein Wichtel' && c[2] === 'Dein Weg', `Reihenfolge nach der Ziehung: ${c.join(' / ')}`);
    expect(c.includes('+Deine Wünsche') && c.includes('+Post von deinem Wichtel'), `Nicht eingeklappt: ${c.join(' / ')}`);
    const n = await next(anna);
    expect(n.step === 'geschenk', `Nach der Ziehung: ${JSON.stringify(n)}`);
    heights.geschenk = await pageHeight(anna);
    await check(anna, 'nach-der-Ziehung');
    // Ben hat noch keine Wünsche: sie bleiben oben offen
    await others.Ben.reload();
    await waitCards(others.Ben, 'Anonym nachfragen');
    const b = await cards(others.Ben);
    expect(b[0] === 'Dein Wichtel' && b[1] === 'Deine Wünsche', `Fehlende Wünsche nicht oben: ${b.join(' / ')}`);
  });

  await step('Geschenk-Häkchen: Rückmeldung am Häkchen, Zeitleiste rückt weiter', async () => {
    await anna.evaluate(() => { const x = document.querySelector('.gift-check input'); x.scrollIntoView({ block: 'center' }); x.click(); });
    await noteAt(anna, 'Abgehakt.', 'Dein Wichtel');
    const n = await next(anna);
    expect(n.step === 'tag' && n.chip === 'Als Nächstes', `Nach dem Abhaken: ${JSON.stringify(n)}`);
  });

  await step('Phase 3 – nach der Bescherung: Wichtelpost mit Raten und Danke zuerst', async () => {
    srv.sql("UPDATE rounds SET wish_deadline = CAST(strftime('%s','now') AS INTEGER) - 7200, event_date = CAST(strftime('%s','now') AS INTEGER) - 3600");
    await anna.reload();
    await waitCards(anna, 'Wer war’s?');
    const c = await cards(anna);
    expect(c[1] === 'Post von deinem Wichtel' && c[2] === 'Dein Wichtel', `Reihenfolge nach der Bescherung: ${c.join(' / ')}`);
    expect((await next(anna)).step === 'danke', 'Nächster Schritt nach der Bescherung ist nicht „Danke“');
    const primary = () => anna.$$eval('[data-nav="post"] .btn-primary', (b) => b.map((x) => x.textContent.trim()).join('|'));
    expect(await primary() === 'Danke senden', `Hauptknopf nach der Bescherung: ${await primary()}`);
    await anna.$eval('.after-event textarea', (x) => { x.value = 'Danke!'; });
    await clickAt(anna, 'Danke senden', '[data-nav="post"]');
    await noteAt(anna, 'Dankeschön verschickt.', 'Post von deinem Wichtel');
    expect((await next(anna)).step === 'loeschung', 'Danke zählt nicht als erledigt');
    heights.danach = await pageHeight(anna);
    await check(anna, 'nach-der-Bescherung');
  });

  await step('Abgesagt: kurze Seite ohne Zeitleiste, Antwort änderbar', async () => {
    srv.sql("UPDATE rounds SET status = 'offen', wish_deadline = CAST(strftime('%s','now') AS INTEGER) + 500000, event_date = CAST(strftime('%s','now') AS INTEGER) + 900000");
    const cleo = others.Cleo;
    await cleo.reload();
    await waitCards(cleo, 'Deine Antwort: dabei');
    await cleo.evaluate(() => { document.querySelector('[data-nav="zusage"]').open = true; });
    await clickAt(cleo, 'Diesmal raus', '[data-nav="zusage"]');
    await noteAt(cleo, 'Alles klar – vielleicht beim nächsten Mal.', 'Was jetzt?');
    const c = await cards(cleo);
    expect(c[1] === 'Bist du dabei?' && !c.some((x) => /Wünsche|Mixtape/.test(x)), `Abgesagt: ${c.join(' / ')}`);
    expect(await cleo.$('.tl-own') === null, 'Zeitleiste trotz Absage');
    await check(cleo, 'abgesagt');
  });

  await step('Seite gewechselt, während gespeichert wird: Rückmeldung und Neuzeichnen landen nicht auf der neuen Seite', async () => {
    const ben = others.Ben;
    await ben.reload();
    await waitCards(ben, 'Deine Wünsche');
    const annaHash = await anna.evaluate(() => location.hash);
    await ben.setRequestInterception(true);
    ben.on('request', (r) => { if ((r.method() === 'PUT' && r.url().endsWith('/me/wishes')) || r.url().includes('/api/invite')) setTimeout(() => r.continue(), 1500); else r.continue(); });
    await ben.type('.wish-item textarea', 'Schal');
    await clickAt(ben, 'Wünsche speichern', '[data-nav="wuensche"]');
    await ben.evaluate((x) => { location.hash = x; }, annaHash);
    await waitText(ben, 'Hallo Anna!');
    await waitCards(ben, 'Deine Wünsche');
    await new Promise((r) => setTimeout(r, 2500));
    const r = await ben.evaluate(() => ({ anna: document.body.textContent.includes('Hallo Anna!'), notes: [...document.querySelectorAll('.action-note, .toast')].map((e) => e.textContent) }));
    expect(r.anna && r.notes.length === 0, `Nach dem Wechsel: ${JSON.stringify(r)}`);
    // Läuft noch eine Aktion der alten Seite, darf ein Fehler der neuen trotzdem nicht verschluckt werden
    const shown = await ben.evaluate(async () => {
      const dom = await import('/js/lib/dom.js');
      let finish;
      const b = dom.actionButton('x', () => new Promise((ok) => { finish = ok; }));
      document.body.append(b);
      b.click();
      dom.pageChanged();
      dom.toast('Bestätigung unklar', 'ok');
      dom.toast('Fehler ohne Ziel', 'error');
      dom.toast('Fehler ausdrücklich schwebend', 'error', null);
      const out = [...document.querySelectorAll('.toast')].map((e) => e.querySelector('.toast-text').textContent);
      finish(); b.remove(); dom.clearAlerts();
      return out;
    });
    expect(shown.join('|') === 'Fehler ohne Ziel|Fehler ausdrücklich schwebend', `Meldungen mit laufender alter Aktion: ${shown.join('|')}`);
    // Einladung lädt noch, die Person ist schon auf der Startseite
    await ben.evaluate((x) => { location.hash = x; }, invites.Cleo);
    await new Promise((r) => setTimeout(r, 300));
    await ben.evaluate(() => { location.hash = '#hilfe'; });
    await new Promise((r) => setTimeout(r, 2500));
    expect(!(await ben.evaluate(() => document.body.textContent.includes('bereits angenommen'))), 'Einladung zeichnet über die neue Seite');
  });

  // Obergrenzen gegen schleichendes Wachsen (Handy, 390 px). In 2.14.1 waren es bei gleicher Runde 5198, 4108, 5283, 4104.
  const MAX = { antwort: 3200, vorher: 2900, geschenk: 3000, danach: 3400 };
  for (const [k, v] of Object.entries(heights)) expect(v <= MAX[k], `Seite „${k}“ ist ${v} px hoch (höchstens ${MAX[k]})`);
  console.log(`     Seitenhöhen (390 px): ${Object.entries(heights).map(([k, v]) => `${k} ${v}`).join(', ')}`);
} catch (e) {
  problems.push(`Abbruch: ${e.stack || e}`);
} finally {
  await browser.close();
  srv.stop();
}
if (problems.length) {
  console.log(`\n${problems.length} Problem(e):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`\n${steps} Schritte ohne Probleme (${axeChecks} axe-Prüfungen).`);
