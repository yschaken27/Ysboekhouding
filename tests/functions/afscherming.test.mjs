// Een klant probeert alles van een ander bedrijf: elke functie, elk document en elk bestand. Er mag niets lukken.
// Een nieuwe functie zonder regel in AANROEPEN laat de eerste test falen: zo kan er geen vergeten worden.
// Draaien: npm run test:functions
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8085';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { roep, inlogToken, wisAccounts } from './hulp.mjs';
import { KLANT_A, KLANT_B, BEDRIJF_A, BEDRIJF_B, vulTestdata } from '../rules/testdata.mjs';
const map = new URL('../../firebase/functions/', import.meta.url);
const require = createRequire(new URL('package.json', map));
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');

const BUCKET = 'demo-ys.appspot.com';
const app = initializeApp({ projectId: 'demo-ys', storageBucket: BUCKET });
const db = getFirestore();
const DOCS = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-ys/databases/(default)/documents`;
const BESTANDEN = `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${BUCKET}/o`;
const uur = { datum: '2026-12-01', opdrachtgever: 'Evenement BV', tarief: { index: 0, naam: 'Standaard', bedrag: 22.35 }, aantal: 8, notitie: '' };
const bon = { id: 'bon_id_geheim', naam: 'x.jpg', omschrijving: '', bestand: 'data:image/jpeg;base64,Zm90bw==' };

const AANROEPEN = {
  meldBetaling: { factuurId: 'f1' },
  trekBetaalmeldingIn: { factuurId: 'f1' },
  dienKassalijstIn: { datum: '2026-12-01', beginsaldo: 0, eindsaldo: 100, notities: '' },
  trekKassalijstIn: { id: 'k1' },
  dienUrenIn: { id: 'id_1', ...uur },
  wijzigUrenIn: { id: 'u1', ...uur },
  dienSalesIn: { id: 'id_2', maand: '2026-12', opdrachtgever: 'Evenement BV', notitie: 'x', bedrag: 10 },
  trekUrenIn: { id: 'u1' },
  dienBonIn: bon,
  bonnenLijst: {},
  haalBon: { id: 'bon_id_geheim' },
};
const ALLEEN_EIGENAAR = { maakAccount: { email: 'x@test.nl' }, uitnodigingscode: { email: KLANT_B }, accountStatus: { emails: [KLANT_B] } };
const OVER_JEZELF = ['mijnBedrijven', 'verwijderMijnAccount']; // nemen geen bedrijf aan; zie mijnaccount.test.mjs

const status = async (naam, data, token) => (await roep(naam, data, token)).error?.status ?? 'GELUKT';
// Alles van een bedrijf, om te vergelijken voor en na.
async function inhoud(bedrijf) {
  const uit = {};
  for (const m of await db.doc(`bedrijven/${bedrijf}`).listCollections())
    for (const d of (await m.get()).docs) if (d.ref.path !== `bedrijven/${bedrijf}/overzicht/ingaves`) uit[d.ref.path] = d.data(); // die werkt de server zelf bij
  return uit;
}

beforeEach(async () => {
  await wisAccounts();
  await db.recursiveDelete(db.collection('bedrijven'));
  await vulTestdata(db);
  for (const b of [BEDRIJF_A, BEDRIJF_B]) {
    const klant = b === BEDRIJF_A ? KLANT_A : KLANT_B;
    await Promise.all([
      db.doc(`bedrijven/${b}/overzicht/actueel`).set({ omzet: 1 }),
      db.doc(`bedrijven/${b}/overzicht/facturen-2026`).set({ facturen: [] }),
      db.doc(`bedrijven/${b}/betaalmeldingen/f1`).set({ factuurId: 'f1', status: 'gemeld', doorEmail: klant }),
      db.doc(`bedrijven/${b}/kassa_ingediend/k1`).set({ id: 'k1', datum: '2026-12-02', beginsaldo: 0, eindsaldo: 5, doorEmail: klant }),
      db.doc(`bedrijven/${b}/data/inkoop`).set({ items: [] }),
      db.doc(`bedrijven/${b}/data/transacties`).set({ items: [] }),
      db.doc(`bedrijven/${b}/uploads/bon_id_geheim`).set({ id: 'bon_id_geheim', naam: 'x.jpg', type: 'image/jpeg', status: 'nieuw', bestandPad: `${b}/bonnen/bon_id_geheim` }),
      getStorage().bucket().file(`${b}/bonnen/bon_id_geheim`).save('geheim'),
    ]);
  }
});
after(() => deleteApp(app));

test('elke functie staat in deze lijst', () => {
  const bron = readdirSync(map).filter(f => f.endsWith('.js')).map(f => readFileSync(new URL(f, map), 'utf8')).join('\n');
  const echt = [...bron.matchAll(/^exports\.(\w+) = onCall\(/gm)].map(m => m[1]).sort();
  assert.deepEqual(echt, [...Object.keys(AANROEPEN), ...Object.keys(ALLEEN_EIGENAAR), ...OVER_JEZELF].sort());
});

test('geen enkele functie werkt op het bedrijf van een ander', async () => {
  const a = await inlogToken(KLANT_A, true);
  const voor = await inhoud(BEDRIJF_B);
  for (const [naam, data] of Object.entries(AANROEPEN)) {
    assert.equal(await status(naam, { bedrijf: BEDRIJF_B, ...data }, a), 'PERMISSION_DENIED', naam);
    assert.equal(await status(naam, { bedrijf: BEDRIJF_B, ...data }), 'UNAUTHENTICATED', `${naam} zonder inlog`);
    await Promise.all([`${BEDRIJF_A}/../${BEDRIJF_B}`, `${BEDRIJF_B}/data`, '..', '', null, { x: 1 }, [BEDRIJF_B]].map(async pad =>
      assert.equal(await status(naam, { bedrijf: pad, ...data }, a), 'INVALID_ARGUMENT', `${naam} ${JSON.stringify(pad)}`)));
  }
  for (const [naam, data] of Object.entries(ALLEEN_EIGENAAR)) assert.equal(await status(naam, data, a), 'PERMISSION_DENIED', naam);
  assert.deepEqual(await inhoud(BEDRIJF_B), voor);
});

test('toegang ingetrokken: meteen dicht, ook met een inlog die nog geldig is', async () => {
  const a = await inlogToken(KLANT_A, true);
  assert.equal(await status('bonnenLijst', { bedrijf: BEDRIJF_A }, a), 'GELUKT');
  await db.doc(`bedrijven/${BEDRIJF_A}/toegang/lijst`).set({ emails: [] });
  await db.doc(`bedrijven_toegang/${KLANT_A}`).set({ bedrijven: [] });
  const voor = await inhoud(BEDRIJF_A);
  for (const [naam, data] of Object.entries(AANROEPEN)) assert.equal(await status(naam, { bedrijf: BEDRIJF_A, ...data }, a), 'PERMISSION_DENIED', naam);
  assert.deepEqual((await roep('mijnBedrijven', {}, a)).result?.bedrijven, []);
  assert.equal((await fetch(`${DOCS}/bedrijven/${BEDRIJF_A}/overzicht/actueel`, { headers: { authorization: `Bearer ${a}` } })).status, 403);
  assert.deepEqual(await inhoud(BEDRIJF_A), voor);
});

test('rechtstreeks in de database en bij de bestanden: niets van een ander te lezen of te wijzigen', async () => {
  const a = await inlogToken(KLANT_A, true);
  const roepDoc = async (method, pad, body) => (await fetch(`${DOCS}/${pad}`, { method, headers: { authorization: `Bearer ${a}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).status;
  assert.equal(await roepDoc('GET', `bedrijven/${BEDRIJF_A}/overzicht/actueel`), 200, 'het eigen bedrijf werkt wel');
  const voor = await inhoud(BEDRIJF_B);
  for (const pad of [`bedrijven/${BEDRIJF_B}`, `bedrijven_toegang/${KLANT_B}`, ...Object.keys(voor)]) {
    assert.equal(await roepDoc('GET', pad), 403, `lezen ${pad}`);
    assert.equal(await roepDoc('PATCH', pad, { fields: { x: { stringValue: 'gewijzigd' } } }), 403, `wijzigen ${pad}`);
    assert.equal(await roepDoc('DELETE', pad), 403, `verwijderen ${pad}`);
  }
  for (const m of new Set(Object.keys(voor).map(p => p.split('/').slice(0, 3).join('/')))) assert.equal(await roepDoc('GET', m), 403, `lijst ${m}`);
  assert.equal(await roepDoc('GET', 'bedrijven'), 403, 'lijst van alle bedrijven');
  for (const groep of ['data', 'overzicht', 'uploads', 'kassa_ingediend', 'betaalmeldingen', 'toegang'])
    assert.equal(await roepDoc('POST', '../documents:runQuery', { structuredQuery: { from: [{ collectionId: groep, allDescendants: true }] } }), 403, `zoeken in alle ${groep}`);
  // Het eigen overzicht en de eigen meldingen zijn alleen om te lezen.
  for (const pad of ['overzicht/actueel', 'overzicht/facturen-2026', 'betaalmeldingen/f1', 'kassa_ingediend/k1', 'toegang/lijst'])
    assert.equal(await roepDoc('PATCH', `bedrijven/${BEDRIJF_A}/${pad}`, { fields: {} }), 403, `eigen ${pad} wijzigen`);
  for (const b of [BEDRIJF_A, BEDRIJF_B]) {
    const r = await fetch(`${BESTANDEN}/${encodeURIComponent(`${b}/bonnen/bon_id_geheim`)}?alt=media`, { headers: { authorization: `Firebase ${a}` } });
    assert.equal(r.status, 403, `bestand van ${b} rechtstreeks`);
  }
  assert.deepEqual(await inhoud(BEDRIJF_B), voor);
});
