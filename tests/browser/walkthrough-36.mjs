// Browser-Durchlauf 2.16: Verwaltung mit genau einem nächsten Schritt, Teilnehmende und Auslosen oben, alles andere
// eingeklappt unter „Werkzeuge“; kompakte Personenzeilen; Startseite mit und ohne Organisator-Code. axe hell und dunkel,
// 320 px und 200 % Zoom in jeder Phase. Die Teilnehmenden handeln über die Module, nicht über ihre Oberfläche.
import { deutsch, openCards, settle } from './lang.mjs';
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
const same = (a, b, text) => expect(JSON.stringify(a) === JSON.stringify(b), `${text}: ${JSON.stringify(a)}`);

async function newPage() {
  const page = await deutsch(await (await browser.createBrowserContext()).newPage());
  await page.setBypassCSP(true); // nur, damit axe eingebunden werden kann
  await page.setViewport(PHONE);
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d|ERR_FAILED/.test(m.text())) problems.push(`Konsole: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`Seitenfehler: ${e.message}`));
  page.on('dialog', (d) => d.accept(d.defaultValue()));
  return page;
}
const waitText = (page, s, timeout = 10000) => page.waitForFunction((x) => document.body.textContent.includes(x), { timeout, polling: 100 }, s);
const waitStep = (page, id) => page.waitForFunction((x) => document.querySelector('.admin-now')?.dataset.step === x && !document.querySelector('.loading'), { timeout: 10000, polling: 50 }, id)
  .catch(async () => { throw new Error(`Schritt „${id}“ kommt nicht, sondern „${await page.evaluate(() => document.querySelector('.admin-now')?.dataset.step)}“`); });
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
/** Karten in Anzeigereihenfolge, eingeklappte mit „+“ davor; „Werkzeuge“ als Trenner. */
const order = (page) => page.evaluate(() => [...document.querySelectorAll('main .card, main .group-title')].filter((c) => !c.parentElement.closest('.card'))
  .map((c) => (c.matches('.group-title') ? '—' : '') + (c.tagName === 'DETAILS' && !c.open ? '+' : '') + (c.matches('.group-title') ? c : c.querySelector('h2')).textContent.trim()));
/** Karte „Nächster Schritt“: Zähler, Satz, sichtbare Bedienelemente (ohne „Alle Schritte“). */
const nowCard = (page) => page.$eval('.admin-now', (c) => {
  const vis = (e) => e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true });
  const inSteps = (e) => e.closest('.all-steps');
  return {
    count: c.querySelector('.now-count').textContent,
    line: c.querySelector('.now-line')?.textContent ?? '',
    lines: c.querySelectorAll('.now-line').length,
    primary: [...c.querySelectorAll('.btn-primary')].filter((e) => vis(e) && !inSteps(e)).map((e) => e.textContent.trim()),
    other: [...c.querySelectorAll('.btn:not(.btn-primary)')].filter((e) => vis(e) && !inSteps(e)).map((e) => e.textContent.trim()),
    stepsOpen: c.querySelector('.all-steps').open,
    marked: [...c.querySelectorAll('.check-next .check-text')].map((e) => e.firstChild.textContent),
  };
});
/** Der Schritt nennt genau einen Satz und genau eine Handlung; die Checkliste ist zu und markiert höchstens einen Punkt. */
async function oneThing(page, { primary, other = [], line, count }) {
  const c = await nowCard(page);
  const name = `Schritt „${line}“`;
  expect(c.line.includes(line) && c.lines === 1, `${name}: Satz „${c.line}“`);
  same(c.primary, primary ? [primary] : [], `${name}: Hauptknopf`);
  same(c.other, other, `${name}: weitere Knöpfe`);
  expect(c.count === count, `${name}: „${c.count}“ statt „${count}“`);
  expect(!c.stepsOpen, `${name}: „Alle Schritte“ steht offen`);
  expect(c.marked.length <= 1, `${name}: mehrere Punkte als Nächstes markiert`);
}
const metrics = (page) => page.evaluate(() => {
  const vis = (e) => e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true });
  const top = (t) => { const b = [...document.querySelectorAll('main button')].find((x) => x.textContent.trim() === t && vis(x)); return b ? Math.round(b.getBoundingClientRect().top + scrollY) : null; };
  return { height: document.documentElement.scrollHeight, invite: top('Einladen'), draw: top('Jetzt auslosen') };
});
/** Nach einem Sprung: das Ziel hat den Fokus und liegt im sichtbaren Bereich. */
async function landed(page, selector, what) {
  await page.waitForFunction((s) => {
    const e = document.querySelector(s);
    if (!e || document.activeElement !== e) return false;
    const r = e.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight && e.checkVisibility({ contentVisibilityAuto: true });
  }, { timeout: 4000, polling: 50 }, selector).catch(() => problems.push(`${what}: Sprung landet nicht auf ${selector}`));
}

/** axe in hell und dunkel (wie angezeigt und aufgeklappt), kein seitliches Scrollen bei 320 px und 200 % Zoom. */
async function check(page, name, { open = true } = {}) {
  if (!(await page.evaluate(() => typeof window.axe === 'object'))) await page.addScriptTag({ content: AXE });
  const before = await page.$$eval('main details', (d) => d.map((x) => x.open));
  for (const all of open ? [false, true] : [false]) {
    if (all) await openCards(page);
    const label = all ? `${name}, aufgeklappt` : name;
    for (const scheme of ['light', 'dark']) {
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
      await settle(page);
      const v = await page.evaluate(async () => (await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      })).violations.map((x) => `${x.id} (${x.nodes.length}×: ${x.nodes[0].target.join(' ')})`));
      axeChecks++;
      if (v.length) problems.push(`axe ${label} (${scheme}): ${v.join('; ')}`);
    }
    await page.emulateMediaFeatures([]);
    for (const vp of [{ width: 320, height: 640, deviceScaleFactor: 1 }, { width: 640, height: 400, deviceScaleFactor: 2 }]) {
      await page.setViewport(vp);
      const bad = await page.evaluate(() => {
        const out = [];
        const vis = (e) => e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true });
        const root = document.documentElement;
        if (root.scrollWidth > root.clientWidth + 1) out.push(`seitliches Scrollen (${root.scrollWidth} > ${root.clientWidth})`);
        for (const b of document.querySelectorAll('main .btn, main summary')) {
          if (!vis(b)) continue;
          const r = b.getBoundingClientRect();
          if (b.matches('.btn') && r.height > 70) out.push(`Knopf ${Math.round(r.height)} px hoch: ${b.textContent.trim()}`);
          if (r.right > root.clientWidth + 1 || r.left < -1) out.push(`ragt hinaus: ${b.textContent.trim()}`);
        }
        for (const s of document.querySelectorAll('main select')) if (vis(s) && s.getBoundingClientRect().width < 110) out.push(`Auswahl nur ${Math.round(s.getBoundingClientRect().width)} px breit`);
        return out;
      });
      expect(!bad.length, `${label} bei ${vp.width} px: ${bad.join('; ')}`);
      if (SHOTS && vp.width === 320) await page.screenshot({ path: join(SHOTS, `v36-${String(++shots).padStart(2, '0')}-${label}-320.png`), fullPage: true });
    }
    await page.setViewport(PHONE);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `v36-${String(++shots).padStart(2, '0')}-${label}.png`), fullPage: true });
  }
  // Auf- und Zugeklapptes wieder wie vorher, sonst bliebe es für den nächsten Schritt offen
  await page.evaluate((list) => [...document.querySelectorAll('main details')].forEach((d, i) => { d.open = list[i]; }), before);
}

const TOOLS_OPEN = ['+Gruppenlink (optional)', '+Nachricht an alle', '+Rückfragen', '+Team-Wichteln (optional)', '+Ohne Smartphone mitwichteln (optional)', '+Untergruppen und Ausschlüsse', '+Adventsalbum', '+Details zur Runde', '+Runde bearbeiten', '+Admin-Link', '+Runde beenden und löschen'];
const TOOLS_DRAWN = ['+Nachricht an alle', '+Rückfragen', '+Adventsalbum', '+Details zur Runde', '+Runde bearbeiten', '+Admin-Link', '+Runde beenden und löschen'];

try {
  // ---------- Startseite
  const home = (page) => page.evaluate(() => ({
    buttons: [...document.querySelectorAll('.hero-actions .btn')].map((b) => `${b.matches('.btn-primary') ? '*' : ''}${b.textContent}|${b.getAttribute('href')}`),
    visible: document.querySelector('.hero-actions').checkVisibility({ visibilityProperty: true }),
    below: Math.round([...document.querySelectorAll('main .card')].at(-1).getBoundingClientRect().top),
  }));
  const WITH_CODE = ['*Ziehung ausprobieren|#demo', 'Mit Code eine Runde anlegen|#neu', 'Zugang wiederherstellen|#wiederherstellen'];
  const NO_CODE = ['*Neue Wichtelrunde anlegen|#neu', 'Ziehung ausprobieren|#demo', 'Zugang wiederherstellen|#wiederherstellen'];
  /** Startseite mit abgefangener Auskunft: info = Änderungen an /api/info, null = keine Antwort; delay in ms. */
  async function homeWith({ info = {}, delay = 0, width = 390 }) {
    const page = await newPage();
    await page.setBypassServiceWorker(true);
    await page.setViewport({ ...PHONE, width });
    await page.setRequestInterception(true);
    page.on('request', async (r) => {
      if (!r.url().endsWith('/api/info')) { r.continue(); return; }
      const real = await (await fetch(r.url())).json();
      await new Promise((res) => setTimeout(res, delay));
      if (info) r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...real, ...info }) }).catch(() => {});
      else r.abort().catch(() => {});
    });
    await page.goto(srv.base, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.hero-actions', { timeout: 10000 });
    return page;
  }
  const shown = (page) => page.waitForFunction(() => !document.querySelector('.hero-actions.is-pending'), { timeout: 3000, polling: 20 });
  await step('Startseite mit Code: Ausprobieren vorn; ohne Code: Anlegen vorn', async () => {
    const page = await newPage();
    await page.goto(srv.base);
    await page.waitForSelector('.hero-actions');
    await shown(page);
    same((await home(page)).buttons, WITH_CODE, 'Startseite mit Code');
    await check(page, 'Startseite mit Code', { open: false });
    await page.click('.hero-actions .btn-primary');
    await waitText(page, 'Probier die Ziehung aus');
    await page.browserContext().close();
    const free = await homeWith({ info: { requireOrganizerCode: false, openCreation: { available: true, full: false, email: true, limited: false } } });
    await shown(free);
    same((await home(free)).buttons, NO_CODE, 'Startseite ohne Code');
    await check(free, 'Startseite ohne Code', { open: false });
    await free.browserContext().close();
  });
  await step('Startseite: Auskunft kommt später oder gar nicht – nichts springt, nichts wechselt unter dem Finger', async () => {
    for (const width of [320, 390, 600, 768, 1280]) {
      const page = await homeWith({ delay: 350, width });
      const a = await home(page);
      await shown(page);
      const b = await home(page);
      expect(!a.visible && b.visible, `${width} px: Knöpfe vor der Auskunft schon sichtbar`);
      expect(a.below === b.below, `${width} px: Inhalt springt von ${a.below} auf ${b.below}`);
      same(b.buttons, WITH_CODE, `${width} px: späte Auskunft`);
      await page.browserContext().close();
    }
    const slow = await homeWith({ delay: 1500 });
    await shown(slow);
    same((await home(slow)).buttons, NO_CODE, 'Langsamer Server: Vorgabe');
    await new Promise((r) => setTimeout(r, 1500));
    same((await home(slow)).buttons, NO_CODE, 'Langsamer Server: Knöpfe wechseln nach dem Anzeigen');
    await slow.browserContext().close();
    const none = await homeWith({ info: null });
    await shown(none);
    same((await home(none)).buttons, NO_CODE, 'Ohne Antwort');
    await none.browserContext().close();
  });

  // ---------- Verwaltung
  const admin = await newPage();
  const helper = await newPage(); // handelt für die Teilnehmenden, speichert nichts auf dem Gerät der Organisator:in
  await helper.goto(srv.base);
  const people = {};
  /** Einladung über die Module annehmen und ggf. antworten. */
  const accept = async (name, rsvp) => {
    people[name] = await helper.evaluate(async (frag, answer) => {
      const M = await import('/js/lib/model.js');
      const L = await import('/js/lib/links.js');
      const { pctx } = await M.claimInvite(L.parseFragment(frag));
      if (answer) await M.setRsvp(pctx, answer);
      return M.personFragment(pctx);
    }, people[name], rsvp);
  };
  const act = (name, fn, ...args) => helper.evaluate(async (frag, src, rest) => {
    const M = await import('/js/lib/model.js');
    const Q = await import('/js/lib/questions.js');
    const L = await import('/js/lib/links.js');
    const pctx = L.parseFragment(frag);
    return new Function('M', 'Q', 'pctx', 'args', `return (${src})(M, Q, pctx, ...args)`)(M, Q, pctx, rest);
  }, people[name], fn.toString(), args);
  const reload = async (id) => {
    await admin.reload();
    await waitStep(admin, id);
  };
  const names = ['Anna', 'Ben', 'Cleo', 'Dominik', 'Oma Gerda'];

  await step('Neue Runde: Admin-Link sichern ist die Karte selbst', async () => {
    await admin.goto(`${srv.base}/#neu`);
    await admin.waitForSelector('form.form');
    await admin.type('input[placeholder^="ZW-"]', srv.organizerCode());
    await admin.type('input[placeholder^="z. B. Familien"]', 'Familienwichteln');
    // Kurz vor Heiligabend liegt das vorgeschlagene Datum im Januar, der Anlass wäre „ohne“ und das Album hieße Fotoalbum (2.18)
    await admin.evaluate(() => { [...document.querySelectorAll('form.form select')].find((x) => x.querySelector('[value=weihnachten]')).value = 'weihnachten'; });
    await admin.$eval('form.form textarea', (x) => { x.value = 'Treffpunkt: 18 Uhr im Wohnzimmer'; x.dispatchEvent(new Event('input', { bubbles: true })); });
    await admin.evaluate(() => document.querySelector('input[name="qmode-create"][value="2"]').click());
    await admin.$eval('form.form', (f) => f.requestSubmit());
    await waitStep(admin, 'sichern');
    const o = await order(admin);
    same(o.slice(0, 4), ['Zuerst: Admin-Link sichern', 'Teilnehmende (0/50)', 'Auslosen', '—Werkzeuge'], 'Reihenfolge nach dem Anlegen');
    expect(!o.includes('+Admin-Link'), 'Admin-Link steht doppelt da');
    expect(!o.includes('+Nachricht an alle'), '„Nachricht an alle“ schon ohne Teilnehmende');
    expect(o.at(-1) === '+Runde beenden und löschen', `Löschen steht nicht ganz unten: ${o.at(-1)}`);
    await check(admin, 'Verwaltung neu');
    await clickText(admin, 'Erledigt, ich habe den Link gesichert');
    await waitStep(admin, 'selbst');
  });

  await step('Sich selbst eintragen: Sprung ins Eingabefeld', async () => {
    await oneThing(admin, { line: 'Wichtelst du selbst mit?', primary: 'Mich eintragen', other: ['Ich wichtle nicht selbst mit'], count: '1 von 8 erledigt' });
    await clickText(admin, 'Mich eintragen');
    await landed(admin, '.add-person input', 'Mich eintragen');
    for (const [i, name] of names.entries()) {
      await admin.type('.add-person input', name);
      await admin.keyboard.press('Enter');
      await admin.waitForFunction((x) => [...document.querySelectorAll('.person-name')].some((e) => e.textContent === x) && !document.querySelector('.loading'), { polling: 50 }, name);
      if (i === 0) {
        await waitStep(admin, 'personen');
        await oneThing(admin, { line: 'mindestens 3 Personen', primary: 'Person eintragen', count: '1 von 8 erledigt' });
      }
    }
    Object.assign(people, await admin.evaluate(() => Object.fromEntries([...document.querySelectorAll('.person')].map((li) => [
      li.querySelector('.person-name').textContent, [...li.querySelectorAll('a')].find((x) => x.textContent === 'Selbst hier öffnen').getAttribute('href')]))));
  });

  await step('Eigene Einladung wählen; ohne Auswahl eine Fehlermeldung am Knopf', async () => {
    await waitStep(admin, 'selbst-annehmen');
    await oneThing(admin, { line: 'nimm deine eigene Einladung', primary: 'Einladung öffnen', other: ['Ich wichtle nicht selbst mit'], count: '2 von 8 erledigt' });
    await check(admin, 'Eigene Einladung');
    await clickText(admin, 'Einladung öffnen');
    await admin.waitForFunction(() => document.querySelector('.admin-now .action-note-error')?.textContent.includes('Bitte wähle deinen Namen.'), { polling: 50, timeout: 3000 }).catch(() => problems.push('Ohne Auswahl keine Meldung'));
    const options = await admin.$$eval('.now-self option', (o) => o.map((x) => x.textContent));
    same(options, ['Wer bist du?', ...names], 'Auswahl der eigenen Einladung');
    await admin.evaluate(() => { const s = document.querySelector('.now-self select'); s.value = [...s.options].find((o) => o.textContent === 'Ben').value; });
    const before = admin.url();
    await clickText(admin, 'Einladung öffnen');
    await waitText(admin, 'Hallo Ben!');
    await admin.goto(before);
    await waitStep(admin, 'selbst-annehmen');
    await clickText(admin, 'Ich wichtle nicht selbst mit');
    await waitStep(admin, 'einladen');
  });

  await step('Einladen: auf dem ersten Bildschirm, eine Zeile und eine Handlung je Person, Seite halb so lang', async () => {
    await oneThing(admin, { line: '5 Einladungen sind noch offen.', primary: 'Zur ersten offenen Einladung', count: '3 von 8 erledigt' });
    same(await order(admin), ['Nächster Schritt', 'Teilnehmende (5/50)', 'Auslosen', '—Werkzeuge', ...TOOLS_OPEN], 'Reihenfolge vor der Ziehung');
    const m = await metrics(admin);
    console.log(`     Seite ${m.height} px, „Einladen“ bei ${m.invite} px, „Jetzt auslosen“ bei ${m.draw} px`);
    expect(m.invite !== null && m.invite < 844, `„Einladen“ erst bei ${m.invite} px (bis 2.15: 3.002)`);
    expect(m.height < 3000, `Verwaltung ${m.height} px lang (bis 2.15: 5.176)`);
    const rows = await admin.$$eval('[data-nav="teilnehmende"] .person', (li) => li.map((x) => ({
      height: Math.round(x.getBoundingClientRect().height),
      visible: [...x.querySelectorAll('.person-actions > .btn')].map((b) => b.textContent),
      chips: [...x.querySelectorAll('.chip')].map((c) => c.textContent),
    })));
    for (const r of rows) {
      same(r.visible, ['Einladen'], 'Sichtbare Handlungen je Person');
      same(r.chips, ['Einladung offen'], 'Status je Person');
      expect(r.height <= 70, `Personenzeile ${r.height} px hoch`);
    }
    await check(admin, 'Einladen');
    await clickText(admin, 'Zur ersten offenen Einladung');
    await landed(admin, '[data-invite]', 'Einladen');
  });

  await step('⋯-Menü: Kopieren steht darin, Menü schließt sich, Rückmeldung in der Zeile der Person', async () => {
    const items = await admin.$eval('[data-nav="teilnehmende"] .person .menu-body', (m) => [...m.querySelectorAll('button, a')].map((b) => b.textContent));
    same(items, ['Einladung kopieren', 'Umbenennen', 'Selbst hier öffnen', 'Neu einladen', 'Entfernen'], 'Menü einer Person');
    await admin.browserContext().overridePermissions(srv.base, ['clipboard-read', 'clipboard-write']);
    await admin.bringToFront();
    await admin.click('[data-nav="teilnehmende"] .person .menu > summary');
    await clickText(admin, 'Einladung kopieren', '[data-nav="teilnehmende"] .person');
    await admin.waitForFunction(() => document.querySelector('[data-nav="teilnehmende"] .person .action-note')?.textContent.includes('Zwischenablage'), { polling: 50, timeout: 4000 }).catch(() => problems.push('Kopieren ohne Rückmeldung in der Zeile'));
    const s = await admin.evaluate(() => ({ open: document.querySelector('.person .menu').open, focus: document.activeElement.getAttribute('aria-label'), note: document.querySelector('.person .action-note')?.checkVisibility() }));
    same(s, { open: false, focus: 'Weitere Aktionen für Anna', note: true }, 'Nach dem Kopieren');
    const copied = await admin.evaluate(() => navigator.clipboard.readText());
    expect(copied.includes('Hallo Anna!') && copied.includes(people.Anna), 'Falscher Einladungstext kopiert');
  });

  await step('Werkzeuge: aufklappen hält beim Neuzeichnen; Gruppenlink und Regeln zeigen zugeklappt, dass sie gelten', async () => {
    await clickText(admin, 'Gruppenlink (optional)');
    await clickText(admin, 'Gruppenlink erstellen');
    await admin.waitForFunction(() => document.querySelector('[data-nav="gruppenlink"] .group-share') && !document.querySelector('.loading'), { polling: 50, timeout: 10000 });
    expect(await admin.$eval('[data-nav="gruppenlink"]', (d) => d.open && d.querySelector('h2').textContent === 'Gruppenlink an'), 'Gruppenlink klappt nach dem Erstellen zu oder zeigt nicht „an“');
    await openCards(admin, 'Untergruppen');
    await admin.evaluate(() => {
      const [a, b] = ['Erste Person', 'Zweite Person'].map((l) => document.querySelector(`select[aria-label="${l}"]`));
      a.value = a.options[1].value;
      b.value = b.options[2].value;
    });
    await clickText(admin, 'Ausschließen');
    await clickText(admin, 'Regeln speichern');
    await waitText(admin, 'Regeln gespeichert.');
    await waitText(admin, 'Berücksichtigt: 1 Ausschluss.');
    await reload('einladen');
    const o = await order(admin);
    expect(o.includes('+Gruppenlink an') && o.includes('+Untergruppen und Ausschlüsse 1'), `Zugeklappt nicht erkennbar: ${o.join(', ')}`);
    await clickText(admin, 'Gruppenlink widerrufen');
    await waitText(admin, 'Gruppenlink (optional)');
  });

  await step('Zusagen abwarten: Namen und Erinnerung zum Teilen', async () => {
    for (const n of names) await accept(n, n === 'Ben' || n === 'Cleo' ? null : 'dabei');
    await reload('zusagen');
    await oneThing(admin, { line: 'Noch ohne Antwort: Ben, Cleo.', primary: 'Erinnerung teilen', count: '4 von 8 erledigt' });
    await admin.bringToFront();
    await clickText(admin, 'Erinnerung teilen');
    await admin.waitForFunction(() => document.querySelector('.admin-now .action-note'), { polling: 50, timeout: 4000 });
    const text = await admin.evaluate(() => navigator.clipboard.readText());
    expect(text.includes('„Familienwichteln“') && !/#[aijp]\//.test(text) && !/Ben|Cleo/.test(text), `Erinnerung: ${text}`);
    expect(!(await admin.$eval('[data-draw]', (b) => b.matches('.btn-primary'))), '„Jetzt auslosen“ drängt sich vor, obwohl Antworten fehlen');
    await check(admin, 'Zusagen abwarten');
  });

  await step('Rückfrage geht vor: Karte offen und hervorgehoben, Zahl im Menü; nach der Antwort zieht die Karte oben nach', async () => {
    await act('Anna', async (M, Q, pctx) => { const { round } = await M.loadMe(pctx); await Q.askQuestion(pctx, round, 'Darf ich etwas Gebrauchtes schenken?', false); });
    await reload('fragen');
    await oneThing(admin, { line: '1 Rückfrage wartet auf deine Antwort.', primary: 'Zu den Rückfragen', count: '4 von 8 erledigt' });
    expect(await admin.$eval('[data-nav="fragen"]', (d) => d.open && d.matches('.card-attention')), 'Rückfragen nicht offen oder nicht hervorgehoben');
    await admin.waitForFunction(() => document.querySelector('[data-nav="fragen"] h2').textContent === 'Rückfragen (1 offen)', { polling: 50, timeout: 5000 });
    await check(admin, 'Offene Rückfrage');
    await clickText(admin, 'Zu den Rückfragen');
    await landed(admin, '.q-open textarea', 'Rückfragen');
    await admin.keyboard.type('Ja, gern!');
    await clickText(admin, 'Antworten');
    await waitStep(admin, 'zusagen');
    expect(!(await admin.$eval('[data-nav="fragen"]', (d) => d.matches('.card-attention'))), 'Rückfragen nach der Antwort noch hervorgehoben');
    const badge = await admin.evaluate(() => document.querySelector('.nav-item[data-key="fragen"] .nav-badge')?.textContent ?? '');
    expect(badge === '', `Zahl im Menü bleibt: ${badge}`);
    await waitText(admin, 'Antwort gespeichert.');
  });

  await step('Auslosen: Sprung zum Knopf, dann „Ausgelost“ vor den Teilnehmenden', async () => {
    await act('Ben', (M, Q, pctx) => M.setRsvp(pctx, 'dabei'));
    await act('Cleo', (M, Q, pctx) => M.setRsvp(pctx, 'dabei'));
    await reload('auslosen');
    await oneThing(admin, { line: '5 Personen sind dabei.', primary: 'Zum Auslosen', count: '5 von 8 erledigt' });
    await check(admin, 'Auslosen');
    await clickText(admin, 'Zum Auslosen');
    await landed(admin, '[data-draw]', 'Auslosen');
    await admin.keyboard.press('Enter');
    await waitStep(admin, 'nachsehen');
    same(await order(admin), ['Nächster Schritt', 'Ausgelost', 'Teilnehmende (5/50)', '—Werkzeuge', ...TOOLS_DRAWN], 'Reihenfolge nach der Ziehung');
    await oneThing(admin, { line: '5 Personen haben noch nicht nachgesehen', primary: 'Erinnerung teilen', count: '6 von 8 erledigt' });
    const m = await metrics(admin);
    console.log(`     Seite nach der Ziehung ${m.height} px`);
    expect(m.height < 2600, `Nach der Ziehung ${m.height} px lang (bis 2.15: 4.417)`);
    await check(admin, 'Ausgelost');
  });

  await step('Alle haben nachgesehen: Ruhe ohne Knopf; Bitte um Freigabe holt die Karte zurück', async () => {
    srv.sql('UPDATE participants SET draw_seen = 1');
    await reload('ruhe');
    await oneThing(admin, { line: 'Gerade ist nichts zu tun.', primary: null, count: '7 von 8 erledigt' });
    await check(admin, 'Ruhe');
    await act('Anna', async (M, Q, pctx) => {
      await M.saveOwnWish(pctx, { ...M.emptyWish(), items: [{ text: 'Ein Krimi' }] }, null, {}, { freeze: true });
      await M.requestWishUnlock(pctx);
    });
    await reload('freigabe');
    await oneThing(admin, { line: 'Anna möchte die festgelegten Wünsche', primary: 'Zur Freigabe', count: '7 von 8 erledigt' });
    await check(admin, 'Bitte um Freigabe');
    await clickText(admin, 'Zur Freigabe');
    await landed(admin, '[data-unfreeze] button', 'Freigabe');
    await clickText(admin, 'Wünsche wieder freigeben');
    await waitStep(admin, 'ruhe');
  });

  await step('Startseite mit Runden: direkt unter der Überschrift', async () => {
    await admin.goto(srv.base);
    await admin.waitForSelector('.round-list');
    await shown(admin);
    const r = await admin.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      return { first: document.querySelector('main .card h2').textContent, gap: Math.round(box('main .card').top - box('h1').bottom), cardTop: Math.round(box('main .card').top), lead: Math.round(box('.lead').top) };
    });
    expect(r.first === 'Meine Runden auf diesem Gerät' && r.gap < 60 && r.lead > r.cardTop, `Runden nicht direkt unter der Überschrift: ${JSON.stringify(r)}`);
    await check(admin, 'Startseite mit Runden', { open: false });
  });

  await step('Schrottwichteln: Teilnehmende und Spiel oben, kein Auslosen', async () => {
    const s = await newPage();
    await s.goto(`${srv.base}/#neu`);
    await s.waitForSelector('form.form');
    await s.type('input[placeholder^="ZW-"]', srv.organizerCode());
    await s.evaluate(() => [...document.querySelectorAll('input[type="radio"]')].find((r) => r.value === 'schrott').click());
    await s.type('input[placeholder^="z. B. Familien"]', 'Spieleabend');
    await s.$eval('form.form', (f) => f.requestSubmit());
    await waitStep(s, 'sichern');
    await clickText(s, 'Erledigt, ich habe den Link gesichert');
    await waitStep(s, 'selbst');
    same((await order(s)).slice(0, 4), ['Nächster Schritt', 'Teilnehmende (0/50)', 'Spielregeln', '—Werkzeuge'], 'Reihenfolge beim Schrottwichteln');
    await check(s, 'Schrottwichteln');
  });
} catch (e) {
  problems.push(`Abbruch: ${e.stack}`);
}
await browser.close();
srv.stop();
if (problems.length) {
  console.log(`\n${problems.length} Problem(e):\n  ${problems.join('\n  ')}`);
  process.exitCode = 1;
} else {
  console.log(`\nBrowser-Durchlauf 36 ok: ${steps} Schritte, ${axeChecks} axe-Prüfungen ohne Befund${shots ? `, ${shots} Bildschirmfotos` : ''}.`);
}
