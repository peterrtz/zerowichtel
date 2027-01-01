import { h, toast, errorBox, actionButton, noteLine, announce as say, currentPage } from '../lib/dom.js';
import * as M from '../lib/model.js';
import { saveLink, removeLink, findLink, updateLink } from '../lib/store.js';
import { shareBar } from '../lib/share.js';
import { relative, nowSec, formatDate, euro, calendarDaysUntil } from '../lib/dates.js';
import { setOccasion } from '../lib/occasions.js';
import { t, tn } from '../lib/i18n.js';
import { page, card, chip, mount, setTitle, loading, notice, roundHeader, factList, md, printRecovery, qrSvg, codeView, calendarButton, personTimeline, fold } from './common.js';
import { personDrawSection } from './person-draw.js';
import { schrottCard } from './game.js';
import { countdownLine } from './extras.js';
import { parcel, paperStrip, printPaper } from './gift.js';
import { paperCode } from '../lib/pattern.js';
import { personQuestionsCard, helpButton } from './questions.js';
import { mixtapeCard } from './mixtape.js';
import { personAlbumCard } from './album.js';
import { navTarget, sectionNav } from './section-nav.js';
import { personAnnounceCard } from './announce.js';
import { donationCard } from '../lib/donation.js';
import { forgetAnonQuestions } from '../lib/questions.js';
import { recoveryPng, saveImage } from '../lib/recovery-image.js';
import { setStaleLinkHandler } from '../lib/api.js';

/**
 * Eigene offene Aufgaben (2.14) für die Nachricht der Organisator:in: nur, was die Person selbst noch tun kann.
 * Wird auf dem Gerät berechnet; niemand sonst erfährt das Ergebnis.
 */
export function openTodos({ round, me, confirmed, now = nowSec(), teams = null, myTeam = null, giftDone = false, postOpen = 0 }) {
  const todos = [];
  if (!confirmed) todos.push(t('Zugang sichern: persönlichen Link speichern und den Wiederherstellungscode aufheben.'));
  if (me.rsvp === 'raus') return todos;
  const wichteln = round.mode === 'wichteln';
  if (round.status === 'offen') {
    if (me.rsvp === 'offen' && now < round.rsvpDeadline) todos.push(t('Zu- oder absagen – bis {date}.', { date: formatDate(round.rsvpDeadline) }));
    if (wichteln && teams && me.rsvp === 'dabei' && (!myTeam || !teams.some((x) => x.id === myTeam))) todos.push(t('Team wählen – bis zur Auslosung.'));
  }
  if (wichteln && !teams && me.rsvp === 'dabei' && !me.wishCt && round.wishDeadline && now < round.wishDeadline
    && (round.status === 'offen' || me.assignmentCt)) {
    todos.push(t('Wünsche eintragen (oder „keine Idee“) – bis {date}.', { date: formatDate(round.wishDeadline) }));
  }
  if (postOpen > 0) todos.push(tn(postOpen, 'Wichtelpost beantworten: {n} offene Frage.', 'Wichtelpost beantworten: {n} offene Fragen.'));
  const giftable = now < round.eventDate && me.rsvp === 'dabei' && (wichteln ? round.status === 'gezogen' && !!me.assignmentCt : true);
  if (giftable && !giftDone) {
    todos.push(wichteln
      ? t('Geschenk besorgen bis {date} – danach oben „besorgt und verpackt“ abhaken.', { date: formatDate(round.eventDate) })
      : t('Schrottgeschenk einpacken und am {date} mitbringen.', { date: formatDate(round.eventDate) }));
  }
  return todos;
}

/**
 * Phase der Runde aus Sicht der Person (2.15) – davon hängt ab, was oben steht:
 * antwort (noch nicht geantwortet), vorher (dabei, nicht ausgelost), geschenk (ausgelost), danach (ab der Bescherung),
 * raus (abgesagt), zuschauen (ausgelost, aber nicht dabei).
 */
