// Verschiebt die Uhr eines Node-Prozesses um ZW_FAKE_OFFSET Millisekunden (nur Tests).
// Eingebunden über NODE_OPTIONS=--import …, damit Testprozess, Server und CLI dieselbe Uhr haben; die Uhr läuft weiter.
// Im Produktivcode gibt es dafür keinen Schalter.
const offset = Number(process.env.ZW_FAKE_OFFSET || 0);
if (offset) {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...args) {
      if (args.length) super(...args);
      else super(Real.now() + offset);
    }

    static now() { return Real.now() + offset; }
  };
}
