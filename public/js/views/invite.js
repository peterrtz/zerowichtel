import { h, errorBox, actionButton, currentPage } from '../lib/dom.js';
import * as M from '../lib/model.js';
import { x25519Supported } from '../lib/crypto.js';
import { saveLink, listLinks } from '../lib/store.js';
import { setOccasion } from '../lib/occasions.js';
import { t } from '../lib/i18n.js';
import { page, card, mount, setTitle, loading, notice, roundHeader, factList, md } from './common.js';
import { formatDate, euro } from '../lib/dates.js';
import { parcel } from './gift.js';
import { rulesView } from './rules-editor.js';

export async function renderInvite(root, ictx, { onClaimed }) {
  setTitle(t('Einladung'));
  const startedOn = currentPage();
  const left = () => currentPage() !== startedOn; // Seite inzwischen gewechselt (wie in person.js)
  mount(root, loading());
  let data;
  try {
    data = await M.loadInvite(ictx);
    if (left()) return;
  } catch (e) {
    if (left()) return;
    if (e.status === 410) {
      const mine = listLinks().find((l) => l.kind === 'p' && l.roundId === ictx.roundId && l.pid === ictx.pid);
      mount(root, page(
        notice(t('Diese Einladung wurde bereits angenommen.'), 'warn'),
        mine
          ? card(t('Dein Zugang ist auf diesem Gerät gespeichert'), h('a', { class: 'btn btn-primary', href: mine.fragment }, t('Zur Wichtelrunde')))
          : card(t('Warst das nicht du?'),
            h('p', null, t('Dann hat jemand anderes deinen Link zuerst geöffnet. Bitte die Organisator:in, dir eine neue Einladung zu schicken.')),
            h('p', null, t('Hast du die Einladung selbst angenommen und deinen Link verloren? Dann hilft dein Wiederherstellungscode.')),
            h('a', { class: 'btn', href: '#wiederherstellen' }, t('Zugang wiederherstellen'))),
      ));
    } else if (e.status === 404) {
      mount(root, page(notice(t('Diese Einladung ist ungültig. Vielleicht wurde sie neu ausgestellt oder die Runde ist bereits gelöscht.'), 'warn')));
    } else {
      mount(root, page(errorBox(e)));
    }
    return;
  }

  const { round, meta, name } = data;
  setOccasion(meta.occasion);
  setTitle(meta.title);
  const supported = await x25519Supported();
  if (left()) return;

  const accept = actionButton(t('Einladung annehmen'), async () => {
    const { pctx, recoveryCode } = await M.claimInvite(ictx);
    const fragment = M.personFragment(pctx);
    // who: Name der Person – unterscheidet zwei Zugänge derselben Runde auf einem Gerät (z. B. Helfer:in für jemanden ohne Smartphone)
    saveLink({ kind: 'p', roundId: pctx.roundId, pid: pctx.pid, fragment, title: meta.title, who: name, eventDate: round.eventDate, recoveryCode, confirmed: false });
    if (left()) return; // Zugang ist auf diesem Gerät gespeichert; die neue Seite bleibt stehen
    sessionStorage.setItem('zw.justClaimed', pctx.pid);
    // Einladung aus dem Verlauf ersetzen: Zurück-Taste führt nicht zur eingelösten Einladung.
    history.replaceState(null, '', fragment);
    onClaimed(pctx);
  }, { cls: 'btn btn-primary btn-large' });

  mount(root, page(
    roundHeader(round, meta),
    h('p', { class: 'lead' }, t('Hallo {name}! Du bist eingeladen.', { name })),
    // Noch unbedruckt: Das Muster entsteht erst mit dem Schlüssel, beim Annehmen (2.17)
    round.mode === 'wichteln' && round.status === 'offen'
      ? h('div', { class: 'paper-intro' }, parcel(null, name), h('p', null, meta.budget === null || meta.budget === undefined
        ? t('Bescherung am {date}.', { date: formatDate(round.eventDate) })
        : t('Bescherung am {date}, jedes Geschenk bis {budget}.', { date: formatDate(round.eventDate), budget: euro(meta.budget) })))
      : null,
    meta.greeting ? card(null, md(meta.greeting)) : null,
    round.status !== 'offen'
      ? notice(t('Diese Runde nimmt keine neuen Zusagen mehr an.'), 'warn')
      : card(t('Mitmachen'),
        h('p', null, t('Beim Annehmen erzeugt dein Browser einen persönlichen Schlüssel, den nur du kennst – auch die Organisator:in nicht. Danach sagst du zu oder ab.')),
        supported ? accept : notice(t('Dein Browser ist zu alt für die Verschlüsselung (X25519). Bitte aktualisiere ihn oder nutze einen aktuellen Browser.'), 'error'),
        h('p', { class: 'hint' }, t('Diese Einladung gilt nur für dich und lässt sich genau einmal annehmen.')),
      ),
    card(t('Details zur Runde'), factList(round, meta)),
    round.mode === 'schrott' ? card(t('Spielregeln'), rulesView(meta.rules)) : null,
  ));
}