export function personPhase({ round, me, now = nowSec() }) {
  if (me.rsvp === 'raus') return 'raus';
  if (round.status !== 'offen' && round.mode === 'wichteln' && !me.assignmentCt) return 'zuschauen';
  if (now >= round.eventDate) return 'danach';
  if (round.status === 'offen') return me.rsvp === 'offen' ? 'antwort' : 'vorher';
  return 'geschenk';
}

/**
 * Welche Abschnitte oben stehen und welche unter „Mehr zu dieser Runde“ eingeklappt sind (2.15).
 * Reihenfolge = Anzeige; was es auf der Seite nicht gibt, fällt weg.
 * later = „Später – erst zusagen“ gewählt; wrapped = Päckchen noch nicht ausgepackt (2.16).
 */
export function personLayout({ phase, confirmed, later = false, wrapped = false, postOpen = 0, hasPost = false, needsWish = false, dice = false }) {
  const top = [];
  // Ein noch geschlossenes Päckchen steht vor allem anderen (2.16)
  if (phase === 'geschenk' && wrapped) top.push('wichtel');
  if (postOpen) top.push('post');
  // Zugang sichern: zuerst, außer jemand will erst antworten („Später“), hat abgesagt oder beschenkt schon jemanden
  const accessFirst = !confirmed && !later && phase !== 'geschenk' && phase !== 'raus';
  if (accessFirst) top.push('zugang');
  if (phase === 'antwort' || phase === 'raus') top.push('zusage');
  if (phase === 'geschenk') top.push('wichtel');
  if (!confirmed) top.push('zugang');
  if (phase === 'antwort') top.push('greeting');
  if (phase === 'vorher') top.push('team', 'wuensche');
  if (phase === 'geschenk') {
    if (needsWish) top.push('wuensche');
    if (hasPost) top.push('post');
  }
  if (phase === 'danach') top.push('post', 'wichtel', 'album');
  if (dice) top.push('schrott');
  // Mixtape und Album erst nach der Antwort (vorher lenken sie ab)
  const more = ['zusage', 'team', 'wuensche', 'post', 'fragen', ...(phase === 'antwort' ? [] : ['album', 'mixtape']), 'schrott', 'details', 'zugang', 'email'];
  const shown = [...new Set(top)];
  return { top: shown, more: more.filter((x) => !shown.includes(x)) };
}

/**
 * Der eine nächste Schritt für „Was jetzt?“ (2.16), aus Status, Terminen und dem, was die Person selbst getan hat.
 * null = keine Karte: Ein geschlossenes Päckchen ist selbst der nächste Schritt. Alles Weitere steht unter „Dein Weg“.
 */
