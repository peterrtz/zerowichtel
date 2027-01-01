// Browser-Durchlauf 2.17: Geschenkpapier aus dem Schlüssel, Päckchen als ein Knopf, Auspacken (Dauer, Fokus, Tastatur,
// „Bewegung reduzieren“), lange Namen, Hochkontrast, Schrift ohne Datenspur, fünf Schriftstufen, Wiederherstellung.
import { deutsch, settle } from './lang.mjs';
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
let steps = 0;
let axeChecks = 0;
const PHONE = { width: 390, height: 844, deviceScaleFactor: 1 };
const expect = (ok, text) => { if (!ok) problems.push(text); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** csp: echte CSP der App (Standard); nur für axe wird sie umgangen. */
async function newPage({ bypass = false } = {}) {
  const page = await deutsch(await (await browser.createBrowserContext()).newPage());
  if (bypass) await page.setBypassCSP(true);
  await page.setViewport(PHONE);
  page.fonts = [];
  page.on('request', (r) => { if (r.resourceType() === 'font') page.fonts.push(new URL(r.url()).pathname); });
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
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `v38-${name}-${value}.png`), fullPage: true });
  }
  await page.emulateMediaFeatures([]);
}
/** Striche des Papiers als Text: gleiches Papier, gleicher Text. */
const paperOf = (page, sel) => page.$$eval(`${sel} .wrap .ln path`, (p) => p.slice(0, 120).map((x) => x.getAttribute('d')).join('|'));
const sizes = (page) => page.evaluate(() => {
  const s = new Set();
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('.reveal-name') || !e.checkVisibility({ contentVisibilityAuto: true })) continue;
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) s.add(parseFloat(getComputedStyle(e).fontSize));
  }
  return [...s].sort((a, b) => a - b);
});
const allSizes = new Set();
const noteSizes = async (page, where) => {
  const s = await sizes(page);
  s.forEach((x) => allSizes.add(x));
  expect(s[0] >= 14, `${where}: Schrift mit ${s[0]} px`);
};
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const names = ['Łukasz', 'Ben', 'Maximiliane-Charlotte', 'Die Nussknackerinnen vom Archiv'];
const pages = {};
const papers = {};
let admin;

