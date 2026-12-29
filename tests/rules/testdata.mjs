// Fictieve testdata voor de rules-tests. Draait alleen in de emulator (een
// nepdatabase op je eigen computer) — raakt nooit de echte Firebase.
export const EIGENAAR = 'ymeraldo@hotmail.com'; // zelfde adres als in firestore.rules
export const KLANT_A = 'klant.a@test.nl';        // eigenaar van "Bakkerij Test"
export const KLANT_B = 'klant.b@test.nl';        // eigenaar van "Kapper Test"

export const BEDRIJF_A = 'BakkerijTest';
export const BEDRIJF_B = 'KapperTest';

export async function vulTestdata(db) {
  // Een gebruiker heeft uren óf sales: de bakker uren, de kapper sales.
  const kassier = (naam, email, soort) => ({ id: 'k_' + naam, email, naam: 'Testklant', bedrijven: [naam], modules: ['dashboard', 'kassa', 'facturen', 'uploads', soort] });
  const kassiers = [kassier(BEDRIJF_A, KLANT_A, 'uren'), kassier(BEDRIJF_B, KLANT_B, 'sales')]; // staat in elk bedrijf, net als in het echt
  const bedrijf = (naam, klant, profielNaam) => [
    db.doc(`bedrijven/${naam}`).set({ naam: profielNaam }),
    db.doc(`bedrijven/${naam}/toegang/lijst`).set({ emails: [klant] }),
    db.doc(`bedrijven/${naam}/data/main`).set({
      profiel: { naam: profielNaam, btwStandaard: '21', urenAan: true, opdrachtgevers: [
        { naam: 'Evenement BV', eenheid: 'uur', tarieven: [{ naam: 'Standaard', bedrag: 22.35 }, { naam: 'Nacht', bedrag: 30 }] },
        { naam: 'Dagwerk BV', eenheid: 'dag', tarieven: [{ naam: '', bedrag: 200 }] },
        { naam: 'Flex BV', eenheid: 'uur', flexibelTarief: true, tarieven: [{ naam: 'Standaard', bedrag: 25 }] },
      ] },
      grootboek: [
        { id: 'g1000', nummer: '1000', naam: 'Kas', type: 'activa', saldo: 0 },
        { id: 'g1100', nummer: '1100', naam: 'Bank', type: 'activa', subtype: 'bank', saldo: 0 },
        { id: 'g1300', nummer: '1300', naam: 'Debiteuren', type: 'activa', saldo: 1210 },
        { id: 'g1510', nummer: '1510', naam: 'BTW te betalen', type: 'passiva', saldo: 210 },
        { id: 'g4000', nummer: '4000', naam: 'Omzet', type: 'omzet', saldo: 1000 },
      ],
      kassiers,
    }),
    db.doc(`bedrijven/${naam}/data/verkoop`).set({
      items: [{ id: 'f1', nummer: 'VK-2026-001', klant: 'Fictieve Klant BV', totaalExcl: 1000, totaalIncl: 1210, status: 'open' }],
    }),
    db.doc(`bedrijven/${naam}/data/uren`).set({ items: [] }),
    db.doc(`bedrijven/${naam}/data/kassalijsten`).set({ items: [] }),
    db.doc(`bedrijven_toegang/${klant}`).set({ bedrijven: [naam] }),
  ];
  await Promise.all([
    ...bedrijf(BEDRIJF_A, KLANT_A, 'Bakkerij Test'),
    ...bedrijf(BEDRIJF_B, KLANT_B, 'Kapper Test'),
  ]);
}