export function nowStep({ round, me, confirmed, later = false, wrapped = false, now = nowSec(), budget, teams = null, myTeam = null, giftDone = false }) {
  const phase = personPhase({ round, me, now });
  const event = { date: formatDate(round.eventDate) };
  const wichteln = round.mode === 'wichteln';
  const bring = () => (giftDone
    ? t('Dein Geschenk ist gefunden und verpackt. Komm am {date} zum Spieleabend und bring es mit.', event)
    : t('Komm am {date} zum Spieleabend und bring ein eingepacktes Schrottgeschenk mit.', event));
  const over = () => t('Die Runde ist vorbei. Alle Daten werden spätestens am {date} gelöscht.', { date: formatDate(round.deleteAfter) });
  switch (phase) {
    case 'raus':
      if (wichteln && round.status !== 'offen') return t('Bei dieser Ziehung bist du nicht dabei.');
      return t('Du bist diesmal raus. Es gibt nichts weiter zu tun.');
    case 'zuschauen': return t('Bei dieser Ziehung bist du nicht dabei.');
    case 'antwort': {
      if (now >= round.rsvpDeadline) return t('Die Antwortfrist ist vorbei. Ohne Zusage bist du nicht dabei – frag notfalls die Organisator:in.');
      const by = { date: formatDate(round.rsvpDeadline) };
      return confirmed || later ? t('Sag zu oder ab – bis {date}.', by) : t('Sichere deinen Zugang, dann sag zu oder ab – bis {date}.', by);
    }
    case 'vorher':
      if (!confirmed) return t('Sichere deinen Zugang. Das dauert nur einen Moment.');
      if (!wichteln) return bring();
      if (teams) {
        return !myTeam || !teams.some((x) => x.id === myTeam)
          ? t('Wähl unten dein Team – bis zur Auslosung.')
          : t('Warte auf die Auslosung. Danach seht ihr hier, welches Team ihr beschenkt, und schreibt gemeinsam euren Team-Wunschzettel.');
      }
      return !me.wishCt && now < round.wishDeadline
        ? t('Trag deine Wünsche ein (oder „keine Idee“) – bis {date}.', { date: formatDate(round.wishDeadline) })
        : t('Warte auf die Ziehung. Danach siehst du hier, wen du beschenkst.');
    case 'geschenk':
      if (!wichteln) return bring();
      if (wrapped) return null;
      if (giftDone) return t('Alles erledigt: Geschenk besorgt und verpackt. Jetzt nur noch auf die Bescherung am {date} warten.', event);
      return teams
        ? t('Besorgt gemeinsam ein Geschenk bis {date} (Betragslimit: {budget}).', { ...event, budget: euro(budget) })
        : t('Besorg ein Geschenk bis {date} (Betragslimit: {budget}).', { ...event, budget: euro(budget) });
    default: { // danach
      const after = round.eventDate + 7 * 86400;
      return wichteln && me.assignmentCt && now < after ? t('Rate, wer dein Wichtel war, und sag anonym Danke – bis {date}.', { date: formatDate(after) }) : over();
    }
  }
}

/**
 * Zweites Gerät (2.13.2): QR-Code mit dem persönlichen Link. Anders als der Wiederherstellungscode erzeugt er keinen
 * neuen Zugang – beide Geräte bleiben angemeldet. Der Code wird erst auf Knopfdruck gezeigt (er enthält den Schlüssel).
 */
function secondDevice(link) {
  const box = h('div', { class: 'second-device-qr' });
  const details = h('details', { class: 'inline-details second-device' },
    h('summary', null, t('Auf weiterem Gerät öffnen')),
    h('p', { class: 'hint' }, t('Scanne den Code mit der Kamera des anderen Geräts (z. B. Handy). Die Runde ist dann auf beiden Geräten offen. Den Code niemandem zeigen – er enthält deinen Schlüssel.')),
    box);
  details.addEventListener('toggle', () => {
    if (details.open && !box.firstChild) box.append(qrSvg(link, { size: 200, label: t('QR-Code mit deinem persönlichen Link') }));
    if (!details.open) box.replaceChildren();
  });
  return details;
}

// Schlüssel im Sprungmenü (section-nav.js); null = kein eigener Menüpunkt
const NAV_KEYS = { zugang: 'zugang', zusage: 'zusage', team: 'team', wuensche: 'wuensche', wichtel: 'wichtel', post: 'post', fragen: 'fragen', album: 'album', mixtape: 'mixtape', schrott: 'schrott', details: 'details', email: 'email' };

// Nach Zu- oder Absage ordnet sich die Seite neu: Die Rückmeldung steht dann in „Was jetzt?“, und die Seite springt dorthin
let answered = null;
// „Später – erst zusagen“ (2.16): gilt, bis geantwortet ist oder die App neu geladen wird
const accessLater = new Set();

/** „Was jetzt?“ – die eine hervorgehobene Karte der Seite, mit genau einem nächsten Schritt (2.16). */
function nowCard(step, message, ...rest) {
  const c = card(t('Was jetzt?'), message ? noteLine(message) : null, h('p', { class: 'next-step' }, step), ...rest);
  c.classList.add('card-now');
  return c;
}