try {
  await step('Startseite: neutrales Papier, eine Schriftdatei, kein Querscrollen', async () => {
    const p = await newPage({ bypass: true });
    await p.goto(srv.base);
    await p.waitForSelector('.hero-strip .wrap');
    await p.evaluate(() => document.fonts.ready);
    expect(await p.evaluate(() => document.fonts.check('700 17px "Atkinson Hyperlegible Next"')), 'Schrift nicht geladen');
    expect(p.fonts.length === 1, `Schriftabrufe: ${p.fonts}`);
    await noteSizes(p, 'Startseite');
    await p.setViewport({ ...PHONE, width: 320 });
    expect(await overflow(p) <= 0, 'Startseite scrollt bei 320 px seitlich');
    await p.setViewport(PHONE);
    await axe(p, 'start');
  });

  let invites;
  await step('Runde mit langen und nichtdeutschen Namen', async () => {
    admin = await newPage();
    await admin.goto(`${srv.base}/#neu`);
    await admin.waitForSelector('form.form');
    await admin.type('input[placeholder^="ZW-"]', srv.organizerCode());
    await admin.type('input[placeholder^="z. B. Familien"]', 'Papierrunde');
    await admin.$eval('form.form', (f) => f.requestSubmit());
    await waitText(admin, 'Zuerst: Admin-Link sichern');
    await clickText(admin, 'Erledigt, ich habe den Link gesichert');
    for (const n of names) {
      await admin.waitForSelector('.add-person input');
      await admin.type('.add-person input', n);
      await admin.$eval('.add-person', (f) => f.requestSubmit());
      await admin.waitForFunction((x) => [...document.querySelectorAll('.person-name')].some((e) => e.textContent === x), { polling: 100 }, n);
    }
    invites = await admin.evaluate(() => Object.fromEntries([...document.querySelectorAll('.person')].map((li) => [li.querySelector('.person-name').textContent, [...li.querySelectorAll('a')].find((a) => a.textContent === 'Selbst hier öffnen').getAttribute('href')])));
    await noteSizes(admin, 'Verwaltung');
  });

  await step('Einladung: unbedrucktes Päckchen; beim Annehmen bekommt es das eigene Muster', async () => {
    for (const n of names) {
      const p = await newPage();
      pages[n] = p;
      await p.goto(`${srv.base}/${invites[n]}`);
      await waitText(p, 'Du bist eingeladen.');
      await p.waitForSelector('.parcel .wrap');
      expect(await p.$$eval('.parcel .ln', (x) => x.length) === 0, `${n}: Einladung ist schon bedruckt`);
      expect((await p.$eval('.parcel-band b', (e) => e.textContent)) === n, `${n}: falscher Name auf der Banderole`);
      await clickText(p, 'Einladung annehmen');
      await waitText(p, 'Das ist dein Geschenkpapier.');
      papers[n] = await paperOf(p, '.paper-intro');
      expect(papers[n].length > 100, `${n}: kein Muster`);
      await noteSizes(p, 'Zugang sichern');
      await clickText(p, 'Erledigt, mein Zugang ist gesichert');
      await waitText(p, 'Bist du dabei?');
      await clickText(p, 'Ich bin dabei');
      await waitText(p, 'Deine Antwort: dabei');
    }
    expect(new Set(Object.values(papers)).size === names.length, 'Zwei Personen haben dasselbe Papier');
    // Der Name darf nicht beeinflussen, was vom Server geladen wird
    expect(names.every((n) => pages[n].fonts.join() === pages.Ben.fonts.join() && pages[n].fonts.length === 1), `Schriftabrufe unterscheiden sich: ${names.map((n) => pages[n].fonts.length)}`);
  });

  await step('Nach der Ziehung: Päckchen ist ein einziger Knopf, der Name steht noch nirgends', async () => {
    await admin.reload();
    await waitText(admin, 'Jetzt auslosen');
    await clickText(admin, 'Jetzt auslosen');
    await waitText(admin, 'Schon nachgesehen');
    expect(await admin.$$eval('.parcels li', (x) => x.length) === names.length, 'Verwaltung: Päckchen fehlen');
    for (const n of names) {
      const p = pages[n];
      await p.reload();
      await p.waitForSelector('.gift');
      expect(await paperOf(p, '.gift') === papers[n], `${n}: Päckchen hat ein anderes Papier als die Einladung`);
      const r = await p.evaluate((all, me) => {
        const g = document.querySelector('.gift');
        const hit = (sel) => { const b = g.querySelector(sel).getBoundingClientRect(); return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('button') === g; };
        g.scrollIntoView({ block: 'center' });
        return { one: document.querySelectorAll('.card-reveal button').length, hits: ['.seal', '.parcel-band b', '.gift-label', '.wrap'].map(hit), label: g.getAttribute('aria-label'), others: all.filter((x) => x !== me && document.querySelector('.card-reveal').textContent.includes(x)) };
      }, names, n);
      expect(r.one === 1 && r.hits.every(Boolean), `${n}: nicht überall antippbar ${JSON.stringify(r)}`);
      expect(r.label === `Päckchen auspacken, nur für ${n}`, `${n}: Knopf heißt „${r.label}“`);
      expect(r.others.length === 0, `${n}: vor dem Auspacken steht schon ${r.others}`);
      for (const width of [320, 390]) {
        await p.setViewport({ ...PHONE, width });
        const over = await p.evaluate(() => { const a = document.querySelector('.parcel-band b'); const range = document.createRange(); range.selectNodeContents(a); return Math.round(range.getBoundingClientRect().right - document.querySelector('.seal').getBoundingClientRect().left); });
        expect(over <= 0 && await overflow(p) <= 0, `${n}: Banderole ragt bei ${width} px ${over} px unter das Siegel`);
      }
      await p.setViewport(PHONE);
    }
  });

  await step('Auspacken per Tipp auf das Siegel: höchstens 700 ms, Fokus auf dem Namen', async () => {
    const p = pages.Ben;
    await p.bringToFront();
    await p.evaluate(() => {
      window.seen = {};
      new MutationObserver(() => {
        if (document.querySelector('.unwrap-layer')) window.seen.start ??= performance.now();
        else if (window.seen.start) window.seen.end ??= performance.now();
      }).observe(document.body, { childList: true, subtree: true });
    });
    const box = await (await p.$('.gift .seal')).boundingBox();
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const plan = await p.evaluate(() => Math.max(0, ...document.getAnimations().filter((a) => a.effect.target.closest('.unwrap-layer')).map((a) => a.effect.getComputedTiming().endTime)));
    expect(await p.$eval('.reveal-rest', (e) => e.inert), 'Wunschliste ist beim Auspacken schon anklickbar (Doppelklick)');
    await p.waitForSelector('.reveal-head');
    expect(await p.evaluate(() => document.activeElement.classList.contains('reveal-head')), 'Fokus nicht auf dem Namen');
    expect(/^Du beschenkst \S/.test(await p.$eval('.reveal-head', (e) => e.textContent)), 'Überschrift nennt nicht „Du beschenkst …“');
    await p.waitForFunction(() => window.seen.end, { polling: 20, timeout: 3000 });
    const ms = await p.evaluate(() => window.seen.end - window.seen.start);
    // Geplante Dauer hart prüfen; die gemessene hängt von der Last des Rechners ab
    expect(plan > 300 && plan <= 700, `Auspacken ist auf ${plan} ms angelegt`);
    expect(ms < 2000, `Auspacken dauert ${Math.round(ms)} ms`);
    console.log(`     Auspacken: angelegt auf ${plan} ms, gemessen ${Math.round(ms)} ms`);
    await p.waitForFunction(() => !document.querySelector('.reveal-rest').inert, { timeout: 3000 }).catch(() => problems.push('Wunschliste bleibt gesperrt'));
    expect(await paperOf(p, '.reveal-strip') !== '', 'Papierstreifen fehlt');
    await noteSizes(p, 'ausgepackt');
  });

  await step('Auspacken mit der Tastatur und mit „Bewegung reduzieren“: sofort, ohne Animation', async () => {
    const p = pages['Łukasz'];
    await p.bringToFront();
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await p.focus('.gift');
    await p.keyboard.press('Enter');
    const r = await p.evaluate(() => ({ layer: !!document.querySelector('.unwrap-layer'), focus: document.activeElement.classList.contains('reveal-head'), ring: getComputedStyle(document.activeElement).outlineStyle }));
    expect(!r.layer && r.focus && r.ring === 'solid', `Tastatur: ${JSON.stringify(r)}`);
    await p.emulateMediaFeatures([]);
  });

  await step('Name so groß wie möglich, kein Wort getrennt, nichts läuft über (320, 390, 1280 px)', async () => {
    for (const n of names.slice(2)) { await pages[n].bringToFront(); await pages[n].click('.gift'); await pages[n].waitForSelector('.reveal-name'); await sleep(900); }
    const log = [];
    for (const n of names) {
      const p = pages[n];
      await p.bringToFront();
      for (const width of [320, 390, 1280]) {
        await p.setViewport({ width, height: 844 });
        await sleep(120);
        const r = await p.evaluate(() => {
          const el = document.querySelector('.reveal-name');
          const band = el.closest('.reveal-band').getBoundingClientRect();
          const text = el.firstChild;
          const split = [];
          // Steht ein Wort auf zwei Zeilen? (Bindestrich ist ein erlaubter Umbruch)
          for (const m of text.data.matchAll(/[^\s-]+-?/g)) {
            const range = document.createRange(); range.setStart(text, m.index); range.setEnd(text, m.index + m[0].length);
            if (new Set([...range.getClientRects()].map((x) => Math.round(x.top))).size > 1) split.push(m[0]);
          }
          const range = document.createRange(); range.selectNodeContents(el);
          return { name: text.data, size: parseFloat(getComputedStyle(el).fontSize), split, over: Math.round(range.getBoundingClientRect().right - band.right), page: document.documentElement.scrollWidth - document.documentElement.clientWidth };
        });
        expect(!r.split.length && r.over <= 0 && r.page <= 0, `${width} px: ${JSON.stringify(r)}`);
        expect(r.size >= 28 && r.size <= 88, `${width} px: Name mit ${r.size} px`);
        log.push(`${r.name.slice(0, 12)} ${width}: ${r.size}`);
      }
      await p.setViewport(PHONE);
    }
    console.log(`     ${log.join(' · ')}`);
  });

  await step('Hochkontrast: kein Muster, Päckchen und Karte mit klaren Kanten', async () => {
    const p = await newPage();
    const cdp = await p.createCDPSession();
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    await p.goto(`${srv.base}/${await pages.Ben.evaluate(() => location.hash)}`);
    await p.waitForSelector('.gift');
    const r = await p.evaluate(() => ({ wrap: document.querySelector('.gift .wrap').getBoundingClientRect().height, border: getComputedStyle(document.querySelector('.parcel')).borderTopWidth }));
    expect(r.wrap === 0 && r.border === '2px', `Hochkontrast: ${JSON.stringify(r)}`);
    await p.click('.gift');
    expect(await p.$('.reveal-head') !== null && await p.$('.unwrap-layer') === null, 'Hochkontrast: Auspacken mit Kachelanimation');
    await p.close();
  });

  await step('Nach der Wiederherstellung dasselbe Papier', async () => {
    const code = await pages.Ben.evaluate(() => JSON.parse(Object.entries(localStorage).find(([, v]) => v.includes('recoveryCode'))[1]));
    const entry = JSON.stringify(code).match(/"recoveryCode":"([^"]+)"/)[1];
    const p = await newPage({ bypass: true });
    await p.goto(`${srv.base}/#wiederherstellen/${entry}`);
    await p.waitForSelector('main button');
    await p.evaluate(() => [...document.querySelectorAll('main button')].find((b) => /wiederherstellen/i.test(b.textContent)).click());
    await p.waitForSelector('.gift', { timeout: 10000 });
    expect(await paperOf(p, '.gift') === papers.Ben, 'Nach der Wiederherstellung ist das Papier ein anderes');
    await axe(p, 'paeckchen');
    await p.click('.gift');
    await sleep(900);
    await axe(p, 'ausgepackt');
  });

  await step('Höchstens fünf Schriftgrößen neben dem Namen', async () => {
    expect(allSizes.size <= 5, `Schriftgrößen: ${[...allSizes].sort((a, b) => a - b)}`);
    console.log(`     Schriftgrößen: ${[...allSizes].sort((a, b) => a - b).join(', ')} px`);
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
