// Browser-Tests laufen mit deutscher Oberfläche, unabhängig von der Sprache des Test-Chromes.
// Mit ZW_FAKE_OFFSET (siehe fixed-date.mjs) bekommt auch der Browser die verschobene Uhr.
export async function deutsch(page) {
  await page.evaluateOnNewDocument((offset) => {
    Object.defineProperty(navigator, 'languages', { get: () => ['de-DE', 'de'] });
    Object.defineProperty(navigator, 'language', { get: () => 'de-DE' });
    if (!offset) return;
    const Real = Date;
    globalThis.Date = class extends Real {
      constructor(...args) {
        if (args.length) super(...args);
        else super(Real.now() + offset);
      }

      static now() { return Real.now() + offset; }
    };
  }, Number(process.env.ZW_FAKE_OFFSET || 0));
  // Puppeteer hält ein Element für klickbar, sobald es im Fenster liegt – auch unter der stehenden Kopfzeile (2.16)
  const click = page.click.bind(page);
  page.click = async (selector, options) => {
    await page.$eval(selector, (el) => {
      const bar = document.getElementById('topbar');
      if (bar && !bar.contains(el) && el.getBoundingClientRect().top < bar.getBoundingClientRect().bottom) el.scrollIntoView({ block: 'center' });
    });
    await click(selector, options);
    // Nach dem Auspacken ist die Karte 0,7 s gesperrt (gegen Doppelklicks, 2.17); schneller als jeder Mensch wäre nur der Test
    if (selector === '.gift') await page.waitForFunction(() => document.querySelector('.reveal-rest')?.inert === false, { polling: 50, timeout: 5000 });
  };
  return page;
}

/**
 * Vor einer Messung (axe) das Ende laufender Übergänge abwarten: Mitten im Überblenden – etwa nach dem Umschalten auf
 * Dunkel – stimmen die Farben noch nicht. Endlos laufende Animationen (Ladeanzeige) bleiben außen vor. Gemessen wird am
 * Seitenanfang: Mitten auf der Seite hielte axe einen gerade halb unter die Kopfzeile gescrollten Knopf für zu klein.
 */
export const settle = (page) => page.evaluate(() => Promise.race([
  Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))),
  new Promise((r) => { setTimeout(r, 3000); }),
]).then(() => window.scrollTo({ top: 0, behavior: 'instant' })));

/** Menü in der Kopfzeile aufklappen (2.16), falls es zu ist. */
export async function openMenu(page) {
  if (await page.$eval('#menu-toggle', (b) => b.getAttribute('aria-expanded')) !== 'true') await page.click('#menu-toggle');
}

/**
 * Eingeklappte Karten aufklappen (Verwaltung seit 2.16: „Werkzeuge“). Ohne Titel alle samt „Alle Schritte“ – für axe und
 * Breitenprüfungen, die Zugeklapptes sonst übergehen würden.
 */
export const openCards = (page, ...titles) => page.evaluate((list) => {
  for (const d of document.querySelectorAll('main details.card-fold, main details.all-steps')) {
    const title = d.querySelector('summary').textContent.trim();
    if (!list.length || list.some((x) => title.startsWith(x))) d.open = true;
  }
}, titles);
