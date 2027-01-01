// Verwaltung (2.16): Was ist erledigt, was kommt als Nächstes, in welcher Reihenfolge stehen die Karten? Die Karte
// „Nächster Schritt“ nennt genau einen Satz und eine Handlung; die ganze Checkliste liegt eingeklappt darunter.
import { h, add, openFold, toast } from '../lib/dom.js';
import { formatDate, nowSec } from '../lib/dates.js';
import { t, tn } from '../lib/i18n.js';
import { linkBase } from '../lib/api.js';
import { shareText } from '../lib/share.js';
import { timeline } from './common.js';

const minPeople = (round) => (round.mode === 'wichteln' ? 3 : 2);

/** Checkliste für die Organisator:in: was erledigt ist und was als Nächstes kommt. */
export function organizerChecklist({ round, participants, confirmed, selfDone, now = nowSec() }) {
  const open = round.status === 'offen';
  const wichteln = round.mode === 'wichteln';
  const total = participants.length;
  const claimed = participants.filter((p) => p.claimed).length;
  const unanswered = participants.filter((p) => p.rsvp === 'offen').length;
  const min = minPeople(round);
  const items = [
    ['sichern', t('Admin-Link sichern'), confirmed],
    ['selbst', t('Dich selbst eintragen, falls du mitwichtelst'), selfDone || !open],
    ['personen', tn(min, 'Mindestens {n} Person eintragen', 'Mindestens {n} Personen eintragen'), total >= min || !open],
    ['einladen', t('Alle einladen: Link teilen, Karte drucken oder Gruppenlink'), (total > 0 && claimed === total) || !open],
    ['zusagen', t('Zusagen abwarten (Antwortfrist {date})', { date: formatDate(round.rsvpDeadline) }), (total > 0 && unanswered === 0) || now >= round.rsvpDeadline || !open],
  ];
  if (wichteln) {
    const drawn = participants.filter((p) => p.inDraw);
    items.push(['auslosen', t('Auslosen'), !open]);
    items.push(['nachsehen', t('Alle haben nachgesehen, wen sie beschenken'), !open && drawn.length > 0 && drawn.every((p) => p.drawSeen)]);
    items.push(['tag', t('Bescherung am {date}', { date: formatDate(round.eventDate) }), now >= round.eventDate]);
  } else {
    items.push(['tag', t('Spieleabend am {date}', { date: formatDate(round.eventDate) }), now >= round.eventDate]);
  }
  return items.map(([id, text, done]) => ({ id, text, done: !!done }));
}

/**
 * Der eine nächste Schritt. Folgt der Checkliste, weicht aber ab, wo sie in die Irre führt: Nach der Antwortfrist hilft
 * kein Einladen mehr, und eine offene Rückfrage geht vor dem Warten auf andere.
 * item = Punkt der Checkliste, der dazu gehört (null = keiner).
 */
export function adminNextStep({ round, participants, confirmed, selfDone, questionsOpen = 0, joinOpen = false, now = nowSec() }) {
  const step = (id, item = id) => ({ id, item });
  if (!confirmed) return step('sichern');
  const open = round.status === 'offen';
  const wichteln = round.mode === 'wichteln';
  const min = minPeople(round);
  const late = now >= round.rsvpDeadline;
  const waiting = participants.filter((p) => !p.claimed);
  const coming = participants.filter((p) => p.claimed && p.rsvp === 'dabei');
  if (open && !late) {
    if (!selfDone && !participants.length) return step('selbst');
    if (participants.length < min) return step(joinOpen ? 'gruppenlink' : 'personen', 'personen');
    if (!selfDone && waiting.length) return step('selbst-annehmen', 'selbst');
  }
  if (questionsOpen > 0) return step('fragen', null);
  if (wichteln && now < (round.wishDeadline ?? 0) && participants.some((p) => p.unlockRequested)) return step('freigabe', null);
  if (open) {
    if (!late && waiting.length) return step('einladen');
    if (!late && participants.some((p) => p.rsvp === 'offen')) return step('zusagen');
    if (coming.length < min && now < round.eventDate) return step(late ? 'frist' : 'zuwenig', late ? 'zusagen' : 'personen');
    if (wichteln && coming.length >= min) return step('auslosen');
  } else if (now < round.eventDate && participants.some((p) => p.inDraw && !p.drawSeen)) {
    return step('nachsehen');
  }
  return step('ruhe', now < round.eventDate ? 'tag' : null);
}

/**
 * Reihenfolge der Karten. top steht offen da, tools liegt eingeklappt unter „Werkzeuge“.
 * Vor der Ziehung: wer dabei ist, dann auslosen. Danach: Stand der Ziehung, dann die Teilnehmenden.
 */
