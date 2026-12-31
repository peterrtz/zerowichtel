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
  return page;
}

/**
 * Vor einer Messung (axe) das Ende laufender Übergänge abwarten: Mitten im Überblenden – etwa nach dem Umschalten auf
 * Dunkel – stimmen die Farben noch nicht. Endlos laufende Animationen (Ladeanzeige) bleiben außen vor.
 */
export const settle = (page) => page.evaluate(() => Promise.race([
  Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))),
  new Promise((r) => { setTimeout(r, 3000); }),
]).then(() => {}));
