// ZeroWichtel – Teilen über das System-Teilen-Menü (Signal, Threema, Nachrichten/iMessage/RCS, Mail …).
// Kein Messenger-API, keine Telefonnummern auf dem Server.

import { h, toast } from './dom.js';
import { t } from './i18n.js';

export function canShare() {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

/** at = Knopf, unter dem die Rückmeldung stehen soll (in actionButton nicht nötig). */
export async function copyText(text, at = undefined) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t('In die Zwischenablage kopiert.'), 'ok', at);
    return true;
  } catch {
    // Fallback ohne Clipboard-API
    const focus = document.activeElement;
    const ta = h('textarea', { class: 'visually-hidden', readonly: true });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    focus?.focus?.({ preventScroll: true }); // sonst landet der Fokus am Seitenanfang
    toast(ok ? t('In die Zwischenablage kopiert.') : t('Kopieren nicht möglich – bitte manuell markieren.'), ok ? 'ok' : 'error', at);
    return ok;
  }
}

/** Öffnet das Teilen-Menü. Der Link steht im Text, damit ihn alle Apps mitnehmen. */
export async function shareText(title, text, at = undefined) {
  if (canShare()) {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'aborted';
    }
  }
  await copyText(text, at);
  return 'copied';
}

/** Leiste mit Teilen, Kopieren, SMS und E-Mail. */
export function shareBar({ title, text, subject, compact = false }) {
  const enc = encodeURIComponent;
  return h('div', { class: ['share-bar', compact && 'share-bar-compact'] },
    h('button', { type: 'button', class: 'btn btn-primary', on: { click: (ev) => shareText(title, text, ev.currentTarget) } },
      canShare() ? t('Teilen …') : t('Kopieren')),
    canShare() ? h('button', { type: 'button', class: 'btn', on: { click: (ev) => copyText(text, ev.currentTarget) } }, t('Kopieren')) : null,
    h('a', { class: 'btn', href: `sms:?&body=${enc(text)}` }, 'SMS'),
    h('a', { class: 'btn', href: `mailto:?subject=${enc(subject || title)}&body=${enc(text)}` }, 'E-Mail'),
  );
}
