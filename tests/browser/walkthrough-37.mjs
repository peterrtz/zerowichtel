// Browser-Durchlauf 2.16: Menü in der Kopfzeile statt schwebendem Sprungmenü und Einzelsymbolen. Öffnen und Schließen,
// Tastatur, Sprünge, Zahl für Neues, Ansicht (Design, Musik, Sprache), Erklärungs-Dialog; Kopfzeile verdeckt nichts
// Fokussiertes (WCAG 2.4.11), nichts anderes schwebt; axe offen und geschlossen in hell und dunkel, 320 px, Zoom, Kontrastmodus.
//   CHROME_PATH=… SHOTS=… node tests/browser/walkthrough-37.mjs
import { deutsch, settle } from './lang.mjs';
import puppeteer from 'puppeteer-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../helpers/server.mjs';

const CHROME = process.env.CHROME_PATH;
if (!CHROME) { console.log('CHROME_PATH nicht gesetzt – übersprungen.'); process.exit(0); }
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

const srv = await startServer({ music: true });
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu', ...(process.env.CHROME_ARGS ? process.env.CHROME_ARGS.split('|') : [])] });
const problems = [];
let axeChecks = 0;
let steps = 0;
const PHONE = { width: 390, height: 844 };
const expect = (ok, text) => { if (!ok) problems.push(text); };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function newPage() {
  const page = await deutsch(await (await browser.createBrowserContext()).newPage());
  await page.setBypassCSP(true); // nur, damit axe eingebunden werden kann
  await page.setViewport(PHONE);
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`Konsole: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`Seitenfehler: ${e.message}`));
  page.on('dialog', (d) => d.accept(d.defaultValue()));
  return page;
}
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `v37-${name}.png`) }) : null);
const waitText = (page, s, timeout = 10000) => page.waitForFunction((x) => document.body.textContent.includes(x), { timeout, polling: 100 }, s);
async function clickText(page, label, within = 'main') {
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
const menu = (page) => page.evaluate(() => ({
  open: document.getElementById('menu-toggle').getAttribute('aria-expanded') === 'true',
  visible: document.getElementById('main-menu').getBoundingClientRect().height > 0,
}));
async function openMenu(page) {
  if (!(await menu(page)).open) await page.click('#menu-toggle');
  const m = await menu(page);
  expect(m.open && m.visible, `Menü öffnet nicht: ${JSON.stringify(m)}`);
}
async function expectClosed(page, how) {
  const m = await menu(page);
  expect(!m.open && !m.visible, `Menü schließt nicht (${how})`);
}
const active = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.dataset.nav || document.activeElement?.tagName);
const scheme = (page, value, more = []) => page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value }, ...more]);
async function sideways(page, name) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
    wide: [...document.querySelectorAll('#topbar *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > innerWidth + 1 || b.left < -1); }).map((e) => e.id || e.className.baseVal || e.className) }));
  expect(r.sw <= r.cw + 1 && !r.wide.length, `${name}: ragt seitlich hinaus (${JSON.stringify(r)})`);
}
/** axe mit offenem und geschlossenem Menü, hell und dunkel. */
async function axe(page, name) {
  if (!(await page.evaluate(() => typeof window.axe === 'object'))) await page.addScriptTag({ content: AXE });
  for (const s of ['light', 'dark']) {
    await scheme(page, s);
    for (const open of [true, false]) {
      if (open !== (await menu(page)).open) await page.click('#menu-toggle');
      await settle(page);
      const v = await page.evaluate(async () => (await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      })).violations.map((x) => `${x.id} (${x.nodes.length}×: ${x.nodes[0].target.join(' ')})`));
      axeChecks++;
      if (v.length) problems.push(`axe ${name}, ${s}, ${open ? 'offen' : 'zu'}: ${v.join('; ')}`);
      if (open) await shot(page, `${name.replace(/\W+/g, '-')}-${s}`);
    }
  }
  await scheme(page, 'light');
}
/** Außer der Kopfzeile darf nichts fest über dem Inhalt stehen. */
const floating = (page) => page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => {
  const p = getComputedStyle(e).position;
  return (p === 'fixed' || p === 'sticky') && e.getBoundingClientRect().height > 0 && !e.matches('#topbar');
}).map((e) => e.id || e.className));

/** Mit Tab durch die ganze Seite: Kein fokussiertes Element liegt unter der Kopfzeile. Gibt die Zahl der Stationen zurück. */
async function tabThrough(page, name, back = false) {
  // Anfang bzw. Ende der Seite als Startpunkt der Tab-Reihenfolge
  await page.evaluate((b) => {
    const list = [...document.querySelectorAll('a[href], button, input, select, textarea, summary')].filter((e) => e.getBoundingClientRect().height > 0);
    (b ? list.at(-1) : list[0]).focus();
  }, back);
  let n = 0;
  for (let i = 0; i < 250; i++) {
    if (back) await page.keyboard.down('Shift');
    await page.keyboard.press('Tab');
    if (back) await page.keyboard.up('Shift');
    const r = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return { end: true };
      if (el.closest('#topbar') || el.id === 'skip-link') return { inBar: true };
      const b = el.getBoundingClientRect();
      const bar = document.getElementById('topbar').getBoundingClientRect().bottom;
      return { what: `${el.tagName} ${(el.getAttribute('aria-label') || el.textContent || el.id).trim().slice(0, 40)}`, top: b.top, bottom: b.bottom, height: b.height, bar, vh: innerHeight };
    });
    if (r.end || (back && r.inBar)) break;
    if (r.inBar) continue;
    n++;
    if (r.top < r.bar - 1 && r.height < r.vh - r.bar) problems.push(`${name}: „${r.what}“ liegt unter der Kopfzeile (${Math.round(r.top)} < ${Math.round(r.bar)})`);
    if (r.bottom <= r.bar || r.top >= r.vh) problems.push(`${name}: „${r.what}“ ist nicht zu sehen`);
  }
  return n;
}

try {
  const guest = await newPage();
  const admin = await newPage();
  const people = {};
  let invites = {};

  await step('Startseite: ein Knopf „Menü“ statt Einzelsymbolen; Design nur noch im Menü', async () => {
    await guest.goto(`${srv.base}/`, { waitUntil: 'networkidle0' });
    const bar = await guest.evaluate(() => ({
      shown: [...document.querySelectorAll('#topbar button, #topbar a, #topbar select')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.id || e.className),
      text: document.getElementById('menu-toggle').innerText.trim(),
      h: document.getElementById('menu-toggle').getBoundingClientRect().height,
      controls: document.getElementById(document.getElementById('menu-toggle').getAttribute('aria-controls'))?.id,
      selects: document.querySelectorAll('#theme-select').length, footer: document.querySelectorAll('.footer select, .footer button').length,
    }));
    expect(bar.shown.join() === 'brand,menu-toggle', `Kopfzeile zeigt ${bar.shown}`);
    expect(bar.text === 'Menü' && bar.h >= 44 && bar.controls === 'main-menu', `Menüknopf: ${JSON.stringify(bar)}`);
    expect(bar.selects === 1 && bar.footer === 0, `Design doppelt oder noch in der Fußzeile: ${JSON.stringify(bar)}`);
    await openMenu(guest);
    expect(await guest.$('#section-nav') === null, 'Sprungziele auf der Startseite');
    expect(await guest.$eval('#music-toggle', (b) => b.getBoundingClientRect().width > 0), 'Musikschalter fehlt im Menü');
    await axe(guest, 'Startseite');
  });

  await step('Öffnen und Schließen: Knopf, Escape (Fokus zurück), Klick daneben, Tab hinaus, Seitenwechsel', async () => {
    await guest.click('#menu-toggle');
    await guest.click('#menu-toggle');
    await expectClosed(guest, 'Knopf');
    await guest.focus('#menu-toggle');
    await guest.keyboard.press('Enter');
    expect((await menu(guest)).open, 'Enter öffnet nicht');
    await guest.keyboard.press('Tab');
    expect(await active(guest) === 'theme-select', `Erster Tab landet nicht im Menü (${await active(guest)})`);
    await guest.keyboard.press('Escape');
    await expectClosed(guest, 'Escape');
    expect(await active(guest) === 'menu-toggle', 'Escape: Fokus nicht zurück am Knopf');
    await openMenu(guest);
    await guest.mouse.click(5, 700); // leerer Rand
    await expectClosed(guest, 'Klick daneben');
    await openMenu(guest);
    await guest.focus('#crypto-info');
    await guest.keyboard.press('Tab');
    await expectClosed(guest, 'Tab hinaus');
    expect(await guest.evaluate(() => !!document.activeElement.closest('main')), 'Tab hinaus: Fokus nicht im Inhalt');
    await openMenu(guest);
    await guest.evaluate(() => { location.hash = '#hilfe'; });
    await waitText(guest, 'Hilfe');
    await expectClosed(guest, 'Seitenwechsel');
    await guest.goto(`${srv.base}/#`);
    await waitText(guest, 'Wichteln ohne Konto');
  });

  await step('Ansicht: Design wirkt sofort und bleibt; Sprache wechselt; Erklärung öffnet und gibt den Fokus zurück', async () => {
    await openMenu(guest);
    await guest.select('#theme-select', 'dark');
    expect(await guest.evaluate(() => getComputedStyle(document.getElementById('topbar')).backgroundColor) === 'rgb(16, 19, 42)', 'Dunkel wirkt nicht');
    expect((await menu(guest)).open, 'Menü schließt beim Design');
    await guest.reload();
    expect(await guest.$eval('#theme-select', (s) => s.value) === 'dark', 'Design nach Neuladen vergessen');
    await guest.select('#theme-select', '');
    expect(await guest.evaluate(() => localStorage.getItem('zw.theme')) === null, '„Wie Gerät“ setzt nicht zurück');
    await openMenu(guest);
    await guest.click('#crypto-info');
    await guest.waitForFunction(() => document.querySelector('dialog.modal')?.open, { polling: 50 });
    await guest.keyboard.press('Escape');
    await guest.waitForFunction(() => !document.querySelector('dialog.modal').open, { polling: 50 });
    expect((await menu(guest)).open && await active(guest) === 'crypto-info', 'Nach dem Dialog: Menü zu oder Fokus weg');
    await guest.click('#lang-toggle');
    await waitText(guest, 'How the encryption works');
    await expectClosed(guest, 'Sprachwechsel');
    await openMenu(guest);
    const en = await guest.$eval('#topbar', (b) => b.innerText);
    for (const s of ['Menu', 'View', 'Theme', 'Like device', 'Deutsch']) expect(en.includes(s), `Englisch: „${s}“ fehlt`);
    await guest.click('#crypto-info');
    await guest.waitForFunction(() => document.querySelector('dialog.modal')?.open, { polling: 50 });
    expect(await guest.$eval('#crypto-title', (x) => x.textContent) === 'How ZeroWichtel encrypts', 'Dialog bleibt deutsch');
    await guest.keyboard.press('Escape');
    await sleep(100);
    await guest.click('#lang-toggle');
    await waitText(guest, 'Wichteln ohne Konto');
  });

  await step('Runde mit Album, drei Personen', async () => {
    await admin.goto(`${srv.base}/#neu`);
    await admin.waitForSelector('form.form');
    await admin.type('input[placeholder^="ZW-"]', srv.organizerCode());
    await admin.type('input[placeholder^="z. B. Familien"]', 'Menürunde');
    // Kurz vor Heiligabend liegt das vorgeschlagene Datum im Januar, der Anlass wäre „ohne“ und das Album hieße Fotoalbum (2.18)
    await admin.evaluate(() => { [...document.querySelectorAll('form.form select')].find((x) => x.querySelector('[value=weihnachten]')).value = 'weihnachten'; });
    await admin.$eval('form.form', (f) => f.requestSubmit());
    await admin.waitForSelector('.add-person input');
    for (const n of ['Anna', 'Ben', 'Cleo']) {
      await admin.type('.add-person input', n);
      await admin.$eval('.add-person', (f) => f.requestSubmit());
      await admin.waitForFunction((x) => [...document.querySelectorAll('.person-name')].some((e) => e.textContent === x), { polling: 100 }, n);
    }
    invites = await admin.evaluate(() => Object.fromEntries([...document.querySelectorAll('.person')].map((li) => [
      li.querySelector('.person-name').textContent, [...li.querySelectorAll('a')].find((a) => a.textContent === 'Selbst hier öffnen').getAttribute('href')])));
    srv.sql('UPDATE rounds SET album_mode = 1');
    for (const n of ['Anna', 'Ben']) {
      people[n] = await newPage();
      await people[n].bringToFront();
      await people[n].goto(`${srv.base}/${invites[n]}`);
      await waitText(people[n], `Hallo ${n}!`);
      await clickText(people[n], 'Einladung annehmen');
      await people[n].waitForSelector('#section-nav');
      // Erst der Zugang, dann die Zusage – der Weg dorthin gehört nicht zu diesem Durchlauf
      if (await people[n].evaluate(() => ![...document.querySelectorAll('main button')].some((b) => b.textContent === 'Ich bin dabei' && b.getBoundingClientRect().width > 0))) {
        await clickText(people[n], 'Erledigt, mein Zugang ist gesichert');
      }
      await waitText(people[n], 'Bist du dabei?');
      await clickText(people[n], 'Ich bin dabei');
      await waitText(people[n], 'Deine Antwort:');
    }
  });

  await step('Sprung: Menü zu, Ziel unter der Kopfzeile, Fokus darauf, Eingeklapptes offen; Abschnitt beim nächsten Öffnen markiert', async () => {
    const a = people.Anna;
    await a.bringToFront();
    await a.reload();
    await a.waitForSelector('#section-nav');
    const keys = await a.$$eval('#section-nav .nav-item[data-key]', (b) => b.map((x) => x.dataset.key));
    const sections = await a.$$eval('main [data-nav]', (b) => b.map((x) => x.dataset.nav));
    expect(keys.length >= 4 && keys.every((k) => sections.includes(k)), `Sprungziele ${keys} passen nicht zur Seite ${sections}`);
    for (const key of [...keys.slice(1, 3), 'mixtape', 'details']) {
      await openMenu(a);
      await a.click(`#section-nav .nav-item[data-key="${key}"]`);
      await expectClosed(a, `Sprung ${key}`);
      await a.waitForFunction((k) => {
        const r = document.querySelector(`main [data-nav="${k}"]`).getBoundingClientRect();
        const bar = document.getElementById('topbar').getBoundingClientRect().bottom;
        const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
        const ok = r.top >= bar - 1 && (r.top < bar + 30 || (end && r.top < innerHeight));
        const still = window.lastTop === r.top;
        window.lastTop = r.top;
        return ok && still;
      }, { polling: 100, timeout: 5000 }, key).catch(() => problems.push(`Sprung zu ${key} nicht unter der Kopfzeile angekommen`));
      const at = await a.evaluate((k) => {
        const el = document.querySelector(`main [data-nav="${k}"]`);
        const d = el.matches('details') ? el : el.querySelector('details.card-fold');
        return { focus: document.activeElement === el, open: d ? d.open : true };
      }, key);
      expect(at.focus && at.open, `Sprung zu ${key}: ${JSON.stringify(at)}`);
      await openMenu(a);
      const current = await a.$$eval('#section-nav [aria-current]', (b) => b.map((x) => x.dataset.key));
      expect(current.join() === key, `Markiert ist „${current}“ statt „${key}“`);
      await a.keyboard.press('Escape');
    }
    expect(await a.evaluate(() => location.hash.length) > 30, 'Fragment verändert');
    // Von unten erreichbar und „Nach oben“
    await openMenu(a);
    await a.evaluate(() => [...document.querySelectorAll('#section-nav .nav-item')].at(-1).click());
    await a.waitForFunction(() => scrollY === 0, { polling: 50, timeout: 5000 }).catch(() => problems.push('„Nach oben“ kommt nicht an'));
    expect(await active(a) === 'H1', '„Nach oben“: Fokus nicht auf der Überschrift');
  });

  const pressed = (p, on) => p.waitForFunction((x) => document.getElementById('music-toggle').getAttribute('aria-pressed') === x, { polling: 50, timeout: 5000 }, String(on)).then(() => true, () => false);
  await step('Musik als Schalter im Menü', async () => {
    const a = people.Anna;
    await openMenu(a);
    await a.click('#music-toggle');
    expect(await pressed(a, true), 'Musik startet nicht');
    await settle(a);
    await a.click('#music-toggle');
    expect(await pressed(a, false) && (await menu(a)).open, 'Musik stoppt nicht oder Menü schließt');
    await a.keyboard.press('Escape');
    await scheme(a, 'light', [{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await a.reload();
    await a.waitForSelector('#section-nav');
    await openMenu(a);
    expect(await a.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.switch'), '::before').transitionDuration) === 0), 'Schalter bewegt sich trotz „Bewegung reduzieren“');
    await scheme(a, 'light');
  });

  await step('Zahl für Neues: am Knopf und am Eintrag, mit vollständigem Namen; nach dem Ansehen weg', async () => {
    const b = people.Ben;
    await b.bringToFront();
    await b.reload();
    await b.waitForSelector('#album-file');
    await (await b.$('#album-file')).uploadFile(join(FIX, 'kerze.png'));
    await b.waitForFunction(() => /Hochladen/.test(document.querySelector('#adventsalbum .album-stage')?.textContent ?? ''), { timeout: 20000 });
    await clickText(b, 'Hochladen', '#adventsalbum');
    await waitText(b, 'Foto geteilt.');
    const a = people.Anna;
    await a.bringToFront();
    await a.reload();
    await a.waitForSelector('#section-nav');
    await a.evaluate(() => window.scrollTo(0, 0));
    const state = () => a.evaluate(() => ({ n: document.getElementById('menu-badge').textContent, name: document.getElementById('menu-toggle').getAttribute('aria-label'),
      item: document.querySelector('#section-nav [data-key="album"]').getAttribute('aria-label') }));
    await a.waitForFunction(() => document.getElementById('menu-badge').textContent === '1', { polling: 100, timeout: 8000 }).catch(() => {});
    const on = await state();
    expect(on.n === '1' && on.name === 'Menü: Adventsalbum, 1 neues Foto' && on.item === 'Adventsalbum, 1 neues Foto', `Zahl: ${JSON.stringify(on)}`);
    await shot(a, 'zahl');
    await openMenu(a);
    await shot(a, 'zahl-offen');
    await a.click('#section-nav [data-key="album"]');
    await a.waitForFunction(() => document.getElementById('menu-badge').textContent === '', { polling: 100, timeout: 8000 }).catch(() => {});
    const off = await state();
    expect(off.n === '' && off.name === null && off.item === 'Adventsalbum', `Zahl bleibt: ${JSON.stringify(off)}`);
  });

  await step('Nichts schwebt über dem Inhalt außer der Kopfzeile; Fokus nie darunter (Handy und breit, vor und zurück)', async () => {
    for (const [page, who] of [[people.Anna, 'Person'], [admin, 'Verwaltung']]) {
      await page.bringToFront();
      for (const vp of [PHONE, { width: 1366, height: 768 }]) {
        await page.setViewport(vp);
        await page.reload();
        await page.waitForSelector('#section-nav');
        await sleep(300);
        const name = `${who} ${vp.width}`;
        const f = await floating(page);
        expect(!f.length, `${name}: schwebt über dem Inhalt: ${f}`);
        await page.evaluate(() => window.scrollTo(0, 900));
        const bar = await page.$eval('#topbar', (b) => ({ top: b.getBoundingClientRect().top, bg: getComputedStyle(b).backgroundColor }));
        expect(bar.top === 0 && /^rgb\(/.test(bar.bg), `${name}: Kopfzeile nicht oben oder durchscheinend (${JSON.stringify(bar)})`);
        const n = [await tabThrough(page, `${name} vorwärts`), await tabThrough(page, `${name} rückwärts`, true)];
        // Härtefall: Das Element liegt genau unter der Kopfzeile, bevor es den Fokus bekommt
        const under = await page.evaluate(async () => {
          const bad = [];
          const bar = document.getElementById('topbar').offsetHeight;
          const list = [...document.querySelectorAll('main button, main input, main summary, main a')].filter((e) => !e.matches(':disabled')).filter((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.top + scrollY > 400 && e.checkVisibility({ contentVisibilityAuto: true }); });
          for (const el of list.slice(0, 20)) {
            document.activeElement.blur();
            window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 10);
            el.focus();
            await new Promise((r) => { requestAnimationFrame(r); });
            if (el.getBoundingClientRect().top < bar - 1) bad.push(`${el.textContent.trim().slice(0, 30) || el.id} ${document.activeElement === el} ${Math.round(el.getBoundingClientRect().top)}`);
          }
          return { n: list.length, bad };
        });
        expect(under.n > 5 && !under.bad.length, `${name}: Fokus bleibt unter der Kopfzeile: ${JSON.stringify(under)}`);
        expect(Math.min(...n) > 10, `${name}: nur ${n} Stationen mit Tab`);
      }
      await page.setViewport(PHONE);
    }
  });

  await step('axe offen und geschlossen, hell und dunkel; 320 px, 200 % und 400 % Zoom, quer, große Schrift, Kontrastmodus', async () => {
    const a = people.Anna;
    for (const [page, who] of [[a, 'Person'], [admin, 'Verwaltung']]) {
      await page.bringToFront();
      await page.evaluate(() => window.scrollTo(0, 0));
      await axe(page, who);
      for (const [vp, name] of [[{ width: 320, height: 568 }, '320 px'], [{ width: 640, height: 400 }, '200 % Zoom'], [{ width: 320, height: 256 }, '400 % Zoom'], [{ width: 844, height: 390 }, 'quer'], [{ width: 1366, height: 768 }, 'breit']]) {
        await page.setViewport(vp);
        await page.evaluate(() => window.scrollTo(0, 0));
        await openMenu(page);
        await sideways(page, `${who} ${name}`);
        await shot(page, `${who}-${name.replace(/\W+/g, '-')}`);
        // Jeder Eintrag lässt sich in den sichtbaren Bereich holen und treffen
        const hidden = await page.evaluate(() => [...document.querySelectorAll('#main-menu button, #main-menu select')].filter((e) => e.getBoundingClientRect().width > 0).filter((e) => {
          e.scrollIntoView({ block: 'nearest' });
          const r = e.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !(hit && (e === hit || e.contains(hit))) || r.height < 43.5;
        }).map((e) => e.id || e.dataset.key));
        expect(!hidden.length, `${who} ${name}: nicht erreichbar oder unter 44 px: ${hidden}`);
        if (vp.height <= 480) expect(await page.$eval('#topbar', (b) => getComputedStyle(b).position) !== 'sticky', `${name}: Kopfzeile klebt trotz niedrigem Fenster`);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.click('#menu-toggle');
        await expectClosed(page, name);
      }
      await page.setViewport(PHONE);
    }
    // Nur Text auf 200 %
    await a.bringToFront();
    await a.evaluate(() => { document.documentElement.style.fontSize = '200%'; window.scrollTo(0, 0); });
    await openMenu(a);
    await sideways(a, 'Text 200 %');
    await shot(a, 'text-200');
    await a.keyboard.press('Escape');
    await sleep(100);
    expect(await tabThrough(a, 'Text 200 %') > 10, 'Text 200 %: Tab kommt nicht weit');
    await a.evaluate(() => { document.documentElement.style.fontSize = ''; });
    // Erzwungene Farben: Zustand des Schalters und aktueller Abschnitt bleiben erkennbar
    const cdp = await a.createCDPSession();
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    await openMenu(a);
    const look = () => a.$eval('#music-toggle .switch', (e) => getComputedStyle(e).backgroundColor);
    const offColor = await look();
    await a.click('#music-toggle');
    await pressed(a, true);
    await settle(a);
    expect(await look() !== offColor, 'Kontrastmodus: Schalter sieht an und aus gleich aus');
    await shot(a, 'kontrast');
    await a.click('#music-toggle');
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