export function adminLayout({ mode, open, confirmed = true, teams = false, people = true, album = true }) {
  const wichteln = mode === 'wichteln';
  const top = ['jetzt', ...(!wichteln ? ['teilnehmende', 'schrott'] : open ? ['teilnehmende', 'ziehung'] : ['ziehung', 'teilnehmende'])];
  const tools = [
    open && 'gruppenlink',
    people && 'analle',
    'fragen',
    wichteln && open && 'teams',
    wichteln && open && !teams && 'analog',
    wichteln && open && !teams && 'regeln',
    album && 'album',
    'infos',
    'bearbeiten',
    confirmed && 'zugang',
    'loeschen',
  ].filter(Boolean);
  return { top, tools };
}

/** Zu einem Abschnitt springen, ihn aufklappen und das passende Bedienelement fokussieren. */
export function goTo(key, selector = null) {
  const section = document.querySelector(`main [data-nav="${key}"]`);
  if (!section) return;
  openFold(section);
  const el = (selector && section.querySelector(selector)) || section;
  if (el === section) el.setAttribute('tabindex', '-1');
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: el === section ? 'start' : 'center' });
  el.focus({ preventScroll: true });
}

/** Sammel-Erinnerung nach der Ziehung (auch in der Karte „Ausgelost“). */
export function seenReminder(title, team) {
  return team
    ? t('Bei „{title}“ wurde ausgelost! Auf eurer ZeroWichtel-Seite seht ihr, welches Team ihr beschenkt, und schreibt euren Team-Wunschzettel. Zu finden unter {base} → „Meine Runden“.', { title, base: linkBase() })
    : t('Bei „{title}“ wurde ausgelost! Wer seine ZeroWichtel-Seite noch nicht geöffnet hat: bitte einmal öffnen – erst dann sieht euer Wichtel eure Wunschliste. Auf dem Gerät mit der angenommenen Einladung findet ihr die Runde unter {base} → „Meine Runden“.', { title, base: linkBase() });
}

const rsvpReminder = (round, title) => t('Bei „{title}“ fehlen noch Antworten. Bitte öffnet einmal eure ZeroWichtel-Seite und sagt zu oder ab, spätestens bis {date}. Auf dem Gerät mit der angenommenen Einladung findet ihr die Runde unter {base} → „Meine Runden“.', { title, date: formatDate(round.rsvpDeadline), base: linkBase() });

const names = (list) => (list.length <= 3 ? list.map((p) => p.name).join(', ') : tn(list.length, '{n} Person', '{n} Personen'));

