// Test bonnen insturen, de lijst en één bon openen. Draaien: npm run test:functions
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8085';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { roep, inlogToken, wisAccounts } from './hulp.mjs';
import { EIGENAAR, KLANT_A, KLANT_B, BEDRIJF_A, vulTestdata } from '../rules/testdata.mjs';
const require = createRequire(new URL('../../firebase/functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const app = initializeApp({ projectId: 'demo-ys' });
const db = getFirestore();
const uploads = db.collection(`bedrijven/${BEDRIJF_A}/uploads`);
const url = (type, inhoud) => `data:${type};base64,${Buffer.from(inhoud).toString('base64')}`;
const bon = { bedrijf: BEDRIJF_A, id: 'bon_id_1_a', naam: 'bon.jpg', omschrijving: ' papier ', bestand: url('image/jpeg', 'foto') };
const oud = { id: 'oud1', naam: 'oud.pdf', type: 'application/pdf', omschrijving: '', uploadedBy: 'X', uploadedAt: '2026-01-01T10:00:00.000Z', status: 'verwerkt', bestandData: url('application/pdf', 'oude pdf') };
const foutStatus = async (naam, data, token) => (await roep(naam, data, token)).error?.status;

beforeEach(async () => {
  await wisAccounts();
  await db.recursiveDelete(db.collection('bedrijven'));
  await vulTestdata(db);
});
after(() => deleteApp(app));

test('insturen: bestand buiten de database, de server bepaalt naam en status', async () => {
  const t = await inlogToken(KLANT_A, true);
  await roep('dienBonIn', { ...bon, status: 'verwerkt', uploadedBy: 'Ander' }, t);
  await roep('dienBonIn', { ...bon, bestand: url('image/jpeg', 'andere foto') }, t); // opnieuw versturen
  const docs = (await uploads.get()).docs.map(d => d.data());
  assert.equal(docs.length, 1);
  const { uploadedAt, ...rest } = docs[0];
  assert.ok(!isNaN(Date.parse(uploadedAt)));
  assert.deepEqual(rest, {
    id: bon.id, naam: 'bon.jpg', type: 'image/jpeg', omschrijving: 'papier', status: 'nieuw',
    uploadedBy: 'Testklant', bestandPad: `${BEDRIJF_A}/bonnen/${bon.id}`,
  });
  assert.equal((await roep('haalBon', bon, t)).result.bestand, bon.bestand);
});

test('lijst en openen: klant en eigenaar, nieuwe en oude bonnen, lijst zonder bestanden', async () => {
  await uploads.doc('oud1').set(oud);
  const a = await inlogToken(KLANT_A, true), e = await inlogToken(EIGENAAR, true);
  await roep('dienBonIn', bon, a);
  for (const t of [a, e]) {
    const { bonnen } = (await roep('bonnenLijst', { bedrijf: BEDRIJF_A }, t)).result;
    assert.deepEqual(bonnen.map(b => b.id), [bon.id, 'oud1']);
    assert.ok(!JSON.stringify(bonnen).includes('base64'));
    assert.equal((await roep('haalBon', { bedrijf: BEDRIJF_A, id: 'oud1' }, t)).result.bestand, oud.bestandData);
    assert.equal((await roep('haalBon', bon, t)).result.bestand, bon.bestand);
  }
  assert.equal(await foutStatus('haalBon', { bedrijf: BEDRIJF_A, id: 'weg' }, a), 'NOT_FOUND');
});

test('grote PDF kan, te groot niet', async () => {
  const t = await inlogToken(KLANT_A, true);
  const pdf = mb => url('application/pdf', Buffer.alloc(mb * 1024 * 1024, 65));
  const groot = pdf(7);
  assert.ok((await roep('dienBonIn', { ...bon, bestand: groot }, t)).result);
  assert.ok((await roep('haalBon', bon, t)).result.bestand === groot);
  assert.equal(await foutStatus('dienBonIn', { ...bon, id: 'bon_id_2', bestand: pdf(8) }, t), 'INVALID_ARGUMENT');
});

test('zonder toegang en met ongeldige invoer gebeurt er niets', async () => {
  const a = await inlogToken(KLANT_A, true), b = await inlogToken(KLANT_B, true), e = await inlogToken(EIGENAAR, false);
  for (const naam of ['dienBonIn', 'bonnenLijst', 'haalBon']) {
    assert.equal(await foutStatus(naam, bon), 'UNAUTHENTICATED', naam);
    assert.equal(await foutStatus(naam, bon, b), 'PERMISSION_DENIED', naam);
    assert.equal(await foutStatus(naam, undefined, a), 'INVALID_ARGUMENT', naam);
  }
  assert.equal(await foutStatus('bonnenLijst', bon, e), 'FAILED_PRECONDITION', 'eigenaar zonder bevestigd adres');
  for (const f of [{ id: "bon_id_x');alert(1)//" }, { id: '../x' }, { bestand: '' }, { bestand: null }, { bestand: url('text/html', '<script>') },
    { bestand: url('image/svg+xml', '<svg>') }, { bestand: 'data:image/jpeg;base64,' }, { bestand: 'https://voorbeeld.nl/x.jpg' }, { omschrijving: 'x'.repeat(1001) }]) {
    assert.equal(await foutStatus('dienBonIn', { ...bon, ...f }, a), 'INVALID_ARGUMENT', JSON.stringify(f).slice(0, 60));
  }
  assert.equal((await uploads.get()).size, 0);
});
