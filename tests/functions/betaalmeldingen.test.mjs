// Test betaling melden en intrekken. Draaien: npm run test:functions
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8085';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { roep, inlogToken, wisAccounts } from './hulp.mjs';
import { KLANT_A, KLANT_B, BEDRIJF_A, BEDRIJF_B, vulTestdata } from '../rules/testdata.mjs';
const require = createRequire(new URL('../../firebase/functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const app = initializeApp({ projectId: 'demo-ys' });
const db = getFirestore();
const doc = pad => db.doc(`bedrijven/${BEDRIJF_A}/${pad}`);
const melding = async () => (await doc('betaalmeldingen/f1').get()).data();
const f1 = { bedrijf: BEDRIJF_A, factuurId: 'f1' };
const foutStatus = async (naam, data, token) => (await roep(naam, data, token)).error?.status;

beforeEach(async () => {
  await wisAccounts();
  await db.recursiveDelete(db.collection('bedrijven'));
  await vulTestdata(db);
});
after(() => deleteApp(app));

test('klant meldt: alleen een melding, facturen en grootboek blijven gelijk', async () => {
  const voor = await Promise.all(['data/main', 'data/verkoop'].map(async p => (await doc(p).get()).data()));
  const t = await inlogToken(KLANT_A, true);
  assert.deepEqual((await roep('meldBetaling', f1, t)).result, { bedrag: 1210 });
  const m = await melding();
  assert.deepEqual([m.status, m.doorEmail, m.doorNaam, m.bedrag, m.nummer], ['open', KLANT_A, 'Testklant', 1210, 'VK-2026-001']);
  assert.match(m.datum, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(await Promise.all(['data/main', 'data/verkoop'].map(async p => (await doc(p).get()).data())), voor);
  await roep('meldBetaling', f1, t);
  assert.deepEqual(await melding(), m, 'dubbel tikken verandert niets');
});

test('zonder toegang geen melding', async () => {
  const b = await inlogToken(KLANT_B, true);
  assert.equal(await foutStatus('meldBetaling', f1), 'UNAUTHENTICATED');
  assert.equal(await foutStatus('meldBetaling', f1, b), 'PERMISSION_DENIED');
  assert.equal(await foutStatus('meldBetaling', { ...f1, bedrijf: 'BestaatNiet' }, b), 'PERMISSION_DENIED');
  assert.ok((await roep('meldBetaling', { ...f1, bedrijf: BEDRIJF_B }, b)).result);
  assert.equal(await melding(), undefined);
});

test('ongeldige invoer wordt geweigerd', async () => {
  const t = await inlogToken(KLANT_A, true);
  for (const id of ['', '..', 'a/b', null, 5, {}, 'x'.repeat(201)]) {
    assert.equal(await foutStatus('meldBetaling', { ...f1, factuurId: id }, t), 'INVALID_ARGUMENT');
    assert.equal(await foutStatus('meldBetaling', { ...f1, bedrijf: id }, t), 'INVALID_ARGUMENT');
  }
  assert.equal(await foutStatus('meldBetaling', undefined, t), 'INVALID_ARGUMENT');
});

test('niet te melden: onbekend, al betaald, zonder bedrag, of met bankbetaling', async () => {
  const t = await inlogToken(KLANT_A, true);
  const fout = () => foutStatus('meldBetaling', f1, t);
  assert.equal(await foutStatus('meldBetaling', { ...f1, factuurId: 'weg' }, t), 'FAILED_PRECONDITION');
  await doc('data/transacties').set({ items: [{ id: 't1', status: 'gekoppeld', factuurId: 'f1' }] });
  assert.equal(await fout(), 'FAILED_PRECONDITION');
  await doc('data/transacties').delete();
  await doc('data/verkoop').set({ items: [{ id: 'f1', totaalIncl: 1210, status: 'betaald' }] });
  assert.equal(await fout(), 'FAILED_PRECONDITION');
  await doc('data/verkoop').set({ items: [{ id: 'f1', status: 'verstuurd' }] });
  assert.equal(await fout(), 'FAILED_PRECONDITION');
});

test('intrekken: alleen de melder, alleen zolang hij open staat; na afwijzen opnieuw melden', async () => {
  const a = await inlogToken(KLANT_A, true), b = await inlogToken(KLANT_B, true);
  assert.equal(await foutStatus('trekBetaalmeldingIn', f1, a), 'FAILED_PRECONDITION');
  await roep('meldBetaling', f1, a);
  assert.equal(await foutStatus('trekBetaalmeldingIn', f1, b), 'PERMISSION_DENIED');
  await doc('toegang/lijst').set({ emails: [KLANT_A, KLANT_B] });
  assert.equal(await foutStatus('trekBetaalmeldingIn', f1, b), 'PERMISSION_DENIED');
  assert.deepEqual((await roep('trekBetaalmeldingIn', f1, a)).result, { ok: true });
  assert.equal(await melding(), undefined);

  await roep('meldBetaling', f1, a);
  await doc('betaalmeldingen/f1').update({ status: 'afgewezen' });
  assert.equal(await foutStatus('trekBetaalmeldingIn', f1, a), 'FAILED_PRECONDITION');
  assert.ok((await roep('meldBetaling', f1, a)).result);
  assert.equal((await melding()).status, 'open');
});
