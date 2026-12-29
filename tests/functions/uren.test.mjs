// Test uren en sales indienen, wijzigen en intrekken. Draaien: npm run test:functions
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
const doc = naam => db.doc(`bedrijven/${BEDRIJF_A}/data/${naam}`);
const items = async () => (await doc('uren').get()).data().items;
const uren = { bedrijf: BEDRIJF_A, id: 'id_1_a', datum: '2026-12-01', opdrachtgever: 'Evenement BV', tarief: { index: 0, naam: 'Standaard', bedrag: 22.35 }, aantal: 8.5, notitie: ' avond ' };
const sales = { bedrijf: BEDRIJF_A, id: 'id_2_a', opdrachtgever: 'Flex BV', maand: '2026-11', bedrag: 2500, notitie: 'Promotievideo' };
const foutStatus = async (naam, data, token) => (await roep(naam, data, token)).error?.status;
const zetModules = async (...modules) => {
  const { kassiers } = (await doc('main').get()).data();
  await doc('main').update({ kassiers: kassiers.map(k => (k.email === KLANT_A ? { ...k, modules } : k)) });
};
const alles = ['dienUrenIn', 'wijzigUrenIn', 'dienSalesIn', 'trekUrenIn'];

beforeEach(async () => {
  await wisAccounts();
  await db.recursiveDelete(db.collection('bedrijven'));
  await vulTestdata(db);
});
after(() => deleteApp(app));

test('uren: de server bepaalt naam, tarief, bedrag en status; de rest blijft gelijk', async () => {
  const main = (await doc('main').get()).data();
  const t = await inlogToken(KLANT_A, true);
  const { ingave } = (await roep('dienUrenIn', { ...uren, bedrag: 1, tariefBedrag: 999, status: 'goedgekeurd', wie: 'Ander' }, t)).result;
  const { aangemaakt, ...rest } = ingave;
  assert.ok(!isNaN(Date.parse(aangemaakt)));
  assert.deepEqual(rest, {
    id: 'id_1_a', wie: 'Testklant', datum: '2026-12-01', opdrachtgever: 'Evenement BV', eenheid: 'uur',
    tariefLabel: 'Standaard', tariefBedrag: 22.35, uren: 8.5, bedrag: 189.98, notitie: 'avond', status: 'ingediend',
  });
  assert.deepEqual(await items(), [ingave]);
  assert.deepEqual((await doc('main').get()).data(), main);
});

test('tarieven: per dag, toeslag, flexibel en een gewijzigd tarief', async () => {
  const t = await inlogToken(KLANT_A, true);
  let n = 0;
  const dien = async extra => (await roep('dienUrenIn', { ...uren, id: 'id_9_' + n++, ...extra }, t));
  const kort = r => [r.result.ingave.eenheid, r.result.ingave.tariefLabel, r.result.ingave.tariefBedrag, r.result.ingave.bedrag];
  const dag = { opdrachtgever: 'Dagwerk BV', tarief: { index: 0, naam: '', bedrag: 200 }, aantal: 2 };
  const flex = bedrag => ({ opdrachtgever: 'Flex BV', tarief: { index: 0, naam: 'Standaard', bedrag }, aantal: 2 });
  assert.deepEqual(kort(await dien(dag)), ['dag', 'Gewerkte dagen', 200, 400]);
  const metToeslag = await dien({ toeslagPct: 150 });
  assert.deepEqual(kort(metToeslag), ['uur', 'Standaard + 50% toeslag', 33.53, 285.01]);
  assert.deepEqual([metToeslag.result.ingave.basisTarief, metToeslag.result.ingave.basisLabel, metToeslag.result.ingave.toeslagPct], [22.35, 'Standaard', 150]);
  assert.deepEqual(kort(await dien({ toeslagPct: 87.5 })).slice(1, 3), ['Standaard (87,5% tarief)', 19.56]);
  assert.deepEqual(kort(await dien(flex(31.5))), ['uur', 'Eigen tarief', 31.5, 63]);
  assert.deepEqual(kort(await dien(flex(25))), ['uur', 'Standaard', 25, 50]);
  for (const tarief of [{ index: 0, naam: 'Standaard', bedrag: 50 }, { index: 1, naam: 'Standaard', bedrag: 22.35 }, { index: 7 }, undefined]) {
    assert.equal((await dien({ tarief })).error?.status, 'FAILED_PRECONDITION', JSON.stringify(tarief));
  }
  assert.equal((await dien({ opdrachtgever: 'Onbekend' })).error?.status, 'FAILED_PRECONDITION');
});

