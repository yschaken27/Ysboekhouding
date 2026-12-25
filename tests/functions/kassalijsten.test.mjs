// Test kassalijst indienen en intrekken. Draaien: npm run test:functions
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8085';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { roep, inlogToken, wisAccounts } from './hulp.mjs';
import { KLANT_A, KLANT_B, BEDRIJF_A, vulTestdata } from '../rules/testdata.mjs';
const require = createRequire(new URL('../../firebase/functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const app = initializeApp({ projectId: 'demo-ys' });
const db = getFirestore();
const doc = pad => db.doc(`bedrijven/${BEDRIJF_A}/${pad}`);
const ingediend = async () => (await db.collection(`bedrijven/${BEDRIJF_A}/kassa_ingediend`).get()).docs.map(d => d.data());
const lijst = { bedrijf: BEDRIJF_A, datum: '2026-12-01', beginsaldo: 100, eindsaldo: 500.5, notities: ' druk ' };
const foutStatus = async (naam, data, token) => (await roep(naam, data, token)).error?.status;

beforeEach(async () => {
  await wisAccounts();
  await db.recursiveDelete(db.collection('bedrijven'));
  await vulTestdata(db);
});
after(() => deleteApp(app));

test('klant dient in: eigen document met alleen ruwe invoer, de rest blijft gelijk', async () => {
  const lees = () => Promise.all(['data/main', 'data/kassalijsten'].map(async p => (await doc(p).get()).data()));
  const voor = await lees();
  const t = await inlogToken(KLANT_A, true);
  const { id } = (await roep('dienKassalijstIn', { ...lijst, status: 'goedgekeurd', totaalOmzet: 1 }, t)).result;
  const [k] = await ingediend();
  const { ingevoerdOp, ...rest } = k;
  assert.ok(!isNaN(Date.parse(ingevoerdOp)));
  assert.deepEqual(rest, { id, datum: '2026-12-01', beginsaldo: 100, eindsaldo: 500.5, notities: 'druk', doorEmail: KLANT_A, ingevoerdDoor: 'Testklant' });
  assert.deepEqual(await lees(), voor);
});

test('dubbel indienen geeft één lijst, ook tegelijk; al verwerkt wordt geweigerd', async () => {
  const t = await inlogToken(KLANT_A, true);
  const ids = (await Promise.all([1, 2, 3].map(() => roep('dienKassalijstIn', lijst, t)))).map(r => r.result?.id);
  assert.equal(new Set(ids).size, 1);
  assert.ok((await roep('dienKassalijstIn', { ...lijst, beginsaldo: 500.5, eindsaldo: 700 }, t)).result, 'tweede telling op dezelfde dag mag');
  assert.equal((await ingediend()).length, 2);

  const klaar = { id: 'k1', datum: '2026-12-02', beginsaldo: 100, eindsaldo: 500.5, status: 'goedgekeurd' };
  await doc('data/kassalijsten').set({ items: [klaar] });
  assert.equal(await foutStatus('dienKassalijstIn', { ...lijst, datum: '2026-12-02' }, t), 'FAILED_PRECONDITION');
  await doc('data/kassalijsten').set({ items: [{ ...klaar, status: 'afgewezen' }] });
  assert.ok((await roep('dienKassalijstIn', { ...lijst, datum: '2026-12-02' }, t)).result, 'na afwijzen opnieuw');
});

test('zonder toegang niets', async () => {
  const b = await inlogToken(KLANT_B, true);
  for (const naam of ['dienKassalijstIn', 'trekKassalijstIn']) {
    assert.equal(await foutStatus(naam, { ...lijst, id: 'x' }), 'UNAUTHENTICATED');
    assert.equal(await foutStatus(naam, { ...lijst, id: 'x' }, b), 'PERMISSION_DENIED');
  }
  assert.equal((await ingediend()).length, 0);
});

test('ongeldige invoer wordt geweigerd', async () => {
  const t = await inlogToken(KLANT_A, true);
  const fout = [
    { bedrijf: 'a/b' }, { datum: '' }, { datum: '01-12-2026' }, { datum: '2026-02-30' }, { datum: '2099-01-01' }, { datum: null },
    { beginsaldo: -1 }, { beginsaldo: '100' }, { beginsaldo: null }, { eindsaldo: 100 }, { eindsaldo: 50 }, { eindsaldo: 1e9 }, { eindsaldo: undefined },
    { notities: 'x'.repeat(1001) },
  ];
  for (const f of fout) assert.equal(await foutStatus('dienKassalijstIn', { ...lijst, ...f }, t), 'INVALID_ARGUMENT', JSON.stringify(f).slice(0, 60));
  assert.equal(await foutStatus('dienKassalijstIn', undefined, t), 'INVALID_ARGUMENT');
  assert.equal((await ingediend()).length, 0);
});

test('intrekken: alleen de indiener, en alleen zolang de lijst er nog staat', async () => {
  const a = await inlogToken(KLANT_A, true), b = await inlogToken(KLANT_B, true);
  await doc('toegang/lijst').set({ emails: [KLANT_A, KLANT_B] });
  const { id } = (await roep('dienKassalijstIn', lijst, a)).result;
  const verzoek = { bedrijf: BEDRIJF_A, id };
  assert.equal(await foutStatus('trekKassalijstIn', verzoek, b), 'PERMISSION_DENIED');
  assert.deepEqual((await roep('trekKassalijstIn', verzoek, a)).result, { ok: true });
  assert.equal(await foutStatus('trekKassalijstIn', verzoek, a), 'FAILED_PRECONDITION');
  assert.equal((await ingediend()).length, 0);
});

test('al verwerkt maar nog niet opgeruimd: niet intrekken, na afwijzen wel opnieuw indienen', async () => {
  const t = await inlogToken(KLANT_A, true);
  const { id } = (await roep('dienKassalijstIn', lijst, t)).result;
  const [k] = await ingediend();
  await doc('data/kassalijsten').set({ items: [{ ...k, status: 'goedgekeurd' }] });
  assert.equal(await foutStatus('trekKassalijstIn', { bedrijf: BEDRIJF_A, id }, t), 'FAILED_PRECONDITION');
  assert.equal(await foutStatus('dienKassalijstIn', lijst, t), 'FAILED_PRECONDITION');
  await doc('data/kassalijsten').set({ items: [{ ...k, status: 'afgewezen' }] });
  const nieuw = (await roep('dienKassalijstIn', lijst, t)).result;
  assert.ok(nieuw.id && nieuw.id !== id);
});
