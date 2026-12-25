// Bonnen (foto of PDF) insturen, de lijst ophalen en één bon openen (fase 1, docs/app-roadmap.md).
// Het bestand staat in Storage onder {bedrijf}/bonnen/{id}; bedrijven/{bedrijf}/uploads/{id} houdt alleen
// de gegevens bij. Oudere bonnen hebben het bestand nog in dat document (bestandData): die blijven werken.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { leesId, eisGast, eisToegang, kassierNaam } = require('./hulp');

const fout = tekst => new HttpsError('invalid-argument', tekst);
const MAX_BYTES = 7 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
// Bestanden gaan als base64 door het geheugen; weinig tegelijk per server.
const opties = { memory: '512MiB', concurrency: 8 };

const los = { get: ref => ref.get() }; // eisGast / eisToegang buiten een transactie
const bedrijfVan = request => getFirestore().collection('bedrijven').doc(leesId(request.data?.bedrijf, 'bedrijfsnaam'));

function leesBestand(waarde) {
  const komma = typeof waarde === 'string' ? waarde.indexOf(',') : -1;
  const type = komma > 0 && komma < 100 ? /^data:([a-z]+\/[a-z]+);base64$/.exec(waarde.slice(0, komma))?.[1] : null;
  if (!TYPES.includes(type)) throw fout('Kies een foto (JPG of PNG) of een PDF.');
  const inhoud = Buffer.from(waarde.slice(komma + 1), 'base64');
  if (!inhoud.length) throw fout('Het bestand is leeg.');
  if (inhoud.length > MAX_BYTES) throw fout('Het bestand is te groot (maximaal 7 MB).');
  return { type, inhoud };
}

exports.dienBonIn = onCall(opties, async (request) => {
  const d = request.data || {};
  const bedrijfRef = bedrijfVan(request);
  // Het id komt van de telefoon, zodat opnieuw versturen geen dubbele bon geeft. Het staat in een onclick.
  if (typeof d.id !== 'string' || !/^bon_id_[a-z0-9_]{1,60}$/.test(d.id)) throw fout('Ongeldige bon.');
  const naam = String(d.naam ?? '').trim().slice(0, 200) || 'Bon';
  const omschrijving = String(d.omschrijving ?? '').trim();
  if (omschrijving.length > 1000) throw fout('De omschrijving is te lang (maximaal 1000 tekens).');

  const email = await eisGast(los, bedrijfRef, request);
  const { type, inhoud } = leesBestand(d.bestand);
  const ref = bedrijfRef.collection('uploads').doc(d.id);
  const [bestaand, main] = await getFirestore().getAll(ref, bedrijfRef.collection('data').doc('main'));
  if (bestaand.exists) return { id: d.id };

  // Eerst het bestand, dan de gegevens: een bon in de lijst heeft dus altijd een bestand.
  const bestandPad = `${bedrijfRef.id}/bonnen/${d.id}`;
  await getStorage().bucket().file(bestandPad).save(inhoud, { resumable: false, contentType: type });
  await ref.set({
    id: d.id, naam, type, omschrijving, bestandPad, status: 'nieuw',
    uploadedBy: kassierNaam(main, email), uploadedAt: new Date().toISOString(),
  });
  return { id: d.id };
});

// Zonder de bestanden zelf: dat scheelt bij oudere bonnen een halve MB per stuk.
exports.bonnenLijst = onCall(async (request) => {
  const bedrijfRef = bedrijfVan(request);
  await eisToegang(los, bedrijfRef, request);
  const { docs } = await bedrijfRef.collection('uploads')
    .select('naam', 'type', 'omschrijving', 'uploadedBy', 'uploadedAt', 'status').get();
  const bonnen = docs.map(s => ({ ...s.data(), id: s.id }))
    .sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')));
  return { bonnen };
});

exports.haalBon = onCall(opties, async (request) => {
  const bedrijfRef = bedrijfVan(request);
  const id = leesId(request.data?.id, 'bon');
  await eisToegang(los, bedrijfRef, request);
  const bon = (await bedrijfRef.collection('uploads').doc(id).get()).data();
  if (bon?.bestandPad) {
    const [inhoud] = await getStorage().bucket().file(`${bedrijfRef.id}/bonnen/${id}`).download();
    return { bestand: `data:${bon.type};base64,${inhoud.toString('base64')}` };
  }
  const oud = bon?.bestandData || bon?.viewUrl;
  if (!oud) throw new HttpsError('not-found', 'Dit bestand is niet meer beschikbaar.');
  return { bestand: oud };
});