export async function renderPerson(root, pctx) {
  // Wechselt jemand die Seite, während hier noch geladen wird, darf diese Runde nicht mehr über die neue Seite malen
  const startedOn = currentPage();
  const left = () => currentPage() !== startedOn;
  setTitle(t('Wichtelrunde'));
  mount(root, loading());
  let data;
  try {
    data = await M.loadMe(pctx);
    if (left()) return;
  } catch (e) {
    if (left()) return;
    if (e.status === 404) {
      removeLink({ kind: 'p', roundId: pctx.roundId, pid: pctx.pid });
      mount(root, page(
        h('h1', null, t('Link nicht mehr gültig')),
        notice(t('Dieser Link ist nicht mehr gültig. Entweder wurde die Runde gelöscht, die Organisator:in hat dich neu eingeladen, oder dein Zugang wurde auf einem anderen Gerät wiederhergestellt.'), 'warn'),
        h('p', { class: 'hint' }, t('Wurde der Wiederherstellungscode auf einem anderen Gerät eingelöst, gilt nur noch der Zugang dort. Öffne die Runde auf dem anderen Gerät und hol dir von dort mit „Auf weiterem Gerät öffnen“ den Zugang auch hierher.')),
        h('p', null, h('a', { class: 'btn', href: '#wiederherstellen' }, t('Zugang wiederherstellen')), ' ', h('a', { class: 'btn btn-ghost', href: '#' }, t('Startseite'))),
      ));
    } else {
      mount(root, page(errorBox(e), h('p', null, actionButton(t('Erneut versuchen'), () => renderPerson(root, pctx)))));
    }
    return;
  }

  const { round, meta, name, me, counts } = data;
  const key = { kind: 'p', roundId: pctx.roundId, pid: pctx.pid };
  const fragment = M.personFragment(pctx);
  const known = findLink(key);
  // Wie beim Admin-Link (2.14): Kennt dieses Gerät die Runde noch nicht, wurde der persönliche Link von außen geöffnet
  // (gespeichert, geteilt, per QR-Code vom anderen Gerät) – er ist also gesichert. Nachgefragt wird nur auf dem Gerät,
  // auf dem die Einladung angenommen wurde, bis dort „gesichert“ bestätigt ist.
  saveLink({ ...(known || { confirmed: true }), ...key, fragment, title: meta.title, who: name, eventDate: round.eventDate });
  setOccasion(meta.occasion);
  setTitle(meta.title);
  const reload = () => (left() ? undefined : renderPerson(root, pctx));
  const stored = findLink(key);
  const justClaimed = sessionStorage.getItem('zw.justClaimed') === pctx.pid;
  const justRecovered = sessionStorage.getItem('zw.justRecovered') === pctx.pid;
  const justJoined = sessionStorage.getItem('zw.justJoined') === pctx.pid;
  sessionStorage.removeItem('zw.justClaimed');
  sessionStorage.removeItem('zw.justRecovered');
  sessionStorage.removeItem('zw.justJoined');

  // ---------- Zugang sichern
  const link = M.personLink(pctx);
  const paper = await paperCode(pctx.secret);
  if (left()) return;
  const code = stored?.recoveryCode;
  const confirmed = !!stored?.confirmed;
  const canAnswer = round.status === 'offen' && nowSec() < round.rsvpDeadline;
  const phase = personPhase({ round, me });
  const askFirst = !confirmed && phase === 'antwort' && canAnswer;
  const later = askFirst && accessLater.has(pctx.pid);
  const renew = (label, question, done) => actionButton(label, async () => {
    if (question && !confirm(question)) return;
    const c = await M.renewRecovery(pctx);
    updateLink(key, { recoveryCode: c });
    toast(done, 'ok');
    reload();
  });
  const saveAsImage = (cls) => actionButton(t('Als Bild speichern'), async () => {
    const blob = await recoveryPng({ title: meta.title, name, code, link: M.recoveryLink(code), paper });
    const r = await saveImage(blob, `zerowichtel-wiederherstellung-${round.id.slice(0, 6)}.png`);
    if (r !== 'aborted') toast(t('Bild erstellt. Bewahre es wie einen Schlüssel auf.'), 'ok');
  }, { cls });
  const printCode = () => h('button', { type: 'button', class: 'btn', on: { click: () => printRecovery({ title: meta.title, name, code, link: M.recoveryLink(code) }) } }, t('Ausdrucken'));
  const renewCode = () => renew(t('Neuen Code erzeugen'), t('Neuen Wiederherstellungscode erzeugen? Der bisherige wird ungültig.'), t('Neuer Code erzeugt.'));
  const noCode = () => h('div', null,
    h('p', null, t('Auf diesem Gerät ist kein Wiederherstellungscode gespeichert.')),
    renew(t('Code erzeugen'), null, t('Code erzeugt. Ein evtl. früherer Code ist jetzt ungültig.')));
  const codeHints = () => [
    h('p', { class: 'hint' }, h('strong', null, t('Nur für den Notfall:')), ' ', t('Wer den Code einlöst, bekommt einen neuen Zugang – auf allen bisherigen Geräten ist die Runde dann abgemeldet. Für ein zweites Gerät nimm „Auf weiterem Gerät öffnen“.')),
    h('p', { class: 'hint' }, t('Achtung: Fotos werden oft automatisch in eine Cloud synchronisiert (iCloud, Google Fotos). Wer Zugriff darauf hat, kann deine Runde öffnen – im Zweifel ausdrucken.')),
  ];
  const linkPart = () => [
    h('p', null, t('Dein persönlicher Link öffnet diese Runde. Schick ihn dir selbst (z. B. Signal-Notizen) oder speichere ihn im Passwortmanager. Er enthält deinen Schlüssel – bitte niemandem weitergeben.')),
    shareBar({ title: t('Mein Wichtel-Link'), text: t('Mein ZeroWichtel-Link für „{title}“ – nicht weitergeben:\n{link}', { title: meta.title, link }), subject: `ZeroWichtel: ${meta.title}` }),
    round.emailEnabled && me.hasEmail
      ? h('p', null, actionButton(t('An meine hinterlegte E-Mail-Adresse schicken'), async () => {
        await M.mailOwnLink(pctx);
        toast(t('Link verschickt.'), 'ok');
      }, { cls: 'btn btn-small' }))
      : null,
    secondDevice(link),
  ];
  // Gerade angenommen: Das Papier der Einladung bekommt sein Muster (2.17)
  // (nicht bei Teams: Die bekommen nach der Auslosung ein gemeinsames)
  const fresh = (justClaimed || justJoined) && round.mode === 'wichteln' && round.status === 'offen' && !data.teams;
  let accessSection;
  if (confirmed) {
    accessSection = h('details', { class: 'card card-quiet' }, h('summary', null, t('Mein Zugang und Wiederherstellung')),
      linkPart(),
      h('h3', null, t('Wiederherstellungscode')),
      code
        ? h('div', { class: 'recovery' },
          h('div', null,
            codeView(code),
            h('p', { class: 'hint' }, t('Falls der Link verloren geht, stellst du damit deinen Zugang wieder her. Ausdrucken oder als Bild speichern – das Bild lässt sich später auf der Startseite unter „Zugang wiederherstellen“ wieder hochladen.')),
            codeHints(),
            h('div', { class: 'share-bar' }, printCode(), saveAsImage('btn'), renewCode())),
          qrSvg(M.recoveryLink(code), { size: 132, label: t('QR-Code zur Wiederherstellung') }))
        : noCode());
  } else {
    // Ein Weg vorn, alle anderen eine Ebene tiefer (2.16)
    accessSection = card(t('Zugang sichern'),
      h('p', null, t('Hier gibt es kein Konto und kein „Passwort vergessen“. Speichere deinen Zugang deshalb einmal als Bild – damit kommst du wieder in die Runde, falls dein Link verloren geht.')),
      code
        ? h('div', { class: 'access-main' }, codeView(code), saveAsImage(later ? 'btn' : 'btn btn-primary'))
        : noCode(),
      h('details', { class: 'inline-details access-more' },
        h('summary', null, t('Andere Wege und Hinweise')),
        code
          ? [codeHints(), qrSvg(M.recoveryLink(code), { size: 132, label: t('QR-Code zur Wiederherstellung') }), h('div', { class: 'share-bar' }, printCode(), renewCode())]
          : null,
        h('h3', null, t('Persönlicher Link')),
        linkPart()),
      h('div', { class: 'access-done' },
        h('button', {
          type: 'button',
          class: 'btn btn-done',
          on: { click: () => { updateLink(key, { confirmed: true }); reload(); } },
        }, t('Erledigt, mein Zugang ist gesichert')),
        askFirst && !later
          ? h('button', { type: 'button', class: 'btn btn-ghost', on: { click: () => { accessLater.add(pctx.pid); reload(); } } }, t('Später – erst zusagen'))
          : null));
    accessSection.classList.add('card-attention');
    if (!fresh) accessSection.prepend(paperStrip(paper));
  }

  // ---------- Umfrage
  const rsvpCard = card(t('Bist du dabei?'),
    h('div', { class: 'rsvp' },
      actionButton(t('Ich bin dabei'), async () => { await M.setRsvp(pctx, 'dabei'); answered = { pid: pctx.pid, text: t('Schön, dass du dabei bist!') }; reload(); },
        { cls: ['btn', 'btn-large', me.rsvp === 'dabei' ? 'btn-primary is-selected' : ''].join(' ') }),
      actionButton(t('Diesmal raus'), async () => { await M.setRsvp(pctx, 'raus'); answered = { pid: pctx.pid, text: t('Alles klar – vielleicht beim nächsten Mal.') }; reload(); },
        { cls: ['btn', 'btn-large', me.rsvp === 'raus' ? 'btn-primary is-selected' : ''].join(' ') }),
    ),
    h('p', { class: 'hint' },
      me.rsvp === 'offen' ? t('Du hast noch nicht geantwortet.') : me.rsvp === 'dabei' ? t('Deine Antwort: dabei.') : t('Deine Antwort: raus.'),
      ' ',
      canAnswer ? t('Änderbar bis zur Antwortfrist ({rel}).', { rel: relative(round.rsvpDeadline) }) : t('Die Antwortfrist ist abgelaufen.')),
    h('p', { class: 'stats' }, chip(t('{n} von {total} dabei', { n: counts.dabei, total: counts.invited }), 'ok')),
  );
  if (!canAnswer) rsvpCard.querySelectorAll('.rsvp button').forEach((b) => { b.disabled = true; });

  const emailCard = round.emailEnabled && me.hasEmail
    ? (() => {
      const box = h('input', { type: 'checkbox', checked: me.notify });
      box.addEventListener('change', async () => {
        try {
          await M.setNotify(pctx, box.checked);
          toast(box.checked ? t('Erinnerungen eingeschaltet.') : t('Keine E-Mails mehr – außer solchen, die du selbst anforderst.'), 'ok', box);
        } catch (e) {
          box.checked = !box.checked;
          toast(e.message, 'error', box);
        }
      });
      return h('details', { class: 'card card-quiet' }, h('summary', null, t('E-Mail')),
        h('div', { class: 'email-box' },
          h('p', { class: 'hint' }, t('Für dich ist eine E-Mail-Adresse hinterlegt. Erinnerungen enthalten nie Namen, Wünsche oder Links.')),
          h('label', { class: 'check' }, box, ' ', t('Erinnerungen per E-Mail erhalten')),
          actionButton(t('Meine Adresse löschen'), async () => {
            if (!confirm(t('E-Mail-Adresse endgültig löschen? Du bekommst dann keine Erinnerungen mehr.'))) return;
            await M.deleteOwnEmail(pctx);
            toast(t('Adresse gelöscht.'), 'ok');
            reload();
          }, { cls: 'btn btn-small btn-ghost btn-danger' })));
    })()
    : null;

  const removeBtn = h('button', {
    type: 'button',
    class: 'btn btn-ghost btn-small',
    on: {
      click: () => {
        if (!confirm(t('Link von diesem Gerät entfernen? Die Teilnahme bleibt bestehen. Zurück kommst du nur mit deinem gesicherten Link oder dem Wiederherstellungscode.'))) return;
        removeLink(key);
        forgetAnonQuestions(round.id);
        location.hash = '';
      },
    },
  }, t('Von diesem Gerät entfernen'));

  // Eigener Haken „Geschenk erledigt“: Wichteln nach der Ziehung (wer zugelost ist), Schrottwichteln bei Zusage
  const giftable = nowSec() < round.eventDate && me.rsvp === 'dabei'
    && (round.mode === 'wichteln' ? round.status === 'gezogen' && !!me.assignmentCt : true);
  const giftBox = giftable ? (() => {
    const box = h('input', { type: 'checkbox', checked: data.giftDone });
    box.addEventListener('change', async () => {
      box.disabled = true;
      try {
        await M.setGiftDone(pctx, box.checked);
        toast(box.checked ? t('Abgehakt. Schön, dass du schon so weit bist!') : t('Haken entfernt.'), 'ok', box);
        reload();
      } catch (e) {
        box.checked = !box.checked;
        box.disabled = false;
        toast(e.message, 'error', box);
      }
    });
    return h('label', { class: 'check gift-check' }, box, h('span', null,
      round.mode === 'wichteln' ? t('Mein Geschenk ist besorgt und verpackt') : t('Mein Geschenk ist gefunden und verpackt'),
      h('small', { class: 'hint' }, t('Nur für dich sichtbar – zum Abhaken, wenn alles erledigt ist.'))));
  })() : null;

  const drawPart = await personDrawSection({ pctx, data, reload, giftBox, paper });
  if (left()) return;
  const { cards, post, facts } = drawPart;
  // Offene Fragen in der Wichtelpost (2.14): der nächste Schritt, mit Sprung zum Antwortfeld
  const question = post?.open ? h('span', null,
    data.teams
      ? tn(post.open, 'Euer Wichtel-Team hat euch eine Frage gestellt.', 'Euer Wichtel-Team hat euch {n} Fragen gestellt.')
      : tn(post.open, 'Dein Wichtel hat dir eine Frage gestellt.', 'Dein Wichtel hat dir {n} Fragen gestellt.'),
    ' ',
    h('button', { type: 'button', class: 'btn btn-small btn-primary', on: { click: () => {
      const ta = document.querySelector('.card-post .msg-input-r');
      ta?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      ta?.focus({ preventScroll: true });
    } } }, t('Jetzt antworten'))) : null;
  const announce = personAnnounceCard({ pctx, list: data.announcements,
    todos: openTodos({ round, me, confirmed, teams: data.teams, myTeam: data.myTeam, giftDone: data.giftDone, postOpen: post?.open ?? 0 }) });
  // ---------- Abschnitte und ihre Reihenfolge
  const wrapped = !!facts.wrapped;
  const now = nowSec();
  const wishOpen = now < round.wishDeadline && (data.teams ? round.status !== 'offen' && !facts.teamWish : !me.wishCt);
  const layout = personLayout({
    phase, confirmed, later, wrapped, postOpen: post?.open ?? 0, hasPost: !!facts.hasPost, needsWish: wishOpen,
    dice: round.mode === 'schrott' && me.rsvp !== 'raus' && calendarDaysUntil(round.eventDate) <= 0,
  });
  const inTop = (key) => layout.top.includes(key);
  const greeting = meta.greeting ? md(meta.greeting) : null;
  const sections = {
    greeting: greeting && inTop('greeting') ? card(null, greeting) : null,
    zugang: accessSection,
    zusage: round.status === 'offen' ? rsvpCard : null,
    team: cards.team ?? null,
    wuensche: cards.wishes ?? null,
    wichtel: cards.giving ?? null,
    post: cards.post ?? null,
    fragen: personQuestionsCard({ pctx, round }),
    album: personAlbumCard({ pctx, data, name }),
    mixtape: mixtapeCard({ pctx, data, name, reload }),
    schrott: round.mode === 'schrott' && me.rsvp !== 'raus' ? schrottCard({ meta, round, packages: counts.dabei, storageKey: round.id }) : null,
    details: card(t('Details zur Runde'),
      greeting && !inTop('greeting') ? greeting : null,
      factList(round, meta),
      me.rsvp !== 'raus' ? calendarButton({ round, meta, role: 'person', url: M.jumpLink(pctx.pid) }) : null),
    email: emailCard,
  };
  const FOLD_TITLES = { zusage: me.rsvp === 'offen' ? null : me.rsvp === 'dabei' ? t('Deine Antwort: dabei') : t('Deine Antwort: raus') };
  const top = layout.top.map((key) => navTarget(sections[key], NAV_KEYS[key]));
  const more = layout.more.map((key) => navTarget(fold(sections[key], key, { title: FOLD_TITLES[key] ?? null }), NAV_KEYS[key])).filter(Boolean);
  const answer = answered?.pid === pctx.pid ? answered.text : null;
  answered = null;
  if (me.rsvp !== 'offen') accessLater.delete(pctx.pid);
  const welcome = justClaimed ? t('Einladung angenommen.') : justJoined ? t('Du bist eingetragen und dabei.') : null;
  const step = nowStep({ round, me, confirmed, later, wrapped, budget: meta.budget, teams: data.teams, myTeam: data.myTeam, giftDone: data.giftDone });
  const showSteps = phase !== 'raus' && phase !== 'zuschauen';

  mount(root, page(
    roundHeader(round, meta),
    h('p', { class: 'lead' }, t('Hallo {name}!', { name })),
    me.rsvp !== 'raus' ? countdownLine(round) : null,
    justRecovered ? notice(t('Zugang wiederhergestellt. Dein Wiederherstellungscode bleibt gültig; dein bisheriger persönlicher Link und andere Geräte sind abgemeldet. Für weitere Geräte nimm „Auf weiterem Gerät öffnen“.'), 'ok') : null,
    announce.el ? navTarget(announce.el, 'nachricht') : null,
    step ? navTarget(nowCard(wrapped ? step : question ?? step, answer ?? welcome, cards.giving ? null : giftBox), 'start') : null,
    fresh
      ? h('div', { class: 'paper-intro' }, parcel(paper, name),
        h('p', null, h('strong', null, t('Das ist dein Geschenkpapier.')), ' ', t('Es ist aus deinem Schlüssel gemacht und gehört nur dir.')))
      : null,
    top,
    showSteps
      ? navTarget(card(t('Dein Weg'),
        personTimeline({ round, me, teams: data.teams, myTeam: data.myTeam, giftDone: data.giftDone, facts }),
        (round.questions?.mode ?? 0) > 0 ? h('p', { class: 'help-row' }, helpButton()) : null), 'weg')
      : null,
    more.length ? h('h2', { class: 'group-title' }, t('Mehr zu dieser Runde')) : null,
    more,
    donationCard(card, { inRound: true }),
    h('p', { class: 'center' }, removeBtn),
  ));
  if (fresh) printPaper(root.querySelector('.paper-intro'));
  if (answer) {
    // Wurde inzwischen ausgelost, steht oben das Päckchen und es gibt keine Karte „Was jetzt?“
    const c = root.querySelector('.card-now');
    c?.setAttribute('tabindex', '-1');
    c?.focus({ preventScroll: true });
    c?.scrollIntoView?.({ block: 'start' });
    say(answer);
  }
  sectionNav(root);
  announce.apply();
  post?.apply();
  // Zugang inzwischen ungültig (z. B. auf einem anderen Gerät wiederhergestellt) oder neu ausgelost: neu laden –
  // die Seite erklärt dann, was los ist, statt beim nächsten Klick nur „Nicht gefunden“ zu melden (2.13.2)
  setStaleLinkHandler(reload);
}