test('opnieuw versturen geeft één ingave; tegelijk indienen verliest niets', async () => {
  const t = await inlogToken(KLANT_A, true);
  await Promise.all([1, 2, 3].map(() => roep('dienUrenIn', uren, t)));
  assert.equal((await items()).length, 1);
  await Promise.all(['b', 'c', 'd'].map(x => roep('dienUrenIn', { ...uren, id: 'id_1_' + x }, t)));
  assert.equal((await items()).length, 4);
});

test('wijzigen: rekent opnieuw, houdt indiener en status, en laat geen oude toeslag staan', async () => {
  const t = await inlogToken(KLANT_A, true);
  await roep('dienUrenIn', { ...uren, toeslagPct: 150 }, t);
  const [voor] = await items();
  const { ingave } = (await roep('wijzigUrenIn', { ...uren, aantal: 2 }, t)).result;
  assert.deepEqual([ingave.bedrag, ingave.tariefLabel, ingave.toeslagPct, ingave.aangemaakt, ingave.wie, ingave.status],
    [44.7, 'Standaard', undefined, voor.aangemaakt, 'Testklant', 'ingediend']);
  assert.deepEqual(await items(), [ingave]);
  assert.equal(await foutStatus('wijzigUrenIn', { ...uren, id: 'id_weg' }, t), 'FAILED_PRECONDITION');
});

test('beoordeelde uren kan de klant niet meer wijzigen of intrekken; open uren wel', async () => {
  const t = await inlogToken(KLANT_A, true);
  await roep('dienUrenIn', uren, t);
  const [u] = await items();
  for (const status of ['goedgekeurd', 'afgewezen']) {
    await doc('uren').set({ items: [{ ...u, status }] });
    assert.equal(await foutStatus('wijzigUrenIn', uren, t), 'FAILED_PRECONDITION');
    assert.equal(await foutStatus('trekUrenIn', uren, t), 'FAILED_PRECONDITION');
    assert.deepEqual(await items(), [{ ...u, status }]);
  }
  await doc('uren').set({ items: [u, { ...u, id: 'id_blijft' }] });
  assert.ok((await roep('trekUrenIn', uren, t)).result);
  assert.ok((await roep('trekUrenIn', uren, t)).result, 'tweede keer: al weg');
  assert.deepEqual((await items()).map(x => x.id), ['id_blijft']);
});

test('sales: vaste velden, dubbel geweigerd, na afwijzen of andere omschrijving mag het', async () => {
  await zetModules('sales');
  const t = await inlogToken(KLANT_A, true);
  const { aangemaakt, ...rest } = (await roep('dienSalesIn', { ...sales, status: 'goedgekeurd', wieEmail: 'x@test.nl' }, t)).result.ingave;
  assert.deepEqual(rest, {
    id: 'id_2_a', soort: 'sales', maand: '2026-11', datum: '2026-11-01', wie: 'Testklant', wieEmail: KLANT_A,
    opdrachtgever: 'Flex BV', bedrag: 2500, notitie: 'Promotievideo', status: 'ingediend',
  });
  assert.ok((await roep('dienSalesIn', sales, t)).result, 'zelfde verzoek opnieuw');
  assert.equal(await foutStatus('dienSalesIn', { ...sales, id: 'id_2_b', notitie: ' promotieVIDEO' }, t), 'FAILED_PRECONDITION');
  assert.ok((await roep('dienSalesIn', { ...sales, id: 'id_2_c', notitie: 'Sales' }, t)).result);
  await doc('uren').set({ items: [{ ...rest, status: 'afgewezen' }] });
  assert.ok((await roep('dienSalesIn', { ...sales, id: 'id_2_d' }, t)).result);
  await zetModules('uren');
  assert.equal(await foutStatus('wijzigUrenIn', { ...uren, id: 'id_2_d' }, t), 'FAILED_PRECONDITION', 'sales is geen uren');
  assert.ok((await roep('trekUrenIn', { ...sales, id: 'id_2_d' }, t)).result);
  assert.equal((await items()).length, 1);
});

