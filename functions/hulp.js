// Gedeeld door de functies waarmee klanten iets indienen.
const { HttpsError } = require('firebase-functions/v2/https');

// Id's worden een documentpad: geen schuine streep, geen '.' of '..'.
function leesId(waarde, naam) {
  if (typeof waarde !== 'string' || !waarde.trim() || waarde.length > 200 || /^\.{1,2}$|\//.test(waarde)) {
    throw new HttpsError('invalid-argument', `Ongeldige ${naam}.`);
  }
  return waarde;
}

function leesDatum(waarde) {
  const ok = typeof waarde === 'string' && /^20\d\d-\d\d-\d\d$/.test(waarde)
    && !isNaN(Date.parse(waarde)) && new Date(waarde).toISOString().startsWith(waarde);
  if (!ok) throw new HttpsError('invalid-argument', 'Kies een geldige datum.');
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

// Weergavenaam uit de gebruikerslijst in data/main; het adres als die er niet in staat.
function kassierNaam(main, email) {
  const kassier = (main.data()?.kassiers || []).find(k => String(k?.email || '').toLowerCase() === email);
  return kassier?.naam || email;
}

module.exports = { leesId, leesDatum, eisGast, kassierNaam };
