// ZeroWichtel – Admin-Bereich: Organisator-Codes verwalten.
// Erreichbar unter #backend/<geheimer Pfad>. Eingerichtet wird nur per Konsole (zw admin setup).
// Das Sitzungs-Token lebt ausschließlich in dieser Modul-Variable – kein Cookie, kein Storage.

import { h, add, field, toast, errorBox, actionButton, clear } from '../lib/dom.js';
import { api, ApiError, linkBase } from '../lib/api.js';
import { formatDate } from '../lib/dates.js';
import { shareBar } from '../lib/share.js';
import { cleanUrl } from '../lib/cleanurl.js';
import { IDEAS } from '../lib/ideas.js';
import { page, card, chip, mount, setTitle, loading, notice, codeView, qrSvg } from './common.js';

let session = null; // { auth, slug, expiresAt }
let expiryTimer = null;

const STATUS_CHIP = { aktiv: ['aktiv', 'ok'], aufgebraucht: ['aufgebraucht', 'muted'], abgelaufen: ['abgelaufen', 'warn'] };

function base(slug) {
  return `/admin/${slug}`;
}

function clock(ts) {
  return new Date(ts * 1000).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function dateTime(ts) {
  return new Date(ts * 1000).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function endSession(root, slug, message) {
  session = null;
  clearTimeout(expiryTimer);
  renderLogin(root, slug, message);
}

async function call(root, method, path, body) {
  try {
    return await api(method, base(session.slug) + path, { body, auth: session.auth });
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 404)) {
      endSession(root, session?.slug, e.status === 401 ? 'Sitzung abgelaufen. Bitte neu anmelden.' : 'Der Admin-Bereich ist nicht mehr erreichbar.');
      throw new Error('Abgemeldet.');
    }
    throw e;
  }
}

export async function renderBackend(root, slug) {
  setTitle('Admin');
  if (!/^[a-z2-7]{26}$/.test(slug || '')) {
    mount(root, page(card('Admin-Bereich', notice('Diese Adresse ist unvollständig.', 'error'))));
    return;
  }
  if (session?.slug === slug && session.expiresAt * 1000 > Date.now()) {
    return renderPanel(root);
  }
  renderLogin(root, slug);
}

function renderLogin(root, slug, message) {
  const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const code = h('input', {
    type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', required: true,
    autocapitalize: 'characters', spellcheck: 'false', maxlength: 20, placeholder: '123456', class: 'mono',
  });
  const err = h('div');
  const submit = h('button', { type: 'submit', class: 'btn btn-primary btn-large' }, 'Anmelden');
  const form = h('form', { class: 'form' },
    card(null,
      message ? notice(message, 'warn') : null,
      field('Masterpasswort', pw),
      field('Code aus der Authenticator-App', code, 'Ohne Handy: einen der Notfallcodes eingeben (XXXX-XXXX-XXXX). Jeder gilt nur einmal.'),
      err,
      submit,
    ),
  );
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    err.replaceChildren();
    submit.disabled = true;
    try {
      const res = await api('POST', base(slug) + '/login', { body: { password: pw.value, code: code.value.trim() } });
      pw.value = '';
      session = { auth: res.session, slug, expiresAt: res.expiresAt };
      clearTimeout(expiryTimer);
      expiryTimer = setTimeout(() => endSession(root, slug, 'Sitzung abgelaufen. Bitte neu anmelden.'), Math.max(0, res.expiresAt * 1000 - Date.now()));
      await renderPanel(root);
    } catch (e) {
      code.value = '';
      err.appendChild(e instanceof ApiError && e.status === 404
        ? errorBox(new Error('Der Admin-Bereich ist unter dieser Adresse nicht verfügbar.'))
        : errorBox(e));
      submit.disabled = false;
      code.focus();
    }
  });
  mount(root, page(
    h('header', { class: 'round-head' },
      h('div', { class: 'round-kicker' }, chip('Admin', 'admin')),
      h('h1', null, 'Organisator-Codes')),
    form,
    h('p', { class: 'hint' }, 'Nach fünf Fehlversuchen ist die Anmeldung 15 Minuten gesperrt. Die Sitzung endet automatisch; es werden keine Cookies gesetzt.'),
  ));
  pw.focus();
}

