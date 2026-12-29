// Vult de lokale emulator met testklanten, om de app in de browser te proberen.
// 1. npm run emulator   2. npm run emulator:seed   3. start de app en zet ?emulator achter het adres
// Wachtwoord van alle testaccounts: test-1234. Raakt nooit de echte database.
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
import { createRequire } from 'node:module';
import { EIGENAAR, KLANT_A, KLANT_B, vulTestdata } from '../rules/testdata.mjs';
const require = createRequire(new URL('../../firebase/functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

initializeApp({ projectId: 'demo-ys' });
await vulTestdata(getFirestore());
for (const [email, emailVerified] of [[EIGENAAR, true], [KLANT_A, false], [KLANT_B, false]]) {
  await getAuth().createUser({ email, password: 'test-1234', emailVerified });
}
console.log('Klaar: testdata en testaccounts staan in de emulator.');
