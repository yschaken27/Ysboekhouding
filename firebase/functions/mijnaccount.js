// Wat de telefoon-app van de ingelogde klant zelf moet weten, en zijn account verwijderen (fase 4, docs/app-roadmap.md).
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { HOOFD_EIGENAAR, eisEigenaar, leesId, tarievenVan } = require('./hulp');

const STANDAARD_MODULES = ['dashboard', 'kassa', 'uploads']; // zelfde als verrijkActieveKassier() in src/js/basis/auth.js
const VERS = 5 * 60; // seconden sinds het wachtwoord is ingevuld

function eisIngelogd(request) {
  const token = request.auth?.token;
  const email = String(token?.email || '').toLowerCase();
  if (!email) throw new HttpsError('unauthenticated', 'Log eerst in.');
  return { email, token };
}

// Waar iemand uren of sales voor kan invullen. Alleen wat het invulscherm nodig heeft.
const opdrachtgeversVan = profiel => (profiel?.opdrachtgevers || []).filter(o => o?.naam).map(o => ({
  naam: o.naam, eenheid: o.eenheid === 'dag' ? 'dag' : 'uur', flexibel: !!o.flexibelTarief, tarieven: tarievenVan(o),
}));

// De bedrijven waar deze klant bij mag, met naam, aangezette onderdelen en opdrachtgevers. Zo hoeft de app data/main
// (de hele boekhouding) niet te lezen. Iemand mag alleen iets zien als hij op de gastenlijst staat.
exports.mijnBedrijven = onCall(async (request) => {
  const { email, token } = eisIngelogd(request);
  if (!token.email_verified) throw new HttpsError('failed-precondition', 'Bevestig eerst je e-mailadres.');
  const db = getFirestore();
  const namen = (await db.collection('bedrijven_toegang').doc(email).get()).data()?.bedrijven || [];
  if (!namen.length) return { bedrijven: [] };
  const refs = namen.flatMap((naam) => {
    const ref = db.collection('bedrijven').doc(naam);
    return [ref.collection('toegang').doc('lijst'), ref.collection('data').doc('main')];
  });
  const docs = await db.getAll(...refs, { fieldMask: ['emails', 'kassiers', 'profiel'] });
  const bedrijven = namen.flatMap((id, i) => {
    const lijst = docs[i * 2].data(), main = docs[i * 2 + 1].data();
    if (!main || !(lijst?.emails || []).includes(email)) return [];
    const ik = (main.kassiers || []).find(k => String(k?.email || '').toLowerCase() === email);
    const modules = (ik?.modules || STANDAARD_MODULES).filter(m => m !== 'uren' || main.profiel?.urenAan);
    return [{ id, naam: main.profiel?.naam || id, mijnNaam: ik?.naam || '', modules,
      opdrachtgevers: modules.some(m => m === 'uren' || m === 'sales') ? opdrachtgeversVan(main.profiel) : [] }];
  });
  return { bedrijven };
});

// Login en toegang weg; de boekhouding van het bedrijf blijft staan (bewaarplicht). Eerst de toegang, de login
// als laatste: gaat er iets mis, dan kan de klant nog inloggen en het opnieuw proberen.
exports.verwijderMijnAccount = onCall(async (request) => {
  const { email, token } = eisIngelogd(request);
  if (email === HOOFD_EIGENAAR) throw new HttpsError('permission-denied', 'Het account van de boekhouder kan hier niet weg.');
  if (Date.now() / 1000 - token.auth_time > VERS) throw new HttpsError('failed-precondition', 'Vul je wachtwoord opnieuw in.');

  // Zonder bevestigd adres staat niet vast dat het zijn adres is: dan alleen de login, niet de toegang van dat adres.
  if (token.email_verified) {
    const db = getFirestore();
    const melding = db.collection('accounts_verwijderd').doc(email), op = new Date().toISOString(); // voor de eigenaar
    // listDocuments geeft ook bedrijven zonder velden op het hoofddocument (zie getBedrijvenLijst).
    for (const bedrijf of await db.collection('bedrijven').listDocuments()) {
      const lijst = bedrijf.collection('toegang').doc('lijst'), main = bedrijf.collection('data').doc('main');
      await db.runTransaction(async (tx) => {
        const [l, m] = await tx.getAll(lijst, main, { fieldMask: ['emails', 'kassiers'] });
        const kassiers = m.data()?.kassiers || [];
        const over = kassiers.filter(k => String(k?.email || '').toLowerCase() !== email);
        if ((l.data()?.emails || []).includes(email)) {
          const ik = kassiers.find(k => String(k?.email || '').toLowerCase() === email);
          tx.update(lijst, { emails: FieldValue.arrayRemove(email) });
          tx.set(melding, { email, naam: ik?.naam || '', op, bedrijven: FieldValue.arrayUnion(bedrijf.id) }, { merge: true });
        }
        if (over.length !== kassiers.length) tx.update(main, { kassiers: over });
      });
    }
    await db.collection('bedrijven_toegang').doc(email).delete();
  }
  await getAuth().deleteUser(request.auth.uid);
  return { verwijderd: true };
});

// De eigenaar ruimt een klant op (archief.js, auth.js). Alleen als die nergens meer toegang heeft.
exports.verwijderKlantLogin = onCall(async (request) => {
  eisEigenaar(request);
  const email = leesId(request.data?.email, 'e-mailadres').trim().toLowerCase();
  if (email === HOOFD_EIGENAAR) throw new HttpsError('permission-denied', 'Je eigen account kan hier niet weg.');
  const db = getFirestore(), eigen = db.collection('bedrijven_toegang').doc(email);
  const bedrijven = await db.collection('bedrijven').listDocuments();
  const [toegang, ...lijsten] = await db.getAll(eigen, ...bedrijven.map(b => b.collection('toegang').doc('lijst')));
  if (toegang.data()?.bedrijven?.length || lijsten.some(l => (l.data()?.emails || []).includes(email))) {
    throw new HttpsError('failed-precondition', 'Deze klant heeft nog toegang tot een bedrijf.');
  }
  const account = await getAuth().getUserByEmail(email).catch((e) => {
    if (e.code === 'auth/user-not-found') return null;
    throw e;
  });
  if (account) await getAuth().deleteUser(account.uid);
  await eigen.delete();
  return { verwijderd: true };
});
