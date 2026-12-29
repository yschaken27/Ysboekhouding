// Vult de lokale emulator met testklanten, om de app in de browser te proberen.
// 1. npm run emulator   2. npm run emulator:seed   3. start de app en zet ?emulator achter het adres
// Wachtwoord van alle testaccounts: test-1234. Raakt nooit de echte database.
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
import { createRequire } from 'node:module';
import { EIGENAAR, KLANT_A, KLANT_B, BEDRIJF_A, BEDRIJF_B, vulTestdata } from '../rules/testdata.mjs';
const require = createRequire(new URL('../../firebase/functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp({ projectId: 'demo-ys' });
const db = getFirestore();
await vulTestdata(db);
// Voor de telefoon-app: iemand met twee bedrijven (wisselen) en een bevestigd adres.
const TWEE = 'klant.twee@test.nl', beide = [BEDRIJF_A, BEDRIJF_B];
await db.doc('bedrijven_toegang/' + TWEE).set({ bedrijven: beide });
for (const [b, soort] of [[BEDRIJF_A, 'uren'], [BEDRIJF_B, 'sales']]) {
  await db.doc(`bedrijven/${b}/toegang/lijst`).update({ emails: FieldValue.arrayUnion(TWEE) });
  await db.doc(`bedrijven/${b}/data/main`).update({ kassiers: FieldValue.arrayUnion(
    { id: 'k_twee', email: TWEE, naam: 'Klant Twee', bedrijven: beide, modules: ['dashboard', 'facturen', 'uploads', soort] }) });
}
for (const [email, emailVerified] of [[EIGENAAR, true], [KLANT_A, false], [KLANT_B, false], [TWEE, true]]) {
  await getAuth().createUser({ email, password: 'test-1234', emailVerified });
}
console.log('Klaar: testdata en testaccounts staan in de emulator.');