async function renderPanel(root) {
  mount(root, loading());
  let data;
  try {
    data = await call(root, 'GET', '/overview');
  } catch (e) {
    if (session) mount(root, page(errorBox(e)));
    return;
  }
  session.expiresAt = data.expiresAt;
  const slug = session.slug;
  const reload = () => renderPanel(root);

  // ---------- Neuer Code
  const label = h('input', { type: 'text', maxlength: 60, placeholder: 'z. B. Familie M. oder Verein' });
  const rounds = h('input', { type: 'number', min: 1, max: 20, step: 1, inputmode: 'numeric', value: '3' });
  const days = h('input', { type: 'number', min: 1, max: 365, step: 1, inputmode: 'numeric', value: '60' });
  const result = h('div');
  const createForm = h('form', { class: 'form' },
    field('Für wen?', label, 'Nur für deine Übersicht. Wird nicht an die Person weitergegeben.'),
    h('div', { class: 'grid-2' },
      field('Runden', rounds),
      field('Gültig (Tage)', days)),
    h('div', { class: 'form-actions' }, h('button', { type: 'submit', class: 'btn btn-primary' }, 'Code erzeugen')),
    result,
  );
  createForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = createForm.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const res = await call(root, 'POST', '/codes', { label: label.value.trim(), rounds: Number(rounds.value), days: Number(days.value) });
      const link = `${linkBase()}/#neu/${res.code}`;
      const text = `Hier ist dein Organisator-Code für ZeroWichtel: ${res.code}\n`
        + `Damit kannst du ${res.rounds === 1 ? 'eine Wichtelrunde' : `bis zu ${res.rounds} Wichtelrunden`} anlegen (gültig bis ${formatDate(res.expiresAt)}).\n`
        + `Direkt loslegen: ${link}`;
      clear(result).appendChild(h('div', { class: 'card card-reveal new-code' },
        h('p', null, h('strong', null, 'Neuer Code – wird nur jetzt angezeigt.')),
        codeView(res.code),
        qrSvg(link, { size: 148, label: 'QR-Code: Runde mit diesem Code anlegen' }),
        shareBar({ title: 'ZeroWichtel-Organisator-Code', text, subject: 'Dein Organisator-Code für ZeroWichtel' }),
        h('p', { class: 'hint' }, 'Der Code steht im Text und im Link. Wer ihn hat, kann Runden anlegen – also wie ein Passwort weitergeben.'),
      ));
      label.value = '';
      toast('Code erzeugt.', 'ok', btn);
      refreshList();
    } catch (e) {
      toast(e?.message || String(e), 'error', btn);
    } finally {
      btn.disabled = false;
    }
  });

  // ---------- Liste
  const listCard = card('Codes');
  function renderList(codes) {
    const list = h('ul', { class: 'people' });
    if (!codes.length) list.appendChild(h('li', null, h('span', { class: 'empty' }, 'Noch keine Codes.')));
    for (const c of codes) {
      const [txt, kind] = STATUS_CHIP[c.status] || [c.status, ''];
      add(list, h('li', { class: 'person' },
        h('div', { class: 'person-main' },
          h('span', { class: 'person-name' }, c.label || '–'),
          h('div', { class: 'person-chips' },
            chip(txt, kind),
            chip(`${c.usedRounds}/${c.maxRounds} Runden`, 'muted'),
            chip(c.status === 'abgelaufen' ? `seit ${formatDate(c.expiresAt)}` : `bis ${formatDate(c.expiresAt)}`, 'muted'))),
        c.status === 'aktiv'
          ? h('div', { class: 'person-actions' }, actionButton('Widerrufen', async () => {
            if (!confirm(`Code „${c.label || '–'}“ widerrufen? Bereits angelegte Runden bleiben bestehen.`)) return;
            await call(root, 'DELETE', `/codes/${c.ref}`);
            toast('Code widerrufen.', 'ok');
            reload();
          }, { cls: 'btn btn-small btn-danger' }))
          : null,
      ));
    }
    listCard.replaceChildren(h('h2', null, 'Codes'), list,
      h('p', { class: 'hint' }, 'Abgelaufene Codes verschwinden 90 Tage nach Ablauf automatisch.'));
  }
  async function refreshList() {
    try {
      const d = await call(root, 'GET', '/overview');
      renderList(d.codes);
      renderOverview(d.stats);
    } catch { /* Meldung kam bereits */ }
  }
  renderList(data.codes);

  // ---------- Überblick
  const overview = card('Überblick');
  function renderOverview(st) {
    const facts = [
      ['Runden', `${st.rounds} (offen ${st.roundsOpen}, ausgelost ${st.roundsDrawn})`],
      ['Personen', `${st.participants} eingeladen, ${st.claimed} angenommen`],
      ['E-Mail-Modus', `${st.emailRounds} Runde(n)`],
      ['Nächste Löschung', st.nextDeletion ? formatDate(st.nextDeletion) : '–'],
      ['Aktive Codes', String(st.activeCodes)],
      ['Runden ohne Code', String(st.roundsWithoutCode ?? 0)],
      ['Analoge Runden vorbereitet', st.analog ? `${st.analog.total} insgesamt, ${st.analog.years?.[new Date().getFullYear()] ?? 0} in diesem Jahr` : '–'],
      ['Notfallcodes übrig', `${st.recoveryLeft} von 10`],
    ];
    overview.replaceChildren(...[h('h2', null, 'Überblick'),
      h('dl', { class: 'facts' }, facts.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
      st.recoveryLeft <= 3 ? notice('Nur noch wenige Notfallcodes. Neue erzeugen: zw admin recovery', 'warn') : null,
      h('p', { class: 'hint' }, 'Nur Zähler. Namen, Wünsche und Zuordnungen sind verschlüsselt und auch hier nicht einsehbar.'),
    ].filter(Boolean));
  }
  renderOverview(data.stats);

  // ---------- Anlegen ohne Code
  const openCard = card('Anlegen ohne Code');
  function renderOpen(o) {
    const on = h('input', { type: 'checkbox', checked: o.enabled });
    const max = h('input', { type: 'number', min: 1, max: 500, step: 1, inputmode: 'numeric', value: String(o.maxRounds) });
    const mail = h('input', { type: 'checkbox', checked: o.email });
    const save = actionButton('Speichern', async () => {
      const res = await call(root, 'PUT', '/open', { enabled: on.checked, maxRounds: Number(max.value), email: mail.checked });
      toast(res.openCreation.enabled ? 'Anlegen ohne Code eingeschaltet.' : 'Anlegen ohne Code ausgeschaltet.', 'ok');
      renderOpen(res.openCreation);
    }, { cls: 'btn btn-primary' });
    openCard.replaceChildren(...[h('h2', null, 'Anlegen ohne Code'),
      o.codeRequiredByConfig
        ? null
        : notice('In config.json steht "require_organizer_code": false – dann kann ohnehin jede:r ohne Code und ohne Obergrenze Runden anlegen. Diese Einstellung greift erst, wenn dort wieder true steht.', 'warn'),
      h('p', null, 'Mit Organisator-Code geht das Anlegen immer (bis zum Kontingent des Codes). Ohne Code nur, solange weniger Runden ohne Code bestehen als hier erlaubt. Eine Runde belegt ihren Platz, bis sie gelöscht ist – sofort durch die Organisator:in oder spätestens 14 Tage nach dem Wichteldatum.'),
      h('label', { class: 'check' }, on, ' Anlegen ohne Code erlauben'),
      field('Höchstens gleichzeitig bestehende Runden ohne Code', max),
      h('label', { class: 'check' }, mail, ' E-Mail-Versand auch für Runden ohne Code'),
      h('p', { class: 'hint' }, 'Empfehlung: E-Mail für Runden ohne Code aus lassen. Sonst kann jede:r ohne Code über deinen Mailversand Nachrichten an fremde Adressen auslösen (begrenzt, aber möglich). Einladen per Teilen-Menü geht immer.'),
      h('p', { class: 'stats' }, chip(`belegt: ${o.used} von ${o.maxRounds}`, o.enabled && o.free === 0 ? 'warn' : 'muted'), ' ', chip(o.enabled ? `frei: ${o.free}` : 'aus', o.enabled ? 'ok' : 'muted')),
      h('div', { class: 'form-actions' }, save)].filter(Boolean));
  }
  renderOpen(data.openCreation);

  // ---------- Unterstützungslink (2.12)
  const donateCard = card('Unterstützungslink');
  function renderDonation(d) {
    const on = h('input', { type: 'checkbox', checked: d.enabled });
    const rounds = h('input', { type: 'checkbox', checked: !!d.inRounds });
    const url = h('input', { type: 'url', maxlength: 500, inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://…' });
    const label = h('input', { type: 'text', maxlength: 40, placeholder: 'Unterstützen' });
    const note = h('textarea', { rows: 2, maxlength: 200, placeholder: 'z. B. ZeroWichtel ist kostenlos. Statt eines Kaffees: teil eine Mahlzeit über ShareTheMeal.' });
    url.value = d.url;
    label.value = d.label;
    note.value = d.note;
    const track = h('div');
    const checkTracking = () => {
      clear(track);
      const { url: cleaned, removed } = cleanUrl(url.value.trim());
      if (!removed) return;
      add(track, notice(`Die Adresse enthält ${removed === 1 ? 'eine Tracking-Angabe' : `${removed} Tracking-Angaben`} (z. B. Kampagnen- oder Klick-Kennungen). Darüber kann der Anbieter Klicks deinem Link zuordnen.`, 'warn'),
        h('p', null, h('button', { type: 'button', class: 'btn btn-small', on: { click: () => { url.value = cleaned; checkTracking(); } } }, 'Tracking-Angaben entfernen')),
        h('p', { class: 'hint' }, 'Danach den Link einmal selbst öffnen und prüfen, ob die Seite noch stimmt.'));
    };
    url.addEventListener('input', checkTracking);
    checkTracking();
    const save = actionButton('Speichern', async () => {
      const res = await call(root, 'PUT', '/donation', { enabled: on.checked, url: url.value.trim(), label: label.value.trim(), note: note.value.trim(), inRounds: rounds.checked });
      toast(res.donation.enabled ? 'Unterstützungslink eingeschaltet.' : 'Unterstützungslink ausgeschaltet.', 'ok');
      renderDonation(res.donation);
    }, { cls: 'btn btn-primary' });
    const test = d.enabled && d.url
      ? h('p', null, 'Gespeichert: ', h('a', { href: d.url, target: '_blank', rel: 'noopener noreferrer nofollow', referrerpolicy: 'no-referrer' }, d.label || 'Unterstützen'), ' ', chip(new URL(d.url).hostname, 'muted'), ' ', chip(d.inRounds ? 'auch in den Runden' : 'Fußzeile und Startseite', 'muted'))
      : null;
    donateCard.replaceChildren(...[h('h2', null, 'Unterstützungslink'),
      h('p', null, 'ZeroWichtel ist kostenlos. Hier kannst du einen Link hinterlegen, etwa zu „Buy me a coffee“ oder einer Spendenaktion. Er erscheint immer in der Fußzeile und als kleine Karte auf der Startseite.'),
      h('label', { class: 'check' }, on, ' Link anzeigen'),
      h('label', { class: 'check' }, rounds, ' Zusätzlich in den Runden zeigen'),
      h('p', { class: 'hint' }, 'Die meisten Teilnehmenden kommen über ihren Einladungslink direkt in die Runde und sehen die Startseite nie. Mit dieser Option steht die Karte auch auf der Teilnehmer- und der Verwaltungsseite – ganz unten, nach allem, was für die Runde wichtig ist.'),
      field('Adresse (nur https)', url),
      track,
      field('Linktext (optional)', label, 'Ohne Angabe: „Unterstützen“ (englisch „Support“).'),
      field('Kurzer Hinweis auf der Startseite (optional)', note, 'Höchstens 200 Zeichen. Ohne Angabe steht dort ein allgemeiner Satz.'),
      h('p', { class: 'hint' }, 'Der Link wird nur angezeigt, nichts wird eingebettet oder vorab geladen. Er öffnet sich in einem neuen Tab ohne Herkunftsangabe. Die Datenschutzerklärung nennt ihn automatisch. Führt der Link zu Zahlungen an dich selbst, prüf bitte, ob „privat und nicht-kommerziell“ im Impressum dann noch passt.'),
      test,
      h('div', { class: 'form-actions' }, save)].filter(Boolean));
  }
  renderDonation(data.donation ?? { enabled: false, url: '', label: '', note: '', inRounds: false });

  // ---------- Grenzen des Adventsalbums (2.13.1)
  const albumCard = card('Adventsalbum');
  function renderAlbum(a) {
    const photos = h('input', { type: 'number', id: 'album-limit-photos', min: 1, max: 50, step: 1, inputmode: 'numeric' });
    const mb = h('input', { type: 'number', id: 'album-limit-mb', min: 1, max: 500, step: 1, inputmode: 'numeric' });
    photos.value = String(a.personPhotos);
    mb.value = String(a.roundMb);
    const save = actionButton('Speichern', async () => {
      const res = await call(root, 'PUT', '/album', { personPhotos: Number(photos.value), roundMb: Number(mb.value) });
      toast(`Gespeichert: ${res.album.personPhotos} Fotos je Person, ${res.album.roundMb} MB je Runde.`, 'ok');
      renderAlbum(res.album);
    }, { cls: 'btn btn-primary' });
    const reset = a.source === 'admin' ? actionButton('Auf Werte aus config.json zurücksetzen', async () => {
      const res = await call(root, 'PUT', '/album', { reset: true });
      toast('Zurückgesetzt.', 'ok');
      renderAlbum(res.album);
    }, { cls: 'btn btn-ghost' }) : null;
    albumCard.replaceChildren(...[h('h2', null, 'Adventsalbum'),
      a.enabled ? null : notice('Das Adventsalbum ist in config.json serverweit abgeschaltet (album.enabled = false). Die Grenzen gelten, sobald es wieder an ist.', 'warn'),
      h('p', null, 'Grenzen für alle Runden. Sie gelten sofort; schon gespeicherte Fotos bleiben, auch wenn eine Runde danach darüber liegt – dann kommt nur nichts mehr dazu.'),
      h('div', { class: 'inline-fields' },
        h('div', { class: 'field' }, h('label', { for: 'album-limit-photos' }, 'Fotos je Person (1–50)'), photos),
        h('div', { class: 'field' }, h('label', { for: 'album-limit-mb' }, 'Speicher je Runde in MB (1–500)'), mb)),
      h('p', { class: 'hint' }, a.source === 'admin'
        ? `Eigene Einstellung. Ausgangswerte aus config.json: ${a.defaults.personPhotos} Fotos, ${a.defaults.roundMb} MB.`
        : 'Zurzeit gelten die Werte aus config.json.'),
      h('p', { class: 'hint' }, 'Ein Foto belegt meist 150–350 KB, höchstens 600 KB. Fotos liegen in der Datenbank und damit auch in jeder Sicherung – bei vielen Runden Speicherplatz im Blick behalten.'),
      h('div', { class: 'form-actions' }, save, reset)].filter(Boolean));
  }
  renderAlbum(data.album ?? { personPhotos: 20, roundMb: 60, source: 'config', enabled: true, defaults: { personPhotos: 20, roundMb: 60 } });

  // ---------- Geschenkvorschläge für den Ideen-Würfel (2.12)
  const ideasCard = h('details', { class: 'card ideas-admin', id: 'ideen' });
  const CLASS_LABEL = (max) => (max === null ? 'über 50 €' : `bis ${max} €`);
  const IDEA_CLASSES = [5, 10, 20, 30, 50, null];
  const MAX_ITEMS = 200;
  function renderIdeas(cfg, open = false) {
    let items = cfg.items.map((it) => ({ ...it }));
    const modes = [['builtin', 'Standardliste', `${IDEAS.flatMap(([, l]) => l).length} Vorschläge, die mit ZeroWichtel kommen`],
      ['extend', 'Standardliste plus eigene', 'Deine Vorschläge kommen dazu'],
      ['replace', 'Nur eigene', 'Die Standardliste wird nicht verwendet']];
    const radios = modes.map(([v, label, hint]) => h('label', { class: 'mode-option' },
      h('input', { type: 'radio', name: 'ideas-mode', value: v, checked: cfg.mode === v }),
      h('span', null, h('strong', null, label), h('span', { class: 'hint' }, hint))));
    const count = h('p', { class: 'hint', 'aria-live': 'polite' });
    const groups = h('div', { class: 'ideas-groups' });
    const draw = () => {
      clear(groups);
      for (const max of IDEA_CLASSES) {
        const rows = items.map((it, i) => [it, i]).filter(([it]) => it.max === max);
        const list = h('ul', { class: 'ideas-rows' }, rows.map(([it, i]) => {
          const de = h('input', { type: 'text', maxlength: 120, 'aria-label': `${CLASS_LABEL(max)}, Vorschlag ${rows.findIndex(([, j]) => j === i) + 1}, deutsch`, placeholder: 'Deutsch' });
          const en = h('input', { type: 'text', maxlength: 120, lang: 'en', 'aria-label': `${CLASS_LABEL(max)}, Vorschlag ${rows.findIndex(([, j]) => j === i) + 1}, englisch (optional)`, placeholder: 'English (optional)' });
          de.value = it.de;
          en.value = it.en;
          const n = rows.findIndex(([, j]) => j === i) + 1;
          const minA = h('input', { type: 'number', min: 0, max: 99, step: 1, inputmode: 'numeric', class: 'ideas-age', 'aria-label': `${CLASS_LABEL(max)}, Vorschlag ${n}, Mindestalter`, placeholder: 'ab' });
          const maxA = h('input', { type: 'number', min: 0, max: 99, step: 1, inputmode: 'numeric', class: 'ideas-age', 'aria-label': `${CLASS_LABEL(max)}, Vorschlag ${n}, Höchstalter (optional)`, placeholder: 'bis' });
          minA.value = it.minAge ? String(it.minAge) : '';
          maxA.value = it.maxAge !== null && it.maxAge !== undefined ? String(it.maxAge) : '';
          de.addEventListener('input', () => { it.de = de.value; });
          en.addEventListener('input', () => { it.en = en.value; });
          minA.addEventListener('input', () => { it.minAge = minA.value === '' ? 0 : Number(minA.value); });
          maxA.addEventListener('input', () => { it.maxAge = maxA.value === '' ? null : Number(maxA.value); });
          return h('li', { class: 'ideas-row' }, de, en, h('span', { class: 'ideas-ages' }, minA, '–', maxA),
            h('button', { type: 'button', class: 'btn btn-ghost btn-small', 'aria-label': `Vorschlag „${it.de || 'leer'}“ entfernen`, on: { click: () => { items.splice(i, 1); draw(); } } }, 'Entfernen'));
        }));
        add(groups, h('fieldset', { class: 'ideas-class' },
          h('legend', null, CLASS_LABEL(max), ' ', h('span', { class: 'muted' }, `(${rows.length})`)),
          rows.length ? list : h('p', { class: 'hint' }, 'Noch keine eigenen Vorschläge.'),
          h('button', { type: 'button', class: 'btn btn-small', disabled: items.length >= MAX_ITEMS, on: { click: () => {
            items.push({ max, de: '', en: '', minAge: 0, maxAge: null });
            draw();
            groups.querySelectorAll(`fieldset`)[IDEA_CLASSES.indexOf(max)].querySelector('li:last-child input')?.focus();
          } } }, `+ Vorschlag ${CLASS_LABEL(max)}`)));
      }
      count.textContent = `${items.length} von ${MAX_ITEMS} eigenen Vorschlägen. Leere Zeilen werden beim Speichern weggelassen.`;
    };
    draw();
    const template = h('button', { type: 'button', class: 'btn btn-small', on: { click: () => {
      if (items.length && !confirm('Die Standardliste zusätzlich in den Editor übernehmen? Deine Einträge bleiben erhalten.')) return;
      const base = IDEAS.flatMap(([max, list]) => list.map(([de, en, minAge, maxAge]) => ({ max: max === Infinity ? null : max, de, en, minAge: minAge ?? 0, maxAge: maxAge ?? null })));
      items = [...items, ...base].slice(0, MAX_ITEMS);
      ideasCard.querySelector('input[value="replace"]').checked = true;
      draw();
      toast('Standardliste übernommen – jetzt anpassen und speichern. Modus: „Nur eigene“.', 'ok');
    } } }, 'Standardliste als Vorlage übernehmen');
    const save = actionButton('Speichern', async () => {
      const mode = ideasCard.querySelector('input[name="ideas-mode"]:checked')?.value ?? 'builtin';
      const clean = items.map((it) => ({ max: it.max, de: it.de.trim(), en: it.en.trim(), minAge: Number.isInteger(it.minAge) ? it.minAge : 0, maxAge: Number.isInteger(it.maxAge) ? it.maxAge : null })).filter((it) => it.de || it.en);
      const res = await call(root, 'PUT', '/ideas', { mode, items: clean });
      toast(`Gespeichert: ${res.ideas.mode === 'builtin' ? 'Standardliste' : `${res.ideas.items.length} eigene Vorschläge`}.`, 'ok');
      renderIdeas(res.ideas, true);
    }, { cls: 'btn btn-primary' });
    const summaryText = cfg.mode === 'builtin' ? 'Standardliste' : `${cfg.mode === 'extend' ? 'Standardliste plus' : 'nur'} ${cfg.items.length} eigene`;
    ideasCard.replaceChildren(
      h('summary', null, 'Geschenkvorschläge (Ideen-Würfel)'),
      h('p', null, 'Aktiv: ', h('strong', null, summaryText), '.'),
      h('p', null, 'Der Ideen-Würfel schlägt Teilnehmenden Geschenke passend zum Betragslimit vor. Hier ergänzt oder ersetzt du die Liste. Englisch ist optional; ohne Übersetzung erscheint der deutsche Text.'),
      h('p', { class: 'hint' }, 'Alter: „ab“ ist das Mindestalter (leer = jedes Alter), „bis“ eine Empfehlung nach oben (leer = ohne). Wer würfelt, kann das ungefähre Alter seines Wichtels wählen: Kind (6–12), Jugendlich (13–17), Erwachsen (18+). Das Mindestalter gilt streng ab der Untergrenze der Gruppe – Alkohol und Ähnliches also mit „ab 18“ eintragen.'),
      h('div', { class: 'mode-pick', role: 'radiogroup', 'aria-label': 'Welche Liste?' }, radios),
      h('p', { class: 'form-actions' }, template),
      groups,
      count,
      h('p', { class: 'hint' }, 'Bitte keine Links und keine Markennamen-Werbung: Die Vorschläge erscheinen allen Teilnehmenden aller Runden. Sicherung und Bearbeitung in größerem Umfang: „zw ideas export“ und „zw ideas import“ auf dem Server.'),
      h('div', { class: 'form-actions' }, save));
    ideasCard.open = open;
  }
  renderIdeas(data.ideas ?? { mode: 'builtin', items: [] });

  // ---------- Protokoll
  const log = h('details', { class: 'card' },
    h('summary', null, 'Protokoll'),
    h('ul', { class: 'log-list' }, data.log.map((l) => h('li', null,
      h('span', { class: 'log-time' }, dateTime(l.ts)),
      h('span', null, l.event, l.detail ? h('span', { class: 'muted' }, ` · ${l.detail}`) : null)))),
    h('p', { class: 'hint' }, 'Ohne IP-Adressen, 90 Tage.'),
  );

  mount(root, page(
    h('header', { class: 'round-head' },
      h('div', { class: 'round-kicker' }, chip('Admin', 'admin'), h('span', { class: 'muted' }, `Abmeldung um ${clock(session.expiresAt)}`)),
      h('h1', null, 'Organisator-Codes')),
    card('Neuer Code', createForm),
    listCard,
    openCard,
    donateCard,
    ideasCard,
    albumCard,
    overview,
    log,
    h('div', { class: 'form-actions' },
      actionButton('Abmelden', async () => {
        try { await call(root, 'POST', '/logout'); } catch { /* ohnehin abgemeldet */ }
        endSession(root, slug, 'Abgemeldet.');
      }, { cls: 'btn' })),
  ));
}
