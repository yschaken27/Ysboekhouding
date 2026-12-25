// Kassalijst indienen door een klant (fase 1, docs/app-roadmap.md). Elke lijst krijgt een eigen
// document in bedrijven/{bedrijf}/kassa_ingediend, dat save() van de eigenaar niet overschrijft.
// Alleen ruwe invoer: BTW en boeking volgen pas bij goedkeuren (src/js/kassa-ingediend.js).
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { getFirestore } = require('firebase-admin/firestore');
const { randomUUID } = require('node:crypto');
const { leesId, eisGast, kassierNaam } = require('./hulp');

const fout = tekst => new HttpsError('invalid-argument', tekst);

function leesDatum(waarde) {
  const ok = typeof waarde === 'string' && /^20\d\d-\d\d-\d\d$/.test(waarde)
    && !isNaN(Date.parse(waarde)) && new Date(waarde).toISOString().startsWith(waarde);
  if (!ok) throw fout('Kies een geldige datum.');
  const vandaag = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
  if (waarde > vandaag) throw fout('De datum ligt in de toekomst.');
  return waarde;
}

function leesBedrag(waarde, naam) {
  if (typeof waarde !== 'number' || !(waarde >= 0 && waarde < 1e7)) throw fout(`Vul een geldig ${naam} in.`);
  return Math.round(waarde * 100) / 100;
}

exports.dienKassalijstIn = onCall(async (request) => {
  const d = request.data || {};
  const bedrijfRef = getFirestore().collection('bedrijven').doc(leesId(d.bedrijf, 'bedrijfsnaam'));
  const datum = leesDatum(d.datum);
  const beginsaldo = leesBedrag(d.beginsaldo, 'beginsaldo');
  const eindsaldo = leesBedrag(d.eindsaldo, 'eindsaldo');
  if (eindsaldo <= beginsaldo) throw fout('Eindsaldo moet hoger zijn dan beginsaldo.');
  const notities = String(d.notities ?? '').trim();
  if (notities.length > 1000) throw fout('De opmerking is te lang (maximaal 1000 tekens).');

  return getFirestore().runTransaction(async (tx) => {
    const email = await eisGast(tx, bedrijfRef, request);
    const ingediend = bedrijfRef.collection('kassa_ingediend');
    const [main, verwerkt] = await tx.getAll(
      bedrijfRef.collection('data').doc('main'), bedrijfRef.collection('data').doc('kassalijsten'));
    const zelfdeDag = await tx.get(ingediend.where('datum', '==', datum));

    // Dezelfde telling nog eens (dubbel getikt, of opnieuw na een weggevallen verbinding).
    const zelfde = k => k && k.datum === datum && Number(k.beginsaldo) === beginsaldo && Number(k.eindsaldo) === eindsaldo;
    // Een document dat al verwerkt is maar nog niet opgeruimd, telt hier niet mee.
    const items = verwerkt.data()?.items || [];
    const dubbel = zelfdeDag.docs.find(s => zelfde(s.data()) && !items.some(k => k?.id === s.id));
    if (dubbel) return { id: dubbel.id };
    if (items.some(k => zelfde(k) && k.status !== 'afgewezen')) {
      throw new HttpsError('failed-precondition', 'Deze kassalijst is al ingediend.');
    }

    const id = 'kassa_' + randomUUID();
    tx.set(ingediend.doc(id), {
      id, datum, beginsaldo, eindsaldo, notities,
      doorEmail: email,
      ingevoerdDoor: kassierNaam(main, email),
      ingevoerdOp: new Date().toISOString(),
    });
    return { id };
  });
});

// Het losse document verdwijnt pas na de save van de eigenaar, dus kijk ook of hij al verwerkt is.
exports.trekKassalijstIn = onCall(async (request) => {
  const bedrijfRef = getFirestore().collection('bedrijven').doc(leesId(request.data?.bedrijf, 'bedrijfsnaam'));
  const ref = bedrijfRef.collection('kassa_ingediend').doc(leesId(request.data?.id, 'kassalijst'));
  return getFirestore().runTransaction(async (tx) => {
    const email = await eisGast(tx, bedrijfRef, request);
    const [doc, verwerkt] = await tx.getAll(ref, bedrijfRef.collection('data').doc('kassalijsten'));
    const k = doc.data();
    if (!k || (verwerkt.data()?.items || []).some(x => x?.id === ref.id)) throw new HttpsError('failed-precondition', 'Deze kassalijst is al verwerkt.');
    if (k.doorEmail !== email) {
      throw new HttpsError('permission-denied', 'Alleen wie de kassalijst heeft ingediend kan hem intrekken.');
    }
    tx.delete(ref);
    return { ok: true };
  });
});