test('alleen wat de eigenaar heeft aangezet: uren of sales', async () => {
  const t = await inlogToken(KLANT_A, true);
  await roep('dienUrenIn', uren, t);
  assert.equal(await foutStatus('dienSalesIn', sales, t), 'PERMISSION_DENIED', 'uren-gebruiker dient sales in');

  await zetModules('dashboard', 'sales');
  assert.equal(await foutStatus('dienUrenIn', { ...uren, id: 'id_1_b' }, t), 'PERMISSION_DENIED', 'sales-gebruiker dient uren in');
  assert.equal(await foutStatus('wijzigUrenIn', { ...uren, aantal: 2 }, t), 'PERMISSION_DENIED');
  assert.ok((await roep('dienSalesIn', sales, t)).result);
  assert.deepEqual((await items()).map(u => [u.id, u.soort]), [['id_1_a', undefined], ['id_2_a', 'sales']]);
  assert.ok((await roep('trekUrenIn', uren, t)).result, 'eigen open uren intrekken mag nog');

  await zetModules('uren');
  await doc('main').update({ 'profiel.urenAan': false });
  assert.equal(await foutStatus('dienUrenIn', { ...uren, id: 'id_1_c' }, t), 'PERMISSION_DENIED', 'uren uit voor het bedrijf');
  await doc('main').update({ kassiers: [] });
  for (const [naam, data] of [['dienUrenIn', { ...uren, id: 'id_1_d' }], ['dienSalesIn', { ...sales, id: 'id_2_e' }]]) {
    assert.equal(await foutStatus(naam, data, t), 'PERMISSION_DENIED', naam);
  }
  assert.deepEqual((await items()).map(u => u.id), ['id_2_a']);
});

test('zonder toegang en met ongeldige invoer gebeurt er niets', async () => {
  const a = await inlogToken(KLANT_A, true), b = await inlogToken(KLANT_B, true);
  for (const naam of alles) {
    const data = naam === 'dienSalesIn' ? sales : uren;
    assert.equal(await foutStatus(naam, data), 'UNAUTHENTICATED', naam);
    assert.equal(await foutStatus(naam, data, b), 'PERMISSION_DENIED', naam);
    assert.equal(await foutStatus(naam, undefined, a), 'INVALID_ARGUMENT', naam);
  }
  for (const f of [{ bedrijf: 'a/b' }, { id: "id_x');alert(1)//" }, { id: '' }, { datum: '2026-02-30' }, { aantal: 0 }, { aantal: '8' }, { aantal: 1001 },
    { toeslagPct: -5 }, { toeslagPct: 'x' }, { toeslagPct: 2000 }, { notitie: 'x'.repeat(1001) }]) {
    assert.equal(await foutStatus('dienUrenIn', { ...uren, ...f }, a), 'INVALID_ARGUMENT', JSON.stringify(f).slice(0, 60));
  }
  for (const f of [{ maand: '2026-13' }, { maand: '2026-1' }, { bedrag: 0 }, { bedrag: 0.001 }, { bedrag: -1 }, { bedrag: '5' }, { notitie: 'x'.repeat(501) }]) {
    assert.equal(await foutStatus('dienSalesIn', { ...sales, ...f }, a), 'INVALID_ARGUMENT', JSON.stringify(f).slice(0, 60));
  }
  assert.equal(await foutStatus('dienUrenIn', { ...uren, opdrachtgever: 'Flex BV', tarief: { index: 0, naam: 'Standaard', bedrag: 0 } }, a), 'INVALID_ARGUMENT');
  assert.deepEqual(await items(), []);
});
