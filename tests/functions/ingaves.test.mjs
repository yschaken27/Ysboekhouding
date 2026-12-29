// Test de totalen in overzicht/ingaves. Draaien: npm run test:functions
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8085';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { BEDRIJF_A, BEDRIJF_B, vulTestdata } from '../rules/testdata.mjs';
const require = createRequire(new URL('../../firebase/functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const app = initializeApp({ projectId: 'demo-ys' });
const db = getFirestore();
const doc = (pad, bedrijf = BEDRIJF_A) => db.doc(`bedrijven/${bedrijf}/${pad}`);
const ingaves = async bedrijf => (await doc('overzicht/ingaves', bedrijf).get()).data();

// De server telt na elke wijziging, even later: wachten tot het klopt.
async function wachtTot(klopt, bedrijf) {
  let stand;
  for (let i = 0; i < 80; i++) {
    stand = await ingaves(bedrijf);
    if (klopt(stand)) return stand;
    await new Promise(r => setTimeout(r, 150));
  }
  assert.fail('niet bijgewerkt: ' + JSON.stringify(stand));
}
const uur = (id, datum, uren, bedrag, status, extra) => ({ id, datum, uren, bedrag, status, eenheid: 'uur', ...extra });

beforeEach(async () => {
  await db.recursiveDelete(db.collection('bedrijven'));
  await vulTestdata(db);
  await doc('data/main').set({ profiel: { btwStandaard: '9' } }, { merge: true });
});
after(() => deleteApp(app));

test('uren per maand en per jaar, zonder afgewezen uren en sales', async () => {
  await doc('data/uren').set({ items: [
    uur('a', '2031-05-01', 8, 200, 'ingediend'), uur('b', '2031-05-02', 7.5, 187.5, 'goedgekeurd'),
    uur('c', '2031-05-03', 10, 999, 'afgewezen'), uur('d', '2031-06-01', 2, 500, 'goedgekeurd', { eenheid: 'dag' }),
    uur('e', '2031-05-01', 0, 5000, 'ingediend', { soort: 'sales' }), uur('f', '', 5, 5, 'ingediend'),
  ] });
  const { uren } = await wachtTot(s => s?.uren['2031']?.excl === 887.5);
  assert.deepEqual(uren['2031-05'], { uren: 15.5, dagen: 0, excl: 387.5, btw: 81.38, incl: 468.88, ingediend: 1, goedgekeurd: 1, afgewezen: 1 });
  assert.deepEqual(uren['2031'], { uren: 15.5, dagen: 2, excl: 887.5, btw: 186.38, incl: 1073.88, ingediend: 1, goedgekeurd: 2, afgewezen: 1 });

  await doc('data/main').set({ profiel: { urenZonderBtw: true } }, { merge: true });
  const zonder = await wachtTot(s => s?.uren['2031']?.btw === 0);
  assert.equal(zonder.uren['2031'].incl, 887.5);
});

test('sales die nog wachten: alleen de open ingaves, per maand en per jaar', async () => {
  const sales = (id, maand, bedrag, status) => ({ id, soort: 'sales', maand, datum: maand + '-01', bedrag, status });
  await doc('data/uren').set({ items: [
    sales('a', '2031-05', 1250.5, 'ingediend'), sales('b', '2031-05', 100.25, 'ingediend'), sales('c', '2031-06', 50, 'ingediend'),
    sales('d', '2031-06', 900, 'goedgekeurd'), sales('e', '2031-07', 900, 'afgewezen'), uur('u', '2031-05-01', 1, 20, 'ingediend'),
  ] });
  const { salesOpen } = await wachtTot(s => s?.salesOpen?.['2031']);
  assert.deepEqual(salesOpen, { 2031: { aantal: 3, excl: 1400.75 }, '2031-05': { aantal: 2, excl: 1350.75 }, '2031-06': { aantal: 1, excl: 50 } });
});

test('open kassalijsten: bedrag met btw, en weg zodra hij verwerkt is', async () => {
  const lijst = { id: 'k1', datum: '2031-05-04', beginsaldo: 100, eindsaldo: 318 };
  await doc('data/kassalijsten').set({ items: [{ datum: '2030-01-01', status: 'open', totaalOmzet: 10 }] }); // oud: zonder id
  assert.equal((await wachtTot(x => x?.kassaOpen['2030']))?.kassaOpen['2030'].excl, 10);
  await doc('data/kassalijsten').set({ items: [] });
  await doc('kassa_ingediend/k1').set(lijst);
  const s = await wachtTot(x => x?.kassaLijsten.length === 1 && x.kassaLijsten[0].id === 'k1'); // niet nog de oude lijst
  assert.deepEqual(s.kassaLijsten[0], { id: 'k1', datum: '2031-05-04', excl: 200, btw: 18, incl: 218, btwTarief: 9 });
  assert.deepEqual(s.kassaOpen, { 2031: { aantal: 1, excl: 200, btw: 18, incl: 218 }, '2031-05': { aantal: 1, excl: 200, btw: 18, incl: 218 } });

  await doc('data/kassalijsten').set({ items: [{ ...lijst, status: 'goedgekeurd', totaalOmzet: 200 }] });
  assert.deepEqual((await wachtTot(x => x?.kassaLijsten.length === 0)).kassaOpen, {});
});

test('veel wijzigingen achter elkaar: de laatste stand wint, en een ander bedrijf blijft gelijk', async () => {
  const items = [];
  for (let i = 1; i <= 15; i++) {
    items.push(uur('n' + i, '2031-07-01', 1, 10, 'ingediend'));
    await doc('data/uren').set({ items });
  }
  await wachtTot(s => s?.uren['2031-07']?.uren === 15);
  await new Promise(r => setTimeout(r, 1500)); // geen oudere telling er nog overheen
  assert.equal((await ingaves()).uren['2031-07'].uren, 15);
  assert.equal((await ingaves(BEDRIJF_B))?.uren['2031-07'], undefined);
});

test('verwijderd bedrijf: ook de telling verdwijnt', async () => {
  await doc('data/uren').set({ items: [uur('a', '2031-05-01', 8, 200, 'ingediend')] });
  await wachtTot(s => s?.uren['2031']);
  await doc('data/uren').delete();
  await doc('data/main').delete();
  await wachtTot(s => s === undefined);
  await new Promise(r => setTimeout(r, 1500));
  assert.equal(await ingaves(), undefined);
});
