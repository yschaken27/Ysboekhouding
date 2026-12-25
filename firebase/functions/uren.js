// Uren en sales indienen, wijzigen en intrekken door een klant (fase 1, docs/app-roadmap.md).
// De klant stuurt alleen wat hij kiest en invult; tarief en bedrag rekent deze functie uit met het
// opdrachtgever-register. Schrijft in data/uren, dat buiten save() van de eigenaar valt.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { getFirestore } = require('firebase-admin/firestore');
const { leesId, leesDatum, eisGast, kassierNaam } = require('./hulp');

const fout = tekst => new HttpsError('invalid-argument', tekst);
const kanNiet = tekst => new HttpsError('failed-precondition', tekst);
const rond = n => Math.round(n * 100) / 100;

// Het id komt van de telefoon: na een weggevallen verbinding levert opnieuw versturen dan geen dubbele
// ingave op. Streng, want de schermen zetten het in een onclick (zelfde vorm als uid() in state.js).
function leesIngaveId(waarde) {
  if (typeof waarde !== 'string' || !/^id_[a-z0-9_]{1,60}$/.test(waarde)) throw fout('Ongeldige ingave.');
  return waarde;
}

function leesTekst(waarde, max) {
  const tekst = String(waarde ?? '').trim();
  if (tekst.length > max) throw fout(`De tekst is te lang (maximaal ${max} tekens).`);
  return tekst;
}

function leesGetal(waarde, max, melding) {
  if (typeof waarde !== 'number' || !(waarde > 0 && waarde <= max)) throw fout(melding);
  return waarde;
}

function leesUren(d) {
  const toeslagPct = d.toeslagPct || 0;
  if (toeslagPct) leesGetal(toeslagPct, 1000, 'Vul een geldige toeslag in.');
  return {
    datum: leesDatum(d.datum),
    opdrachtgever: String(d.opdrachtgever ?? ''),
    tarief: { index: d.tarief?.index, naam: d.tarief?.naam, bedrag: d.tarief?.bedrag },
    aantal: leesGetal(d.aantal, 1000, 'Vul een geldig aantal in.'),
    toeslagPct: toeslagPct === 100 ? 0 : toeslagPct,
    notitie: leesTekst(d.notitie, 1000),
  };
}

function zoekOpdrachtgever(main, naam) {
  const gevonden = (main.data()?.profiel?.opdrachtgevers || []).find(o => o?.naam && o.naam === naam);
  if (!gevonden) throw kanNiet('Deze opdrachtgever staat niet meer in de lijst. Kies een andere.');
  return gevonden;
}

// Zelfde labels en afronding als toeslagLabel() / toeslagTarief() in src/js/klant/kassier.js.
function berekenUren(main, u) {
  const o = zoekOpdrachtgever(main, u.opdrachtgever);
  const eenheid = o.eenheid === 'dag' ? 'dag' : 'uur';
  const oud = parseFloat(o.tarief); // opdrachtgever van vóór de lijst met tarieven
  const tarieven = Array.isArray(o.tarieven) ? o.tarieven : oud > 0 ? [{ naam: 'Standaard', bedrag: oud }] : [];
  const gekozen = tarieven[u.tarief.index];
  const vast = parseFloat(gekozen?.bedrag) || 0;
  const naam = gekozen?.naam || (eenheid === 'dag' ? 'Gewerkte dagen' : 'Gewerkte uren');

  let basisLabel = naam, basisTarief = vast;
  if (o.flexibelTarief) {
    basisTarief = leesGetal(u.tarief.bedrag, 1e6, 'Vul een tarief in.');
    if (!gekozen || basisTarief !== vast) basisLabel = 'Eigen tarief';
  } else if (!gekozen || (gekozen.naam || '') !== u.tarief.naam || vast !== u.tarief.bedrag) {
    // De telefoon toonde een ander tarief dan er nu staat: niet stil een ander bedrag opslaan.
    throw kanNiet('Het tarief van deze opdrachtgever is gewijzigd. Open de app opnieuw en controleer het bedrag.');
  }

  let tariefLabel = basisLabel, tariefBedrag = basisTarief;
  if (u.toeslagPct) {
    const getal = n => String(rond(n)).replace('.', ',');
    tariefBedrag = rond(basisTarief * u.toeslagPct / 100);
    tariefLabel = u.toeslagPct > 100
      ? `${basisLabel} + ${getal(u.toeslagPct - 100)}% toeslag` : `${basisLabel} (${getal(u.toeslagPct)}% tarief)`;
  }
  return {
    datum: u.datum, opdrachtgever: o.naam, eenheid, tariefLabel, tariefBedrag,
    uren: u.aantal, bedrag: rond(u.aantal * tariefBedrag), notitie: u.notitie,
    ...(u.toeslagPct && { toeslagPct: u.toeslagPct, basisTarief, basisLabel }),
  };
}

