// Betaling melden door een klant (fase 1, docs/app-roadmap.md). De klant boekt niets:
// hier komt alleen een melding in bedrijven/{bedrijf}/betaalmeldingen/{factuurId}. De
// eigenaar bevestigt en boekt op de desktop (src/js/betaalmeldingen.js).
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { getFirestore } = require('firebase-admin/firestore');

// Id's worden een documentpad: geen schuine streep, geen '.' of '..'.
function leesId(waarde, naam) {
  if (typeof waarde !== 'string' || !waarde.trim() || waarde.length > 200 || /^\.{1,2}$|\//.test(waarde)) {
    throw new HttpsError('invalid-argument', `Ongeldige ${naam}.`);
  }
  return waarde;
}

// Zelfde toegang als isGast() in firestore.rules: het adres staat op de gastenlijst.
async function eisGast(tx, bedrijfRef, request) {
  const email = String(request.auth?.token.email || '').toLowerCase();
  if (!email) throw new HttpsError('unauthenticated', 'Log eerst in.');
  const lijst = await tx.get(bedrijfRef.collection('toegang').doc('lijst'));
  if (!(lijst.data()?.emails || []).includes(email)) {
    throw new HttpsError('permission-denied', 'Je hebt geen toegang tot dit bedrijf.');
  }
  return email;
}

function leesVerzoek(request) {
  const bedrijfRef = getFirestore().collection('bedrijven').doc(leesId(request.data?.bedrijf, 'bedrijfsnaam'));
  const factuurId = leesId(request.data?.factuurId, 'factuur');
  return { bedrijfRef, factuurId, meldingRef: bedrijfRef.collection('betaalmeldingen').doc(factuurId) };
}

exports.meldBetaling = onCall(async (request) => {
  const { bedrijfRef, factuurId, meldingRef } = leesVerzoek(request);
  return getFirestore().runTransaction(async (tx) => {
    const email = await eisGast(tx, bedrijfRef, request);
    const data = bedrijfRef.collection('data');
    const [verkoop, transacties, main, bestaand] = await tx.getAll(
      data.doc('verkoop'), data.doc('transacties'), data.doc('main'), meldingRef);

    const weiger = reden => { throw new HttpsError('failed-precondition', reden); };
    const f = (verkoop.data()?.items || []).find(x => x && x.id === factuurId);
    if (!f) weiger('Factuur niet gevonden. Mogelijk is hij net verwijderd.');
    if (f.status === 'betaald') weiger('Deze factuur staat al op betaald.');
    const bedrag = Number(f.totaalIncl) || 0;
    if (!bedrag) weiger('Deze factuur heeft geen bedrag.');
    if ((transacties.data()?.items || []).some(t => t && t.status === 'gekoppeld' && t.factuurId === factuurId)) {
      weiger('Voor deze factuur is al een bankbetaling verwerkt. Vraag je boekhouder naar het restant.');
    }
    if (bestaand.data()?.status === 'open') return { bedrag }; // dubbel getikt: niets te doen

    const nu = new Date();
    const kassier = (main.data()?.kassiers || []).find(k => String(k?.email || '').toLowerCase() === email);
    tx.set(meldingRef, {
      factuurId,
      nummer: f.nummer || '',
      klant: f.klant || '',
      bedrag,
      status: 'open',
      doorEmail: email,
      doorNaam: kassier?.naam || email,
      op: nu.toISOString(),
      datum: nu.toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' }), // YYYY-MM-DD
    });
    return { bedrag };
  });
});

// Alleen wie gemeld heeft kan intrekken, en alleen zolang de eigenaar niets gedaan heeft.
exports.trekBetaalmeldingIn = onCall(async (request) => {
  const { bedrijfRef, meldingRef } = leesVerzoek(request);
  return getFirestore().runTransaction(async (tx) => {
    const email = await eisGast(tx, bedrijfRef, request);
    const m = (await tx.get(meldingRef)).data();
    if (!m || m.status !== 'open') {
      throw new HttpsError('failed-precondition', 'Deze melding is al verwerkt.');
    }
    if (m.doorEmail !== email) {
      throw new HttpsError('permission-denied', 'Alleen wie de betaling gemeld heeft kan de melding intrekken.');
    }
    tx.delete(meldingRef);
    return { ok: true };
  });
});
