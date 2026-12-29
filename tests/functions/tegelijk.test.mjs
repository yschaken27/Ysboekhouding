// Vijf klanten van twee bedrijven sturen op hetzelfde moment van alles in. Niets mag kwijtraken, dubbel komen of bij het
// verkeerde bedrijf belanden, ook niet in Storage. Draaien: npm run test:functions
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8085';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { roep, inlogToken, wisAccounts } from './hulp.mjs';
import { KLANT_A, KLANT_B, BEDRIJF_A, BEDRIJF_B, vulTestdata } from '../rules/testdata.mjs';
const require = createRequire(new URL('../../firebase/functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');

const app = initializeApp({ projectId: 'demo-ys', storageBucket: 'demo-ys.appspot.com' });
const db = getFirestore();
const bucket = getStorage().bucket();
const data = (b, d) => db.doc(`bedrijven/${b}/data/${d}`);
const KLANTEN = [[KLANT_A, BEDRIJF_A], ['a2@test.nl', BEDRIJF_A], ['a3@test.nl', BEDRIJF_A], [KLANT_B, BEDRIJF_B], ['b2@test.nl', BEDRIJF_B]];
let klanten;

const goed = r => { assert.ok(r.result, JSON.stringify(r)); return r.result; };
const opdrachtgever = 'Evenement BV';
const stuurBon = (k, id, inhoud) => roep('dienBonIn', { bedrijf: k.bedrijf, id, naam: 'bon.jpg', omschrijving: inhoud, bestand: 'data:image/jpeg;base64,' + Buffer.from(inhoud).toString('base64') }, k.token);
const stuurUren = (k, id, aantal) => roep('dienUrenIn', { bedrijf: k.bedrijf, id, datum: '2026-12-01', opdrachtgever, tarief: { index: 0, naam: 'Standaard', bedrag: 22.35 }, aantal, notitie: '' }, k.token);
const stuurKassa = (k, eindsaldo) => roep('dienKassalijstIn', { bedrijf: k.bedrijf, datum: '2026-12-01', beginsaldo: 0, eindsaldo, notities: '' }, k.token);

beforeEach(async () => {
  await wisAccounts();
  await db.recursiveDelete(db.collection('bedrijven'));
  await bucket.deleteFiles({ force: true });
  await vulTestdata(db);
  for (const b of [BEDRIJF_A, BEDRIJF_B]) {
    const emails = KLANTEN.filter(k => k[1] === b).map(k => k[0]);
    await db.doc(`bedrijven/${b}/toegang/lijst`).set({ emails });
    await data(b, 'main').update({ kassiers: emails.map(email => ({ id: email, email, naam: email, modules: ['kassa', 'uploads', 'uren'] })) });
  }
  klanten = await Promise.all(KLANTEN.map(async ([email, bedrijf], nr) => ({ nr, email, bedrijf, token: await inlogToken(email, true) })));
});
after(() => deleteApp(app));

test('bonnen: elk bestand één keer, met de juiste inhoud, in de map van het juiste bedrijf', async () => {
  // Ook met hetzelfde nummer bij elk bedrijf, en elke bon twee keer tegelijk verstuurd (slecht internet).
  const zendingen = klanten.flatMap(k => [1, 2, 3].map(n => ({ k, id: `bon_id_${k.nr}_${n}`, inhoud: `bon ${n} van ${k.email}` })));
  for (const k of [klanten[0], klanten[3]]) zendingen.push({ k, id: 'bon_id_zelfde', inhoud: `zelfde nummer van ${k.email}` });
  (await Promise.all([...zendingen, ...zendingen].map(z => stuurBon(z.k, z.id, z.inhoud)))).forEach(goed);

  const [bestanden] = await bucket.getFiles();
  assert.deepEqual(bestanden.map(f => f.name).sort(), zendingen.map(z => `${z.k.bedrijf}/bonnen/${z.id}`).sort());
  for (const z of zendingen) {
    assert.equal((await bucket.file(`${z.k.bedrijf}/bonnen/${z.id}`).download())[0].toString(), z.inhoud);
    const bon = (await db.doc(`bedrijven/${z.k.bedrijf}/uploads/${z.id}`).get()).data();
    assert.deepEqual([bon.omschrijving, bon.uploadedBy, bon.status], [z.inhoud, z.k.email, 'nieuw']);
  }
  for (const k of klanten) {
    const eigen = zendingen.filter(z => z.k.bedrijf === k.bedrijf).map(z => z.id).sort();
    assert.deepEqual(goed(await roep('bonnenLijst', { bedrijf: k.bedrijf }, k.token)).bonnen.map(b => b.id).sort(), eigen);
  }
  // Zelfde nummer, ander bedrijf: ieder krijgt zijn eigen bestand.
  for (const k of [klanten[0], klanten[3]]) {
    const { bestand } = goed(await roep('haalBon', { bedrijf: k.bedrijf, id: 'bon_id_zelfde' }, k.token));
    assert.equal(Buffer.from(bestand.split(',')[1], 'base64').toString(), `zelfde nummer van ${k.email}`);
  }
});

test('uren, kassalijsten en bonnen door elkaar, terwijl de boekhouder goedkeurt en opslaat', async () => {
  const eerste = klanten.map(k => `id_eerst_${k.nr}`);
  (await Promise.all(klanten.map(k => stuurUren(k, eerste[k.nr], 1)))).forEach(goed);
  // Zoals de website het doet: uren in een transactie (_urenTransactie), de rest als heel document (slaAllesOp).
  const keurGoed = k => db.runTransaction(async tx => {
    const { items } = (await tx.get(data(k.bedrijf, 'uren'))).data();
    tx.set(data(k.bedrijf, 'uren'), { items: items.map(u => (u.id === eerste[k.nr] ? { ...u, status: 'goedgekeurd' } : u)) });
  });
  const bewaar = async b => {
    for (let n = 1; n <= 3; n++) await Promise.all([
      data(b, 'verkoop').set({ items: [{ id: 'f1', versie: n }] }), data(b, 'kassalijsten').set({ items: [] }), data(b, 'main').update({ opgeslagen: FieldValue.increment(1) }),
    ]);
  };
  const [ingediend] = await Promise.all([
    Promise.all(klanten.flatMap(k => [stuurUren(k, `id_nieuw_${k.nr}`, k.nr + 2), stuurKassa(k, 100 + k.nr), stuurBon(k, `bon_id_${k.nr}`, `bon ${k.nr}`)])),
    ...klanten.map(keurGoed), bewaar(BEDRIJF_A), bewaar(BEDRIJF_B),
  ]);
  ingediend.forEach(goed);
  for (const b of [BEDRIJF_A, BEDRIJF_B]) {
    const eigen = klanten.filter(k => k.bedrijf === b);
    const { items } = (await data(b, 'uren').get()).data();
    assert.deepEqual(items.map(u => [u.id, u.wie, u.uren, u.status]).sort(), eigen.flatMap(k => [[eerste[k.nr], k.email, 1, 'goedgekeurd'], [`id_nieuw_${k.nr}`, k.email, k.nr + 2, 'ingediend']]).sort());
    const kassa = (await db.collection(`bedrijven/${b}/kassa_ingediend`).get()).docs.map(d => d.data());
    assert.deepEqual(kassa.map(l => [l.eindsaldo, l.doorEmail]).sort(), eigen.map(k => [100 + k.nr, k.email]).sort());
    assert.equal((await db.collection(`bedrijven/${b}/uploads`).get()).size, eigen.length);
    assert.deepEqual((await data(b, 'verkoop').get()).data().items, [{ id: 'f1', versie: 3 }]);
    assert.equal((await data(b, 'main').get()).data().opgeslagen, 3);
  }
});

test('goedkeuren en intrekken op hetzelfde moment: een van de twee wint, nooit half', async () => {
  const k = klanten[0];
  for (let n = 0; n < 6; n++) {
    const id = `id_race_${n}`;
    goed(await stuurUren(k, id, 2));
    const [terug] = await Promise.all([
      roep('trekUrenIn', { bedrijf: k.bedrijf, id }, k.token),
      db.runTransaction(async tx => {
        const { items } = (await tx.get(data(k.bedrijf, 'uren'))).data();
        const u = items.find(i => i.id === id);
        if (u) { u.status = 'goedgekeurd'; tx.set(data(k.bedrijf, 'uren'), { items }); }
      }),
    ]);
    const over = (await data(k.bedrijf, 'uren').get()).data().items.find(u => u.id === id);
    if (terug.result) assert.equal(over, undefined, 'ingetrokken is weg');
    else assert.deepEqual([terug.error.status, over?.status], ['FAILED_PRECONDITION', 'goedgekeurd']);
  }
});
