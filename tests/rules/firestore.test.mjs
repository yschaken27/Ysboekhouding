// Automatische controle van firestore.rules in de emulator.
// Draaien: npm run test:rules   (vraagt Java)
//
// Gewone tests  = wat nu al goed beveiligd is en zo moet blijven.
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

// ---------- Een klant leest zijn bedrijf, en schrijft alleen via de Cloud Functions ----------
test('klant-app: bedrijf openen leest alle documenten (laadAlles)', async () => {
  const db = als(KLANT_A);
  for (const d of ['main', 'verkoop', 'inkoop', 'transacties', 'kassalijsten', 'uren', 'kassierboekingen']) {
    await assertSucceeds(db.doc(`bedrijven/${BEDRIJF_A}/data/${d}`).get());
  }
  await assertSucceeds(db.collection(`bedrijven/${BEDRIJF_A}/uploads`).get());
  await assertSucceeds(db.doc(`bedrijven/${BEDRIJF_A}/toegang/lijst`).get());
});
test('klant schrijft zelf niets, ook niet in zijn eigen bedrijf', async () => {
  const db = als(KLANT_A), pad = `bedrijven/${BEDRIJF_A}`;
  for (const d of ['uren', 'kassalijsten', 'verkoop', 'inkoop', 'transacties', 'kassierboekingen', 'nieuw']) {
    await assertFails(db.doc(`${pad}/data/${d}`).set({ items: [] }));
    await assertFails(db.doc(`${pad}/data/${d}`).delete());
  }
  await assertFails(db.doc(`${pad}/data/main`).update({ grootboek: [] }));
  await assertFails(db.doc(`${pad}/data/main`).update({ kassiers: [] }));
  await assertSucceeds(als(EIGENAAR).doc(`${pad}/uploads/bon1`).set({ naam: 'bon.jpg', status: 'nieuw' }));
  await assertFails(db.doc(`${pad}/uploads/bon1`).update({ status: 'verwerkt' }));
  await assertFails(db.doc(`${pad}/uploads/bon1`).delete());
  await assertFails(db.doc(`${pad}/uploads/bon2`).set({ naam: 'bon.jpg', status: 'nieuw' }));
});
test('eigenaar schrijft en verwijdert overal: opslaan, uren goedkeuren, bonstatus', async () => {
  const db = als(EIGENAAR), pad = `bedrijven/${BEDRIJF_A}`;
  for (const d of ['main', 'verkoop', 'inkoop', 'transacties', 'kassalijsten', 'uren']) await assertSucceeds(db.doc(`${pad}/data/${d}`).set({ items: [] }));
  await assertSucceeds(db.doc(`${pad}/uploads/bon1`).set({ status: 'nieuw' }));
  await assertSucceeds(db.doc(`${pad}/uploads/bon1`).update({ status: 'verwerkt' }));
  await assertSucceeds(db.doc(`${pad}/uploads/bon1`).delete());
  await assertSucceeds(db.doc(`${pad}/data/uren`).delete());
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

test('melding dat een account verwijderd is: alleen voor de eigenaar', async () => {
  const pad = `accounts_verwijderd/${KLANT_A}`;
  await assertSucceeds(als(EIGENAAR).doc(pad).set({ email: KLANT_A }));
  await assertSucceeds(als(EIGENAAR).collection('accounts_verwijderd').get());
  await assertFails(als(KLANT_A).doc(pad).get());
  await assertFails(als(KLANT_A).doc(pad).set({ email: KLANT_A }));
  await assertSucceeds(als(EIGENAAR).doc(pad).delete());
});

// ---------- Fase 1: gaat dicht ----------
test('zonder bevestigd e-mailadres geen toegang, ook niet voor de eigenaar', async () => {
  for (const wie of [KLANT_A, EIGENAAR]) {
    await assertFails(als(wie, false).doc(`bedrijven/${BEDRIJF_A}/data/main`).get());
    await assertFails(als(wie, false).doc(`bedrijven_toegang/${wie}`).get());
  }
});
