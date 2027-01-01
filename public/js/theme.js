// ZeroWichtel – Hell/Dunkel. Läuft als normales Skript im <head>, damit das Design
// vor dem ersten Zeichnen feststeht (kein Aufblitzen). Kein Inline-Code (CSP).
// Gespeichert wird die Wahl nur auf diesem Gerät (localStorage), auf ausdrücklichen Wunsch.
(function () {
  'use strict';
  const KEY = 'zw.theme';
  const COLORS = { light: '#1f3d2b', dark: '#111612' };
  const root = document.documentElement;
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function stored() {
    try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : null; } catch (e) { return null; }
  }
  function effective() { return stored() || (mq && mq.matches ? 'dark' : 'light'); }
  function apply() {
    const s = stored();
    if (s) root.setAttribute('data-theme', s); else root.removeAttribute('data-theme');
    const eff = effective();
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    for (let i = 0; i < metas.length; i++) {
      if (s) metas[i].setAttribute('content', COLORS[eff]);
      else metas[i].setAttribute('content', metas[i].getAttribute('media') && metas[i].getAttribute('media').indexOf('dark') >= 0 ? COLORS.dark : COLORS.light);
    }
    // Auswahl im Menü: Wie Gerät / Hell / Dunkel
    const sel = document.getElementById('theme-select');
    if (sel) sel.value = s || '';
  }

  function set(v) {
    try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { /* privater Modus: nur für diese Sitzung */ }
    if (!v) root.removeAttribute('data-theme');
    apply();
  }

  apply();
  if (mq && mq.addEventListener) mq.addEventListener('change', apply);

  document.addEventListener('DOMContentLoaded', function () {
    apply();
    const sel = document.getElementById('theme-select');
    if (sel) sel.addEventListener('change', function () { set(sel.value === 'light' || sel.value === 'dark' ? sel.value : null); });
  });
  // Falls localStorage blockiert ist, gilt die Wahl wenigstens bis zum Neuladen
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
})();