/** Satz und Handlung zu einem Schritt. */
function stepContent(step, { round, meta, participants, questionsOpen, team, ownInvites, notPlaying }) {
  const jump = (label, key, selector) => h('button', { type: 'button', class: 'btn btn-primary', on: { click: () => goTo(key, selector) } }, label);
  const share = (label, text) => h('button', { type: 'button', class: 'btn btn-primary', on: { click: (ev) => shareText(t('Erinnerung'), text, ev.currentTarget) } }, label);
  const coming = participants.filter((p) => p.claimed && p.rsvp === 'dabei').length;
  // Antwort „nein“ auf die Frage, kein zweiter Weg zum selben Ziel – darum leise
  const no = () => h('button', { type: 'button', class: 'btn btn-ghost', on: { click: notPlaying } }, t('Ich wichtle nicht selbst mit'));
  switch (step.id) {
    case 'selbst':
      return [t('Wichtelst du selbst mit? Dann trag dich als Erstes selbst ein. Der Admin-Link allein macht dich nicht zur Teilnehmer:in.'),
        jump(t('Mich eintragen'), 'teilnehmende', '.add-person input'), no()];
    case 'selbst-annehmen': {
      const sel = h('select', { 'aria-label': t('Wer bist du?') }, h('option', { value: '' }, t('Wer bist du?')),
        ownInvites.map((p) => h('option', { value: p.href }, p.name)));
      return [t('Wichtelst du selbst mit? Dann nimm deine eigene Einladung auf diesem Gerät an.'),
        h('div', { class: 'inline-form now-self' }, sel,
          h('button', {
            type: 'button',
            class: 'btn btn-primary',
            on: {
              click: (ev) => {
                if (!sel.value) return toast(t('Bitte wähle deinen Namen.'), 'error', ev.currentTarget);
                location.hash = sel.value;
              },
            },
          }, t('Einladung öffnen'))),
        no()];
    }
    case 'personen':
      return [t('Trag ein, wer mitmacht. Es braucht mindestens {n} Personen.', { n: minPeople(round) }), jump(t('Person eintragen'), 'teilnehmende', '.add-person input')];
    case 'gruppenlink':
      return [t('Teile den Gruppenlink. Es braucht mindestens {n} Personen.', { n: minPeople(round) }), jump(t('Zum Gruppenlink'), 'gruppenlink', '.share-bar .btn')];
    case 'einladen': {
      const list = participants.filter((p) => !p.claimed);
      return [tn(list.length, '{n} Einladung ist noch offen. Schick der Person ihren eigenen Link.', '{n} Einladungen sind noch offen. Schick jeder Person ihren eigenen Link.'),
        jump(t('Zur ersten offenen Einladung'), 'teilnehmende', '[data-invite]')];
    }
    case 'zusagen': {
      const list = participants.filter((p) => p.rsvp === 'offen');
      return [t('Noch ohne Antwort: {names}. Zeit ist bis {date}.', { names: names(list), date: formatDate(round.rsvpDeadline) }), share(t('Erinnerung teilen'), rsvpReminder(round, meta.title))];
    }
    case 'zuwenig':
      return [t('Alle haben geantwortet, aber es gibt erst {n} von mindestens {min} nötigen Zusagen.', { n: coming, min: minPeople(round) }), jump(t('Weitere Person eintragen'), 'teilnehmende', '.add-person input')];
    case 'frist':
      return [t('Die Antwortfrist ist vorbei, aber es gibt erst {n} von mindestens {min} nötigen Zusagen. Verlängere die Frist, dann können weitere zusagen.', { n: coming, min: minPeople(round) }), jump(t('Frist verlängern'), 'bearbeiten', 'input[type="date"]')];
    case 'auslosen':
      return [tn(coming, '{n} Person ist dabei. Du kannst jetzt auslosen.', '{n} Personen sind dabei. Du kannst jetzt auslosen.'), jump(t('Zum Auslosen'), 'ziehung', '[data-draw]')];
    case 'fragen':
      return [tn(questionsOpen, '{n} Rückfrage wartet auf deine Antwort.', '{n} Rückfragen warten auf deine Antwort.'), jump(t('Zu den Rückfragen'), 'fragen', '.q-open textarea')];
    case 'freigabe': {
      const list = participants.filter((p) => p.unlockRequested);
      return [tn(list.length, '{names} möchte die festgelegten Wünsche noch einmal ändern.', '{names} möchten die festgelegten Wünsche noch einmal ändern.', { names: names(list) }), jump(t('Zur Freigabe'), 'teilnehmende', '[data-unfreeze] button')];
    }
    case 'nachsehen': {
      const list = participants.filter((p) => p.inDraw && !p.drawSeen);
      return [tn(list.length, '{names} hat noch nicht nachgesehen, wer zu beschenken ist.', '{names} haben noch nicht nachgesehen, wer zu beschenken ist.', { names: names(list) }), share(t('Erinnerung teilen'), seenReminder(meta.title, team))];
    }
    default: {
      const date = formatDate(round.eventDate);
      if (nowSec() >= round.eventDate) return [t('Alles erledigt. Die Runde wird spätestens am {date} gelöscht.', { date: formatDate(round.deleteAfter) })];
      return [round.mode === 'wichteln' ? t('Gerade ist nichts zu tun. Die Bescherung ist am {date}.', { date }) : t('Gerade ist nichts zu tun. Der Spieleabend ist am {date}.', { date })];
    }
  }
}

/** Karte ganz oben. saveBox = Inhalt für „Admin-Link sichern“ (der Schritt ist dann die Karte selbst). */
export function nextStepCard({ items, step, saveBox, ...data }) {
  const done = items.filter((i) => i.done).length;
  const el = h('section', { class: ['card', 'card-now', 'admin-now'], dataset: { step: step.id } },
    h('p', { class: 'now-count' }, t('{done} von {total} erledigt', { done, total: items.length })));
  if (step.id === 'sichern') {
    add(el, h('h2', null, t('Zuerst: Admin-Link sichern')), saveBox);
  } else {
    const [line, ...actions] = stepContent(step, data);
    add(el, h('h2', null, step.id === 'ruhe' ? t('Alles im Lot') : t('Nächster Schritt')), h('p', { class: 'now-line' }, line),
      actions.length ? h('div', { class: 'form-actions now-actions' }, actions) : null);
  }
  add(el, h('details', { class: 'all-steps' },
    h('summary', null, t('Alle Schritte')),
    timeline(data.round),
    h('ol', { class: 'checklist' }, items.map((it, i) => {
      const next = it.id === step.item;
      return h('li', { class: [it.done && 'check-done', next && 'check-next'] },
        h('span', { class: 'check-mark', 'aria-hidden': 'true' }, it.done ? '✓' : String(i + 1)),
        h('span', { class: 'check-text' }, it.text,
          it.done ? h('span', { class: 'visually-hidden' }, ` – ${t('erledigt')}`) : null,
          next ? h('span', { class: 'check-next-label' }, t('Als Nächstes')) : null));
    }))));
  return el;
}
