// Totalen van wat klanten indienen, voor de klant-app (docs/app-roadmap.md, fase 2). Staat in
// overzicht/ingaves. De desktop kan dit niet doen: die staat vaak uit als een klant iets indient.
// Alleen om te tonen; geboekte cijfers komen uit de desktop (src/js/boekhouding/overzicht.js).
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { getFirestore } = require('firebase-admin/firestore');
const { rond, kassaBedragen, urenTotaal } = require('./rekenregels');

// Telt per jaar ('2026') en per maand ('2026-12'), zodat de app niets hoeft op te tellen.
function perPeriode(items, tel) {
  const groepen = {};
  for (const item of items) {
    const maand = /^\d{4}-\d{2}/.exec(item?.datum || '')?.[0];
    if (maand) for (const periode of [maand.slice(0, 4), maand]) (groepen[periode] ??= []).push(item);
  }
  return Object.fromEntries(Object.entries(groepen).map(([periode, groep]) => [periode, tel(groep)]));
}

// Een lijst die al in de boekhouding staat, telt daar en niet nog eens als ingediend document.
function openKassalijsten(verwerkt, ingediend, btwStandaard) {
  const ids = new Set(verwerkt.map(k => k?.id));
  const oud = verwerkt.filter(k => k?.status === 'ingediend' || k?.status === 'open').map((k) => {
    const excl = rond(k.totaalOmzet), incl = rond(k.totaalOmzetIncl ?? k.totaalOmzet);
    return { id: k.id || '', datum: k.datum || '', excl, btw: rond(incl - excl), incl, btwTarief: k.btwTarief ?? null };
  });
  return [...oud, ...ingediend.filter(k => !ids.has(k.id)).map(k => ({ id: k.id, datum: k.datum, ...kassaBedragen(k.beginsaldo, k.eindsaldo, btwStandaard) }))]
    .sort((a, b) => b.datum.localeCompare(a.datum));
}

// Meldingen kunnen dubbel of in een andere volgorde binnenkomen: daarom altijd alles opnieuw tellen, en
// altijd schrijven. Eerst het doel lezen: komt er intussen een nieuwere telling, dan begint deze opnieuw.
function werkBij(event) {
  const bedrijf = getFirestore().collection('bedrijven').doc(event.params.bedrijf);
  const doel = bedrijf.collection('overzicht').doc('ingaves');
  const data = bedrijf.collection('data');
  return getFirestore().runTransaction(async (tx) => {
    await tx.get(doel);
    const [[main, uren, kassa], ingediend] = await Promise.all([
      getFirestore().getAll(data.doc('main'), data.doc('uren'), data.doc('kassalijsten')),
      bedrijf.collection('kassa_ingediend').get(),
    ]);
    if (!main.exists) return void tx.delete(doel); // bedrijf is verwijderd
    const profiel = main.data().profiel || {};
    const kassaLijsten = openKassalijsten(kassa.data()?.items || [], ingediend.docs.map(d => d.data()), profiel.btwStandaard);
    const kassaOpen = perPeriode(kassaLijsten, (groep) => {
      const som = veld => rond(groep.reduce((a, k) => a + k[veld], 0));
      return { aantal: groep.length, excl: som('excl'), btw: som('btw'), incl: som('incl') };
    });
    const ingaves = uren.data()?.items || [];
    // Sales die de boekhouder nog moet beoordelen, zonder BTW.
    const salesOpen = perPeriode(ingaves.filter(u => u?.soort === 'sales' && u.status === 'ingediend'),
      groep => ({ aantal: groep.length, excl: rond(groep.reduce((a, u) => a + (parseFloat(u.bedrag) || 0), 0)) }));
    tx.set(doel, {
      uren: perPeriode(ingaves.filter(u => u?.soort !== 'sales'), groep => urenTotaal(groep, !!profiel.urenZonderBtw)), salesOpen, kassaOpen, kassaLijsten, bijgewerktOp: new Date().toISOString(),
    });
  });
}

// main hoort erbij voor het btw-tarief, voor bedrijven die nog geen telling hebben, en om op te ruimen.
exports.telIngavesUren = onDocumentWritten('bedrijven/{bedrijf}/data/uren', werkBij);
exports.telIngavesKassa = onDocumentWritten('bedrijven/{bedrijf}/data/kassalijsten', werkBij);
exports.telIngavesBedrijf = onDocumentWritten('bedrijven/{bedrijf}/data/main', werkBij);
exports.telIngavesIngediend = onDocumentWritten('bedrijven/{bedrijf}/kassa_ingediend/{kassaId}', werkBij);
