import { h } from '../lib/dom.js';
import { listLinks, removeLink, storageAvailable } from '../lib/store.js';
import { formatShort } from '../lib/dates.js';
import { page, card, mount, setTitle, notice } from './common.js';
import { t } from '../lib/i18n.js';
import { heroStrip } from './gift.js';
import { donationCard, loadInfo } from '../lib/donation.js';

// So lange wartet die Startseite höchstens auf die Auskunft, ob ein Code nötig ist (Platz ist schon reserviert)
const WAIT_MS = 600;

/** Braucht man zum Anlegen einen Code? null = unbekannt (Server antwortet nicht). */
export const codeNeeded = (info) => (info ? !!info.requireOrganizerCode && !info.openCreation?.available : null);

/**
 * Knöpfe der Startseite (2.16). Wer keinen Code hat, kann keine Runde anlegen – dann steht das Ausprobieren vorn.
 * Die Auswahl fällt einmal, bevor die Knöpfe sichtbar werden: Ein Knopf, der unter dem Finger den Text wechselt, wäre
 * schlimmer als eine kurze Lücke.
 */
function heroActions() {
  const main = h('a', { class: 'btn btn-primary btn-large' });
  const second = h('a', { class: 'btn btn-large' });
  const set = (a, href, label) => { a.setAttribute('href', href); a.textContent = label; };
  const el = h('div', { class: 'hero-actions is-pending' }, main, second,
    h('a', { class: 'btn btn-large btn-ghost', href: '#wiederherstellen' }, t('Zugang wiederherstellen')));
  let decided = false;
  const decide = (info) => {
    if (decided) return;
    decided = true;
    if (codeNeeded(info)) {
      set(main, '#demo', t('Ziehung ausprobieren'));
      set(second, '#neu', t('Mit Code eine Runde anlegen'));
    } else {
      set(main, '#neu', t('Neue Wichtelrunde anlegen'));
      set(second, '#demo', t('Ziehung ausprobieren'));
    }
    el.classList.remove('is-pending');
  };
  set(main, '#neu', t('Neue Wichtelrunde anlegen'));
  set(second, '#demo', t('Ziehung ausprobieren'));
  loadInfo().then(decide);
  setTimeout(() => decide(null), WAIT_MS);
  return el;
}

export function renderHome(root) {
  setTitle('');
  const links = listLinks();
  const list = h('ul', { class: 'round-list' });
  for (const e of links) {
    const role = e.kind === 'a' ? t('Organisation') : t('Teilnahme');
    const del = h('button', {
      type: 'button',
      class: 'btn btn-ghost btn-small',
      title: t('Nur von diesem Gerät entfernen'),
      on: {
        click: () => {
          if (!confirm(e.kind === 'a'
            ? t('„{title}“ von diesem Gerät entfernen?\n\nDie Runde selbst bleibt bestehen. Ohne gesicherten Link kommst du nicht mehr in die Verwaltung.', { title: e.title })
            : t('„{title}“ von diesem Gerät entfernen?\n\nDie Runde selbst bleibt bestehen. Ohne gesicherten Link brauchst du deinen Wiederherstellungscode.', { title: e.title }))) return;
          removeLink(e);
          renderHome(root);
        },
      },
    }, t('Entfernen'));
    list.appendChild(h('li', null,
      h('a', { href: e.fragment, class: 'round-link' },
        h('span', { class: 'round-link-title' }, e.title || t('Wichtelrunde')),
        h('span', { class: 'round-link-meta' }, `${role}${e.who ? ' · ' + e.who : ''}${e.eventDate ? ' · ' + formatShort(e.eventDate) : ''}`),
      ),
      del,
    ));
  }

  // Unterstützungslink des Betreibers (2.12), nur falls eingeschaltet; kommt nachträglich, blockiert nichts
  const support = donationCard(card);

  // Wer schon Runden auf dem Gerät hat, will zu ihnen: Sie stehen direkt unter der Überschrift
  const title = h('h1', null, t('Wichteln ohne Konto.'), ' ', t('Und ohne Datenspur.'));
  const intro = [
    h('p', { class: 'lead' }, t('ZeroWichtel lost aus, wer wen beschenkt – Ende-zu-Ende-verschlüsselt. Der Server kann weder Namen noch Wünsche noch die Zuordnung lesen. Spätestens 14 Tage nach dem Wichteldatum ist alles gelöscht.')),
    heroActions(),
  ];

  mount(root, page(
    heroStrip(),
    h('section', { class: 'hero' }, title, links.length ? null : intro),
    !storageAvailable() ? notice(t('Dieser Browser speichert keine Daten (z. B. privater Modus). Sichere deine Links unbedingt selbst.'), 'warn') : null,
    links.length ? [card(t('Meine Runden auf diesem Gerät'), list), h('div', { class: 'hero-more' }, intro)] : null,
    card(t('So funktioniert’s'),
      h('ol', { class: 'steps' },
        h('li', null, h('strong', null, t('Runde anlegen. ')), t('Titel, Spielart, Betragslimit und Fristen festlegen.')),
        h('li', null, h('strong', null, t('Einladen. ')), t('Jede Person bekommt einen eigenen Link – per Signal, Threema, Nachrichten oder E-Mail. Oder du teilst einen Gruppenlink, über den sich alle selbst eintragen.')),
        h('li', null, h('strong', null, t('Zusagen. ')), t('Alle sagen „dabei“ oder „diesmal raus“.')),
        h('li', null, h('strong', null, t('Losen und wünschen. ')), t('Die Ziehung passiert verschlüsselt im Browser; jede:r sieht nur die eigene Person und deren Wünsche.')),
      ),
      h('p', { class: 'muted' }, t('Keine Konten, keine Passwörter, keine Cookies, kein Tracking.')),
      h('p', { class: 'home-links' },
        h('a', { href: '#wuerfel' }, t('Nur Schrottwichteln würfeln – ganz ohne Runde →')), h('br'),
        h('a', { href: '#analog' }, t('Analoge Wichtelrunde zum Ausdrucken – ganz ohne Handy →'))),
    ),
    support,
  ));
}
