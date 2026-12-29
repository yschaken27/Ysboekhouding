// Zet een bedrijf met een jaar aan verzonnen cijfers in de lokale emulator, om te zien hoe alles er gevuld uitziet.
// Eerst npm run emulator en npm run emulator:seed, dan npm run emulator:voorbeeld. Raakt nooit de echte database.
// Account: klant.voorbeeld@test.nl, wachtwoord zoals in seed.mjs. Open het bedrijf daarna één keer als eigenaar op de
// testwebsite: die zet dan de cijfers voor de telefoon-app klaar (overzicht.js).
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { inlogToken, roep } from '../functions/hulp.mjs';
const require = createRequire(new URL('../../firebase/functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { regelBedrag, btwOver, urenBedrag } = require('./rekenregels');

initializeApp({ projectId: 'demo-ys' });
const db = getFirestore();
const B = 'VoorbeeldBedrijf', EMAIL = 'klant.voorbeeld@test.nl', NAAM = 'Sam Voorbeeld';
const nu = new Date(), jaar = nu.getFullYear(), dezeMaand = nu.getMonth() + 1;
const dag = (j, m, d) => `${j}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const vandaag = dag(jaar, dezeMaand, nu.getDate());
const maandLater = datum => { const d = new Date(datum + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 30); return d.toISOString().slice(0, 10); };

// Dezelfde rekeningen als een nieuw bedrijf in de app krijgt.
const state = readFileSync(new URL('../../src/js/basis/state.js', import.meta.url), 'utf8');
const grootboek = new Function('return ' + /const DEFAULT_GB = (\[[\s\S]*?\n\]);/.exec(state)[1])();
const rek = nummer => grootboek.find(g => g.nummer === nummer);
const boek = (nummer, bedrag) => { rek(nummer).saldo += bedrag; };

function factuur(type, { nummer, datum, klant, regels, betaald }) {
  const verkoop = type === 'verkoop';
  const lijst = regels.map(([omschrijving, aantal, prijs, rekening, btw = 21]) => ({ omschrijving, aantal, prijs, gbId: rek(rekening).id, btw: String(btw) }));
  const totaalExcl = lijst.reduce((a, r) => a + regelBedrag(r), 0);
  const btwBedrag = lijst.reduce((a, r) => a + btwOver(regelBedrag(r), Number(r.btw)), 0);
  const totaalIncl = totaalExcl + btwBedrag;
  boek(verkoop ? '1300' : '2100', totaalIncl);
  lijst.forEach((r, i) => boek(regels[i][3], regelBedrag(r)));
  boek(verkoop ? '1510' : '1500', btwBedrag);
  const f = { id: `vb_${nummer.toLowerCase().replaceAll('-', '_')}`, _type: type, nummer, datum, vervaldatum: maandLater(datum), klant,
    adres: 'Voorbeeldstraat 1, 1234 AB Voorbeeldstad', kvk: '', btwnr: '', notities: '', status: verkoop ? 'verstuurd' : 'ontvangen', regels: lijst, totaalExcl, btwBedrag, totaalIncl, bijlagenMeta: [] };
  if (betaald) {
    boek('1100', verkoop ? totaalIncl : -totaalIncl);
    boek(verkoop ? '1300' : '2100', -totaalIncl);
    Object.assign(f, { status: 'betaald', handmatigBetaald: true, betaaldOp: maandLater(datum), betaaldGbId: rek('1100').id });
  }
  return f;
}

// Per maand twee verkoopfacturen en vaste kosten; de laatste facturen staan nog open. Vorig jaar alleen het laatste kwartaal.
const maanden = [[jaar - 1, 10], [jaar - 1, 11], [jaar - 1, 12], ...Array.from({ length: dezeMaand }, (_, i) => [jaar, i + 1])];
const klanten = ['Evenement BV', 'Festival Noord BV', 'Hotel De Haven', 'Bouwbedrijf Janssen'];
const drukte = [96, 88, 104, 120, 136, 160, 168, 152, 128, 112, 100, 144];
const verkoop = [], inkoop = [], teller = {};
const nummer = (reeks, j) => `${reeks}-${j}-${String(teller[reeks + j] = (teller[reeks + j] || 0) + 1).padStart(3, '0')}`;
for (const [i, [j, m]] of maanden.entries()) {
  const nog = maanden.length - 1 - i;
  const voeg = (lijst, type, reeks, d, rest) => { const datum = dag(j, m, d); if (datum <= vandaag) lijst.push(factuur(type, { nummer: nummer(reeks, j), datum, ...rest })); };
  voeg(verkoop, 'verkoop', 'VK', 8, { klant: klanten[i % 4], betaald: nog > 1, regels: [['Beveiliging', drukte[m - 1], 35, '4000']] });
  voeg(verkoop, 'verkoop', 'VK', 22, { klant: klanten[(i + 1) % 4], betaald: nog > 1, regels: [['Toezicht', 24, 40, '4000'], ['Reiskosten', 1, 50, '4000']] });
  voeg(inkoop, 'inkoop', 'IN', 3, { klant: 'Tankstation Zuid', betaald: true, regels: [['Brandstof', 1, 180, '8800']] });
  voeg(inkoop, 'inkoop', 'IN', 15, { klant: 'Kantoor & Co', betaald: nog > 0, regels: [['Telefoon en software', 1, 75, '8600']] });
  if (m % 3 === 1) voeg(inkoop, 'inkoop', 'IN', 20, { klant: 'Zeker Verzekerd', betaald: true, regels: [['Verzekering', 1, 210, '8700', 0]] });
}
const rekent = grootboek.reduce((a, g) => a + (['passiva', 'eigen_vermogen', 'omzet'].includes(g.type) ? -g.saldo : g.saldo), 0);
if (Math.abs(rekent) > 0.005) throw new Error('De balans van het voorbeeld klopt niet: ' + rekent);

const uren = [];
for (const [j, m] of maanden.slice(-3)) {
  for (const [d, aantal, tarief, label] of [[4, 8, 22.5, 'Standaard'], [11, 6, 30, 'Nacht'], [18, 8, 22.5, 'Standaard']]) {
    if (dag(j, m, d) > vandaag) continue;
    uren.push({ id: `id_vb_${j}_${m}_${d}`, wie: NAAM, datum: dag(j, m, d), opdrachtgever: 'Evenement BV', eenheid: 'uur', tariefLabel: label,
      tariefBedrag: tarief, uren: aantal, bedrag: urenBedrag(aantal, tarief), notitie: '', status: d === 11 && m === dezeMaand ? 'afgewezen' : 'goedgekeurd',
      aangemaakt: dag(j, m, d) + 'T18:00:00.000Z' });
  }
}

const kassier = { id: 'k_voorbeeld', email: EMAIL, naam: NAAM, bedrijven: [B], modules: ['dashboard', 'btw', 'kassa', 'facturen', 'uploads', 'uren'] };
const ref = db.doc('bedrijven/' + B);
const anderen = (await db.collection('bedrijven').listDocuments()).filter(r => r.id !== B);
const mains = await Promise.all(anderen.map(r => r.collection('data').doc('main').get()));
const metVoorbeeld = lijst => [...(lijst || []).filter(k => k.id !== kassier.id), kassier];
const kassiers = metVoorbeeld(mains.find(d => d.exists)?.data().kassiers);
// Per bedrijf aanvullen, niet vervangen: Klant Twee uit seed.mjs heeft bij de kapper sales en bij de bakker uren.
await Promise.all(mains.filter(d => d.exists).map(d => d.ref.update({ kassiers: metVoorbeeld(d.data().kassiers) })));
await Promise.all([
  ref.set({ naam: 'Voorbeeld Bedrijf' }),
  ref.collection('toegang').doc('lijst').set({ emails: [EMAIL] }),
  db.doc('bedrijven_toegang/' + EMAIL).set({ bedrijven: [B] }),
  ref.collection('data').doc('main').set({
    profiel: { naam: 'Voorbeeld Bedrijf', adres: 'Voorbeeldstraat 1, 1234 AB Voorbeeldstad', btwStandaard: '21', urenAan: true, opdrachtgevers: [
      { naam: 'Evenement BV', eenheid: 'uur', tarieven: [{ naam: 'Standaard', bedrag: 22.5 }, { naam: 'Nacht', bedrag: 30 }] }] },
    grootboek, memoriaal: [], vasteActiva: [], imports: [], btwNotities: {}, kassiers }),
  ref.collection('data').doc('verkoop').set({ items: verkoop }),
  ref.collection('data').doc('inkoop').set({ items: inkoop }),
  ref.collection('data').doc('transacties').set({ items: [] }),
  ref.collection('data').doc('kassalijsten').set({ items: [] }),
  ref.collection('data').doc('uren').set({ items: uren }),
]);

// Wat de klant zelf indient gaat, net als in het echt, via de server.
const token = await inlogToken(EMAIL, true);
const bon = regel => 'data:application/pdf;base64,' + Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>endobj
4 0 obj<</Length ${regel.length + 34}>>stream
BT /F 16 Tf 30 120 Td (${regel}) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>`).toString('base64');
for (const [naam, data] of [
  ['dienUrenIn', { id: 'id_vb_open_1', datum: vandaag, opdrachtgever: 'Evenement BV', tarief: { index: 0, naam: 'Standaard', bedrag: 22.5 }, aantal: 7.5, notitie: 'Avonddienst' }],
  ['dienKassalijstIn', { datum: vandaag, beginsaldo: 150, eindsaldo: 634, notities: 'Voorbeeldlijst' }],
  ['dienBonIn', { id: 'bon_id_vb_1', naam: 'Parkeerbon.pdf', omschrijving: 'Parkeren bij klant', bestand: bon('Parkeerbon 12,50 euro') }],
  ['dienBonIn', { id: 'bon_id_vb_2', naam: 'Portofoon.pdf', omschrijving: 'Nieuwe portofoon', bestand: bon('Portofoon 89,00 euro') }],
]) {
  const r = await roep(naam, { bedrijf: B, ...data }, token);
  if (r.error) throw new Error(`${naam}: ${r.error.message}`);
}
console.log(`Klaar: Voorbeeld Bedrijf met ${verkoop.length} verkoop- en ${inkoop.length} inkoopfacturen, balans klopt.`);
process.exit(0);
