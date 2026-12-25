// Automatische controle van firestore.rules in de emulator.
// Draaien: npm run test:rules   (vraagt Java)
//
// Gewone tests  = wat nu al goed beveiligd is en zo moet blijven.
// "todo"-tests  = wat in fase 1 van docs/app-roadmap.md dichtgaat. Ze falen nu
//                 nog, maar tellen niet als fout. Zet na de fix `todo` weg.
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { EIGENAAR, KLANT_A, KLANT_B, BEDRIJF_A, BEDRIJF_B, vulTestdata } from './testdata.mjs';

let env;
const als = (email, geverifieerd = true) =>
  env.authenticatedContext(email, { email, email_verified: geverifieerd }).firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-ys',
    firestore: { rules: readFileSync(process.env.RULES_FILE || new URL('../../firebase/firestore.rules', import.meta.url), 'utf8') },
  });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(ctx => vulTestdata(ctx.firestore()));
});

// ---------- Moet zo blijven ----------
test('niet ingelogd: kan geen bedrijfsdata lezen', async () => {
  await assertFails(env.unauthenticatedContext().firestore().doc(`bedrijven/${BEDRIJF_A}/data/main`).get());
});
test('klant leest zijn eigen bedrijf', async () => {
  await assertSucceeds(als(KLANT_A).doc(`bedrijven/${BEDRIJF_A}/data/main`).get());
});
test('klant kan een ander bedrijf niet lezen', async () => {
  await assertFails(als(KLANT_A).doc(`bedrijven/${BEDRIJF_B}/data/main`).get());
  await assertFails(als(KLANT_A).doc(`bedrijven/${BEDRIJF_B}/data/verkoop`).get());
});
test('klant ziet alleen zijn eigen bedrijvenlijst', async () => {
  await assertSucceeds(als(KLANT_A).doc(`bedrijven_toegang/${KLANT_A}`).get());
  await assertFails(als(KLANT_A).doc(`bedrijven_toegang/${KLANT_B}`).get());
});
test('klant kan zichzelf geen toegang tot een ander bedrijf geven', async () => {
  await assertFails(als(KLANT_A).doc(`bedrijven/${BEDRIJF_B}/toegang/lijst`).set({ emails: [KLANT_A] }));
  await assertFails(als(KLANT_A).doc(`bedrijven_toegang/${KLANT_A}`).set({ bedrijven: [BEDRIJF_A, BEDRIJF_B] }));
});
test('klant kan geen anderen toegang tot zijn eigen bedrijf geven', async () => {
  await assertFails(als(KLANT_A).doc(`bedrijven/${BEDRIJF_A}/toegang/lijst`).set({ emails: [KLANT_A, 'vreemde@test.nl'] }));
});
test('klant kan het bedrijfsprofiel niet wijzigen', async () => {
  await assertFails(als(KLANT_A).doc(`bedrijven/${BEDRIJF_A}/data/main`).update({ 'profiel.naam': 'Gehackt' }));
});
test('klant kan niets verwijderen', async () => {
  await assertFails(als(KLANT_A).doc(`bedrijven/${BEDRIJF_A}/data/verkoop`).delete());
});
test('klant kan niet in een ander bedrijf schrijven', async () => {
  await assertFails(als(KLANT_A).doc(`bedrijven/${BEDRIJF_B}/data/uren`).set({ items: [] }));
});
test('eigenaar mag alles lezen en schrijven', async () => {
  await assertSucceeds(als(EIGENAAR).doc(`bedrijven/${BEDRIJF_B}/data/main`).get());
  await assertSucceeds(als(EIGENAAR).doc(`bedrijven/${BEDRIJF_B}/data/main`).update({ 'profiel.naam': 'Nieuw' }));
});

