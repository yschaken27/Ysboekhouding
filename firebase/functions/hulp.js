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

// Zelfde adres als _HOOFD_EIGENAAR (firebase-config.js) en isEigenaar() (rules).
const HOOFD_EIGENAAR = 'ymeraldo@hotmail.com';

// Alleen de hoofdeigenaar, en alleen met een bevestigd e-mailadres.
function eisEigenaar(request) {
  const token = request.auth && request.auth.token;
  if (!token || String(token.email || '').toLowerCase() !== HOOFD_EIGENAAR) {
    throw new HttpsError('permission-denied', 'Alleen de eigenaar mag dit.');
  }
  if (!token.email_verified) {
    throw new HttpsError('failed-precondition', 'Bevestig eerst je eigen e-mailadres (uitloggen en opnieuw inloggen).');
  }
}

// Klant van dit bedrijf, of de eigenaar.
async function eisToegang(tx, bedrijfRef, request) {
  if (String(request.auth?.token.email || '').toLowerCase() === HOOFD_EIGENAAR) eisEigenaar(request);
  else await eisGast(tx, bedrijfRef, request);
}

// Weergavenaam uit de gebruikerslijst in data/main; het adres als die er niet in staat.
function kassierNaam(main, email) {
  const kassier = (main.data()?.kassiers || []).find(k => String(k?.email || '').toLowerCase() === email);
  return kassier?.naam || email;
}

// Uren en sales zet de eigenaar per gebruiker aan. De app verbergt het scherm; dit is de echte controle.
// Uren moeten ook voor het bedrijf aan staan, anders ziet de eigenaar ze nergens terug.
function eisModule(main, email, module) {
  const { kassiers = [], profiel = {} } = main.data() || {};
  const kassier = kassiers.find(k => String(k?.email || '').toLowerCase() === email);
  if (!(kassier?.modules || []).includes(module) || (module === 'uren' && !profiel.urenAan)) {
    const wat = module === 'uren' ? 'Uren invullen' : 'Sales invullen';
    throw new HttpsError('permission-denied', `${wat} staat niet aan voor jouw account. Vraag je boekhouder om het aan te zetten.`);
  }
}

// De tarieven van een opdrachtgever uit het register. De plek in de lijst telt: de klant stuurt die mee.
function tarievenVan(o) {
  const oud = parseFloat(o.tarief); // opdrachtgever van vóór de lijst met tarieven
  const lijst = Array.isArray(o.tarieven) ? o.tarieven : oud > 0 ? [{ naam: 'Standaard', bedrag: oud }] : [];
  return lijst.map(t => ({ naam: t?.naam || '', bedrag: parseFloat(t?.bedrag) || 0 }));
}

module.exports = { HOOFD_EIGENAAR, tarievenVan, leesId, leesDatum, eisEigenaar, eisGast, eisToegang, eisModule, kassierNaam };