// Leest de ingaves, laat `wijzig` er iets aan doen en schrijft ze terug, in één transactie.
// `wijzig` geeft { items, ingave } terug; zonder items is er niets te schrijven.
function metIngaves(request, wijzig) {
  const bedrijfRef = getFirestore().collection('bedrijven').doc(leesId(request.data?.bedrijf, 'bedrijfsnaam'));
  const ref = bedrijfRef.collection('data').doc('uren');
  return getFirestore().runTransaction(async (tx) => {
    const email = await eisGast(tx, bedrijfRef, request);
    const [main, uren] = await tx.getAll(bedrijfRef.collection('data').doc('main'), ref);
    const { items, ingave = null } = wijzig(uren.data()?.items || [], main, email);
    if (items) tx.set(ref, { items });
    return { ingave };
  });
}

function eisOpen(ingave) {
  if (ingave.status !== 'ingediend') throw kanNiet('Je boekhouder heeft deze al beoordeeld. Wijzigen of intrekken kan niet meer.');
}

exports.dienUrenIn = onCall((request) => {
  const id = leesIngaveId(request.data?.id);
  const invoer = leesUren(request.data);
  return metIngaves(request, (items, main, email) => {
    const bestaand = items.find(u => u?.id === id);
    if (bestaand) return { ingave: bestaand };
    const ingave = {
      id, wie: kassierNaam(main, email), ...berekenUren(main, invoer), status: 'ingediend', aangemaakt: new Date().toISOString(),
    };
    return { items: [...items, ingave], ingave };
  });
});

exports.wijzigUrenIn = onCall((request) => {
  const id = leesId(request.data?.id, 'ingave');
  const invoer = leesUren(request.data);
  return metIngaves(request, (items, main) => {
    const oud = items.find(u => u?.id === id && u.soort !== 'sales');
    if (!oud) throw kanNiet('Deze uren bestaan niet meer.');
    eisOpen(oud);
    const { toeslagPct, basisTarief, basisLabel, ...rest } = oud; // een oude toeslag mag niet blijven staan
    const ingave = { ...rest, ...berekenUren(main, invoer) };
    return { items: items.map(u => (u === oud ? ingave : u)), ingave };
  });
});

exports.dienSalesIn = onCall((request) => {
  const d = request.data || {};
  const id = leesIngaveId(d.id);
  if (typeof d.maand !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(d.maand)) throw fout('Kies een maand.');
  const bedrag = rond(leesGetal(d.bedrag, 1e7, 'Vul het bedrag excl. BTW in.'));
  if (!bedrag) throw fout('Vul het bedrag excl. BTW in.');
  const notitie = leesTekst(d.notitie, 500);
  return metIngaves(request, (items, main, email) => {
    const bestaand = items.find(u => u?.id === id);
    if (bestaand) return { ingave: bestaand };
    const opdrachtgever = zoekOpdrachtgever(main, d.opdrachtgever).naam;
    // Zelfde regel als _salesDubbel() in src/js/klant/kassier.js.
    const dubbel = items.some(u => u?.soort === 'sales' && u.status !== 'afgewezen'
      && String(u.wieEmail || '').toLowerCase() === email && u.opdrachtgever === opdrachtgever && u.maand === d.maand
      && String(u.notitie || '').trim().toLowerCase() === notitie.toLowerCase());
    if (dubbel) throw kanNiet('Dit salesbedrag is al ingediend. Geef het een andere omschrijving, of trek het eerste in.');
    const ingave = {
      id, soort: 'sales', maand: d.maand, datum: d.maand + '-01', wie: kassierNaam(main, email), wieEmail: email,
      opdrachtgever, bedrag, notitie, status: 'ingediend', aangemaakt: new Date().toISOString(),
    };
    return { items: [...items, ingave], ingave };
  });
});

// Uren en sales. Iedereen van het bedrijf mag een open ingave intrekken, net als wijzigen.
exports.trekUrenIn = onCall((request) => {
  const id = leesId(request.data?.id, 'ingave');
  return metIngaves(request, (items) => {
    const ingave = items.find(u => u?.id === id);
    if (!ingave) return {}; // al weg
    eisOpen(ingave);
    return { items: items.filter(u => u !== ingave) };
  });
});