// ---------- Wat de klant-app NU doet moet blijven werken ----------
// (In fase 1 verhuizen betaling melden en kassalijsten naar Cloud Functions;
//  dan worden die twee tests hieronder omgedraaid, samen met de todo's.)
test('klant-app: bedrijf openen leest alle documenten (laadAlles)', async () => {
  const db = als(KLANT_A);
  for (const d of ['main', 'verkoop', 'inkoop', 'transacties', 'kassalijsten', 'uren', 'kassierboekingen']) {
    await assertSucceeds(db.doc(`bedrijven/${BEDRIJF_A}/data/${d}`).get());
  }
  await assertSucceeds(db.collection(`bedrijven/${BEDRIJF_A}/uploads`).get());
  await assertSucceeds(db.doc(`bedrijven/${BEDRIJF_A}/toegang/lijst`).get());
});
test('klant-app: uren/sales indienen', async () => {
  await assertSucceeds(als(KLANT_A).doc(`bedrijven/${BEDRIJF_A}/data/uren`).set({ items: [{ id: 'u1', uren: 8 }] }));
});
test('klant-app: kassalijst indienen', async () => {
  await assertSucceeds(als(KLANT_A).doc(`bedrijven/${BEDRIJF_A}/data/kassalijsten`).set({ items: [{ id: 'k1' }] }));
});
test('klant-app: bon uploaden', async () => {
  await assertSucceeds(als(KLANT_A).doc(`bedrijven/${BEDRIJF_A}/uploads/bon1`).set({ naam: 'bon.jpg', status: 'nieuw' }));
});
test('klant-app: betaling melden (verkoop + logboek + alleen grootboek in main)', async () => {
  const db = als(KLANT_A);
  await assertSucceeds(db.doc(`bedrijven/${BEDRIJF_A}/data/verkoop`).set({ items: [{ id: 'f1', status: 'betaald' }] }));
  await assertSucceeds(db.doc(`bedrijven/${BEDRIJF_A}/data/kassierboekingen`).set({ items: [{ factuurId: 'f1' }] }));
  await assertSucceeds(db.doc(`bedrijven/${BEDRIJF_A}/data/main`).update({ grootboek: [] }));
});

for (const map of ['betaalmeldingen', 'kassa_ingediend', 'overzicht']) test(map + ': klant leest die van zijn eigen bedrijf en schrijft niet zelf; eigenaar wel', async () => {
  const pad = b => `bedrijven/${b}/${map}/f1`;
  await assertSucceeds(als(EIGENAAR).doc(pad(BEDRIJF_A)).set({ status: 'open' }));
  await assertSucceeds(als(KLANT_A).collection(`bedrijven/${BEDRIJF_A}/${map}`).get());
  await assertFails(als(KLANT_A).doc(pad(BEDRIJF_B)).get());
  await assertFails(als(KLANT_A).doc(pad(BEDRIJF_A)).set({ status: 'open' }));
  await assertFails(als(KLANT_A).doc(pad(BEDRIJF_A)).delete());
  await assertSucceeds(als(EIGENAAR).doc(pad(BEDRIJF_A)).delete());
});

// ---------- Fase 1: gaat dicht ----------
test('fase 1: zonder geverifieerd e-mailadres geen toegang', { todo: true }, async () => {
  await assertFails(als(KLANT_A, false).doc(`bedrijven/${BEDRIJF_A}/data/main`).get());
});
test('fase 1: klant schrijft facturen niet rechtstreeks (via Cloud Function)', { todo: true }, async () => {
  await assertFails(als(KLANT_A).doc(`bedrijven/${BEDRIJF_A}/data/verkoop`).set({ items: [] }));
});
test('fase 1: klant schrijft het grootboek niet rechtstreeks', { todo: true }, async () => {
  await assertFails(als(KLANT_A).doc(`bedrijven/${BEDRIJF_A}/data/main`).update({ grootboek: [] }));
});
test('fase 1: klant schrijft kassalijsten niet rechtstreeks', { todo: true }, async () => {
  await assertFails(als(KLANT_A).doc(`bedrijven/${BEDRIJF_A}/data/kassalijsten`).set({ items: [] }));
});
