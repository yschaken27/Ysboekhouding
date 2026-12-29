// Test de functies voor de telefoon-app: eigen bedrijven en account verwijderen. Draaien: npm run test:functions
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8085';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { auth, roep, inlogToken, wisAccounts } from './hulp.mjs';
import { EIGENAAR, KLANT_A, KLANT_B, BEDRIJF_A, BEDRIJF_B, vulTestdata } from '../rules/testdata.mjs';
const require = createRequire(new URL('../../firebase/functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const app = initializeApp({ projectId: 'demo-ys' });
const db = getFirestore();
const lees = async pad => (await db.doc(pad).get()).data();
const inlogFout = async email => (await auth('accounts:signInWithPassword', { email, password: 'test-1234' })).error?.message;

beforeEach(async () => {
  await wisAccounts();
  await db.recursiveDelete(db.collection('bedrijven'));
  await db.recursiveDelete(db.collection('bedrijven_toegang'));
  await db.recursiveDelete(db.collection('accounts_verwijderd'));
  await vulTestdata(db);
});
after(() => deleteApp(app));

test('mijnBedrijven: alleen eigen bedrijf, met naam en onderdelen', async () => {
  assert.equal((await roep('mijnBedrijven', {})).error.status, 'UNAUTHENTICATED');
  assert.equal((await roep('mijnBedrijven', {}, await inlogToken(KLANT_A, false))).error.status, 'FAILED_PRECONDITION');
  const b = await inlogToken(KLANT_B, true);
  assert.deepEqual((await roep('mijnBedrijven', { bedrijf: BEDRIJF_A }, b)).result.bedrijven,
    [{ id: BEDRIJF_B, naam: 'Kapper Test', mijnNaam: 'Testklant', modules: ['dashboard', 'kassa', 'facturen', 'uploads', 'sales'], opdrachtgevers: [
      { naam: 'Evenement BV', eenheid: 'uur', flexibel: false, tarieven: [{ naam: 'Standaard', bedrag: 22.35 }, { naam: 'Nacht', bedrag: 30 }] },
      { naam: 'Dagwerk BV', eenheid: 'dag', flexibel: false, tarieven: [{ naam: '', bedrag: 200 }] },
      { naam: 'Flex BV', eenheid: 'uur', flexibel: true, tarieven: [{ naam: 'Standaard', bedrag: 25 }] }] }]);
  // Wel in de eigen lijst, niet op de gastenlijst van dat bedrijf: niets.
  await db.doc(`bedrijven_toegang/${KLANT_B}`).set({ bedrijven: [BEDRIJF_A, BEDRIJF_B, 'Bestaat niet'] });
  assert.deepEqual((await roep('mijnBedrijven', {}, b)).result.bedrijven.map(x => x.id), [BEDRIJF_B]);
  assert.deepEqual((await roep('mijnBedrijven', {}, await inlogToken('vreemd@test.nl', true))).result.bedrijven, []);
});

test('mijnBedrijven: uren verdwijnt als het bedrijf geen uren gebruikt', async () => {
  await db.doc(`bedrijven/${BEDRIJF_A}/data/main`).update({ 'profiel.urenAan': false });
  const [een] = (await roep('mijnBedrijven', {}, await inlogToken(KLANT_A, true))).result.bedrijven;
  assert.deepEqual([een.modules, een.opdrachtgevers], [['dashboard', 'kassa', 'facturen', 'uploads'], []]);
});

test('account verwijderen: login en toegang weg, boekhouding en andere klant blijven gelijk', async () => {
  const t = await inlogToken(KLANT_A, true);
  await inlogToken(KLANT_B, true);
  const { kassiers, ...boekhouding } = await lees(`bedrijven/${BEDRIJF_A}/data/main`);
  const verkoop = await lees(`bedrijven/${BEDRIJF_A}/data/verkoop`);

  assert.deepEqual((await roep('verwijderMijnAccount', {}, t)).result, { verwijderd: true });
  assert.ok(await inlogFout(KLANT_A));
  for (const b of [BEDRIJF_A, BEDRIJF_B]) assert.deepEqual((await lees(`bedrijven/${b}/data/main`)).kassiers.map(k => k.email), [KLANT_B]);
  assert.deepEqual(await lees(`bedrijven/${BEDRIJF_A}/toegang/lijst`), { emails: [] });
  assert.equal(await lees(`bedrijven_toegang/${KLANT_A}`), undefined);
  const { op, naam, ...melding } = await lees(`accounts_verwijderd/${KLANT_A}`);
  assert.ok(op && naam);
  assert.deepEqual(melding, { email: KLANT_A, bedrijven: [BEDRIJF_A] });
  // De oude sessie werkt nog even door; toegang is er niet meer.
  assert.equal((await roep('bonnenLijst', { bedrijf: BEDRIJF_A }, t)).error.status, 'PERMISSION_DENIED');

  const { kassiers: _, ...na } = await lees(`bedrijven/${BEDRIJF_A}/data/main`);
  assert.deepEqual([na, await lees(`bedrijven/${BEDRIJF_A}/data/verkoop`)], [boekhouding, verkoop]);
  assert.equal(await inlogFout(KLANT_B), undefined);
  assert.deepEqual((await lees(`bedrijven/${BEDRIJF_B}/toegang/lijst`)).emails, [KLANT_B]);
});

test('account verwijderen: niet voor de boekhouder, en zonder bevestigd adres alleen de login', async () => {
  assert.equal((await roep('verwijderMijnAccount', {})).error.status, 'UNAUTHENTICATED');
  assert.equal((await roep('verwijderMijnAccount', {}, await inlogToken(EIGENAAR, true))).error.status, 'PERMISSION_DENIED');
  assert.equal(await inlogFout(EIGENAAR), undefined);

  assert.ok((await roep('verwijderMijnAccount', {}, await inlogToken(KLANT_A, false))).result);
  assert.ok(await inlogFout(KLANT_A));
  assert.deepEqual((await lees(`bedrijven/${BEDRIJF_A}/toegang/lijst`)).emails, [KLANT_A]);
});

test('account verwijderen: niet met een inlog van langer dan 5 minuten geleden', async () => {
  const [kop, inhoud, eind] = (await inlogToken(KLANT_A, true)).split('.');
  const oud = { ...JSON.parse(Buffer.from(inhoud, 'base64url')), auth_time: Math.floor(Date.now() / 1000) - 600 };
  const token = [kop, Buffer.from(JSON.stringify(oud)).toString('base64url'), eind].join('.'); // de emulator controleert geen handtekening
  assert.equal((await roep('verwijderMijnAccount', {}, token)).error.status, 'FAILED_PRECONDITION');
  assert.equal(await inlogFout(KLANT_A), undefined);
});

test('uren indienen lukt met precies het tarief dat mijnBedrijven geeft, ook bij een oude opdrachtgever', async () => {
  await db.doc(`bedrijven/${BEDRIJF_A}/data/main`).update({ 'profiel.opdrachtgevers': [
    { naam: 'Oud BV', tarief: '18,5' }, { naam: 'Lijst BV', tarieven: [{ bedrag: '20.5' }, { naam: 'Nacht', bedrag: 30 }] }, { naam: '' }] });
  const t = await inlogToken(KLANT_A, true);
  const [{ opdrachtgevers }] = (await roep('mijnBedrijven', {}, t)).result.bedrijven;
  assert.deepEqual(opdrachtgevers.map(o => o.naam), ['Oud BV', 'Lijst BV']);
  let n = 0;
  for (const o of opdrachtgevers) for (const [index, tarief] of o.tarieven.entries()) {
    const r = await roep('dienUrenIn', { bedrijf: BEDRIJF_A, id: `id_t${n++}`, datum: '2026-12-01', opdrachtgever: o.naam, tarief: { index, ...tarief }, aantal: 2 }, t);
    assert.equal(r.result?.ingave.tariefBedrag, tarief.bedrag, JSON.stringify(r));
  }
  assert.equal(n, 3);
});

test('klantlogin verwijderen: alleen door de eigenaar, en pas als de klant nergens meer toegang heeft', async () => {
  const eigenaar = await inlogToken(EIGENAAR, true), klant = await inlogToken(KLANT_A, true);
  const weg = (email, t = eigenaar) => roep('verwijderKlantLogin', { email }, t);
  assert.equal((await roep('verwijderKlantLogin', { email: KLANT_A })).error.status, 'PERMISSION_DENIED');
  assert.equal((await weg(KLANT_B, klant)).error.status, 'PERMISSION_DENIED');
  assert.equal((await weg(EIGENAAR)).error.status, 'PERMISSION_DENIED');
  assert.equal((await weg('a/b')).error.status, 'INVALID_ARGUMENT');
  assert.equal((await weg(KLANT_A)).error.status, 'FAILED_PRECONDITION');
  // Eigen lijst leeg, maar nog wel op een gastenlijst: ook dan niet.
  await db.doc(`bedrijven_toegang/${KLANT_A}`).set({ bedrijven: [] });
  assert.equal((await weg(KLANT_A)).error.status, 'FAILED_PRECONDITION');
  assert.equal(await inlogFout(KLANT_A), undefined);
  await db.doc(`bedrijven/${BEDRIJF_A}/toegang/lijst`).set({ emails: [] });
  assert.deepEqual((await weg(KLANT_A)).result, { verwijderd: true });
  assert.ok(await inlogFout(KLANT_A));
  assert.equal(await lees(`bedrijven_toegang/${KLANT_A}`), undefined);
  assert.deepEqual((await weg(KLANT_A)).result, { verwijderd: true }); // nog een keer mag
});
