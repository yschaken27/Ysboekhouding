# Roadmap — native klant-app (iOS + Android)

Status: **architectuur (optie A) akkoord dec 2026. Fase 0 klaar, fase 1 grotendeels live, fase 2 live.**
Lees dit vóór je aan de app, de Cloud Functions of de klant-invoer begint.

## Uitgangspunten (besloten)
- De desktop blijft de boekhouding van de eigenaar. Niets opnieuw bouwen.
- De app is alleen voor klanten (de "kassiers" = bedrijfseigenaren) en komt in een **eigen repo**.
- **Optie A — de app rekent niets.** Alle boekhoudlogica blijft op één plek (#32). De app:
  1. stuurt alleen ruwe invoer (uren, opdrachtgever, tarieftype, toeslag; begin-/eindsaldo kassa;
     betaalmelding; bon), en
  2. toont uitkomsten die de desktop of een Cloud Function heeft uitgerekend.
- Officiële cijfers (omzet, kosten, netto, BTW) zet de desktop klaar in een **overzichtsdocument**
  per bedrijf; de app leest dat live (onSnapshot). Eigen ingaves ("ingediend") leest de app direct
  en ziet de klant dus meteen.
- Een klant schrijft **nooit** in het grootboek of de facturenlijst. Klant-invoer gaat via Cloud
  Functions naar eigen documenten die `save()` niet overschrijft; de eigenaar verwerkt en boekt.

## Fase 0 — Voorbereiding (S/M, 2–3 dagen)
- Apart test-Firebase-project met fictieve bedrijven en testaccounts.
- Firebase CLI in deze repo (`firebase.json`); rules voortaan **deployen**, niet plakken.
- Live rules uit de Console vergelijken met `firestore.rules` / `storage.rules` (eigenaar doet dit).
- Emulator-tests voor de rules (`tests/rules/`).
- Blaze-plan + budgetalarm (nodig voor Functions).

## Fase 1 — Backend veilig maken (XL, 12–18 dagen incl. klantaccount) — vóór de app
Verbetert ook de huidige PWA meteen.
1. E-mailverificatie verplicht (rules + login-flow); bestaande klanten eerst een verificatiemail.
2. Klantaccount aanmaken via uitnodiging — zie het aparte onderdeel hieronder.
3. Cloud Functions (EU-regio) voor alle klant-writes:
   - `meldBetaling` → doc in `betaalmeldingen/`; factuur toont "betaling gemeld", eigenaar bevestigt
     en boekt op de desktop (vervangt de grootboek-write van `markeerFactuurBetaald` door klanten).
     **Gebouwd 25 dec 2026 op `fase1-betaling-melden`.** Volgorde, elk met akkoord:
     ✅ functions (`meldBetaling`, `trekBetaalmeldingIn`) en Firestore-regels (leesrecht) live → ✅ schermen live (25 dec 2026) → na
     een paar dagen de oude schrijfrechten dicht (punt 4) ✅ 29 dec 2026.
   - `dienKassalijstIn` / `trekKassalijstIn` → alleen begin/eind; BTW-splitsing pas bij goedkeuring (`keurKassaGoed`).
    ✅ functions + regels live → ✅ schermen live (25 dec 2026) → na een paar dagen: oude schrijfrecht op `data/kassalijsten` dicht ✅ 29 dec 2026.
     Lost ook het kassalijst-lek uit CLAUDE.md op (eigen doc per lijst, buiten `save()`).
   - `dienUrenIn` / `wijzigUrenIn` / `dienSalesIn` / `trekUrenIn` → bedrag rekent de Function uit het opdrachtgever-register
     (alleen bij `flexibelTarief` komt het tarief van de klant).
     ✅ functions live → ✅ schermen live (25 dec 2026) → na een paar dagen: oude schrijfrecht op `data/uren` dicht ✅ 29 dec 2026.
4. Schrijfrechten van klanten op `data/verkoop`, `data/kassalijsten`, `data/uren`, `data/main` en `uploads` intrekken.
   ✅ *Live sinds 29 dec 2026: `firestore.rules` geeft een klant alleen nog leesrecht. Getest op de testserver met de klantwebsite,
   de desktop en alle functions.*
5. Bonnen naar Storage (+ thumbnail), alleen metadata in Firestore; `laadAlles()` haalt geen
   beelden meer op. Bestaande base64-bonnen migreren.
   *Live sinds 25 dec 2026: `laadAlles()` zonder bonnen, Storage met `storage.rules`, en de functions.
   Ook de schermen staan live. Nog te doen: oude bonnen verhuizen (geen haast). Een thumbnail bleek niet nodig: de lijst
   toont alleen naam, datum en status.*
6. App Check op Firestore, Storage en Functions.
7. Desktop: inbox voor betaalmeldingen/kassalijsten verwerken (enige functionele desktopwijziging).
8. Controleren: datalocatie Firebase-project (EU), verwerkersovereenkomst klanten (AVG).

### Onderdeel van fase 1: klantaccount aanmaken (M/L, 4–6 dagen)
**Vóór dec 2026 (vervangen, zie "Live sinds" hieronder):** er is geen eigen scherm. Onder het inlogformulier staat een klein linkje
"Nieuw? Account aanmaken" (`registreren()` in auth.js) dat dezelfde twee velden gebruikt: geen
wachtwoord herhalen, geen uitleg, geen e-mailverificatie. Iedereen kan zo een account maken.
Toegang krijgt een klant pas als de eigenaar zijn e-mail vooraf in Gebruikers heeft gezet
(`syncToegangVoorEmail`); registreert hij eerder of met een ander adres, dan ziet hij een lege
bedrijvenlijst zonder uitleg. De eigenaar moet de klant buiten de app om vertellen wat hij moet doen.

**Nieuw (zelfde flow in de huidige PWA én straks in de app):**
1. Eigenaar: in Gebruikers → "Uitnodigen" (e-mail + bedrijven + modules). Maakt een uitnodiging
   aan (`uitnodigingen/{id}`: e-mail, bedrijven, verloopt na bv. 14 dagen, eenmalig) en geeft een
   link om te delen (kopiëren / WhatsApp). Mailen vanuit de app kan later (Trigger Email, Blaze).
2. Klant opent de link → eigen scherm **"Account aanmaken"**: e-mailadres vooringevuld en vast,
   wachtwoord twee keer, link naar privacybeleid, korte uitleg wat er nu gebeurt.
3. Na registreren: verificatiemail → pas na bevestigen toegang (rules eisen `email_verified`).
   Scherm "Check je mail" met opnieuw-versturen-knop.
4. Een Cloud Function koppelt de uitnodiging (toegangslijst + `bedrijven_toegang`) en markeert hem
   als gebruikt — de klant schrijft dat nooit zelf.
5. (Zie de uitwerking hieronder.) Zonder uitnodiging: registreren kan niet meer vrij; het scherm zegt "Vraag je boekhouder om een
   uitnodiging". Bestaande klanten blijven gewoon inloggen.
6. Status per gebruiker zichtbaar voor de eigenaar: uitgenodigd / account aangemaakt / bevestigd.

**Live sinds 25 dec 2026 (uitnodigingslink, zie CLAUDE.md → Accounts) — eenvoudiger dan hierboven:** geen
uitnodigingscodes. De Cloud Function maakt het account aan, de klant krijgt de wachtwoordmail van Firebase
en bevestigt daarmee meteen zijn adres. Toegang blijft via `syncToegangVoorEmail`.
Volgorde om live te gaan (elke stap apart, met akkoord):
1. ✅ Functions uitrollen — live sinds 25 dec 2026 (`maakAccount`, `accountStatus`).
2. ✅ `fase1-accounts` naar `main` (live); eigenaar bevestigt als eerste zijn eigen adres.
3. Console → Authentication → Templates: actie-URL naar de app, zodat de link ons scherm opent
   (tot die tijd werkt de standaardpagina van Firebase ook).
4. Alle klanten bevestigen (status zichtbaar in Instellingen). **Besluit eigenaar (30 dec 2026):** pas als de app is uitgebracht.
   Hij licht de klanten dan in over de app en geeft ze 2 weken om te bevestigen. De app zelf vraagt het al bij de eerste keer inloggen.
5. Dan pas `bevestigd-adres-verplicht` (klaar en getest 30 dec 2026): regels eisen een bevestigd adres; knop "Later" weg.
   Eerst de website, daarna de regels voor Firestore en Storage.
6. Console: zelf registreren uitzetten, als die instelling er in dit project is.

Let op: omdat klanten in de app een account kunnen aanmaken, eist Apple ook account verwijderen
in de app (zit in fase 4).

## Fase 2 — Overzichtsdocument (M, 3–4 dagen)
- Desktop schrijft na elke geslaagde `save()` `bedrijven/{b}/overzicht/{jaar}`: per maand omzet,
  kosten, netto (uit `plVoorMaanden`), BTW per kwartaal (uit `berekenBtwPeriode`), openstaande en
  vervallen facturen, top klanten. Klein, alleen-lezen voor klanten.
- Huidige PWA-kassierscherm mag dit ook gaan lezen (minder downloaden).
- **Live sinds 25 dec 2026** (regels en desktop). Per jaar `overzicht/{jaar}` (totaal, maanden,
  btwKwartalen, topKlanten) en `overzicht/actueel` (jaren, openstaand, openFacturen). De app leest alleen jaren uit
  `actueel.jaren` en bepaalt zelf aan `vervaldatum` of een factuur vervallen is. Volgorde: eerst
  `firestore.rules`, dan de desktop (anders mislukt ook bedrijf verwijderen).
- **Live sinds 29 dec 2026** (desktop en de functions `telIngaves…`): `overzicht/facturen-{jaar}` (verkoopfacturen zoals op
  het document, door de desktop) en `overzicht/ingaves` (uren en open kassalijsten, door de server). Volgorde: eerst de desktop,
  dan de functions: een oude desktop verwijdert `ingaves`. Inkoopfacturen zitten er nog niet in.

## Fase 3 — Expo-project opzetten (S, 2–3 dagen)
Expo + expo-router + TypeScript, EAS Build/Submit, huisstijl (navy/blauw, donker thema),
Firebase JS SDK (modulair) met AsyncStorage-persistentie.
- **Basis gebouwd 29 dec 2026** in de map `ys-boekhouding-app` naast deze repo (nog alleen op de computer): Expo SDK 58,
  huisstijl licht en donker, zes tabbladen met lege pagina's, verbinding met alleen de testdatabase, en een test die
  rekenwerk in de app tegenhoudt. EAS Build/Submit volgt als er een Apple-account is. Nakijken bij de eerste echte build:
  staat `NSAllowsArbitraryLoads` uit?

## Fase 4 — Inloggen en toegang (M, 4–6 dagen)
Wachtwoord-login, verificatie, wachtwoord vergeten, bedrijfskiezer + wisselen,
account verwijderen (login + toegang weg; boekhouding 7 jaar bewaard, art. 52 AWR — uitleggen).
- **Gebouwd 29 dec 2026**, getest met verzonnen bedrijven. De app haalt naam en onderdelen op via `mijnBedrijven`, zodat hij
  `data/main` niet hoeft te lezen; `verwijderMijnAccount` vraagt opnieuw het wachtwoord en laat de boekhouding staan
  (`firebase/functions/mijnaccount.js`). Een bevestigd adres is in de app verplicht. Beide functies staan live sinds 30 dec 2026.
- Bekend: staat er bij de eigenaar nog een opslag open terwijl een klant zijn account verwijdert, dan kan de naam terugkomen
  in de gebruikerslijst. Toegang en login komen daar niet mee terug. "Gezien" bij de melding op het dashboard haalt hem weg.
- **Archief en volledig verwijderen: live sinds 30 dec 2026** (`src/js/boekhouding/archief.js`). De eigenaar downloadt alles van een
  bedrijf als één zip, kan het daarna helemaal verwijderen (ook de login van de klant) en het later uit de zip terugzetten. Uitrollen in
  deze volgorde: functions (`verwijderMijnAccount`, `verwijderKlantLogin`), `firestore.rules`, dan de desktop.
- **Openen met Face ID of code gebouwd 29 dec 2026.** Eén keer inloggen met e-mail en wachtwoord, daarna opent de app met Face ID
  of vingerafdruk, met de toegangscode van de telefoon als reserve. Op slot bij het openen en na een minuut weg. Echte Face ID
  nog testen in de eerste eigen build: Expo Go vraagt alleen de toegangscode.
- Op de telefoon bekijken: `npm run emulator` en `npm run emulator:seed` hier, dan in de app-map `npm run telefoon` en Expo Go.

## Fase 5 — Dashboard (M, 3–5 dagen)
Leest het overzichtsdocument + eigen ingaves. Cijfers moeten gelijk zijn aan de desktop.
- **Gebouwd 29 dec 2026**, getest met verzonnen cijfers (`npm run emulator:voorbeeld`): jaaromzet, omzet per maand, kosten en netto, uren,
  BTW per kwartaal en openstaand. 24 maanden en 8 kwartalen vergeleken met de desktop: gelijk tot op de cent. Verandert de
  boekhouder iets, dan verandert de app vanzelf mee. Een bedrijf krijgt pas cijfers als de boekhouder het één keer op de desktop opent.
- Sales die nog op goedkeuring wachten, staan er apart bij (`salesOpen` in `overzicht/ingaves`).

## Fase 6 — Modules (XL, 12–18 dagen)
Uren, sales, kassa, bonnen (camera/bestand, compressie), facturen bekijken (verkoop + inkoop),
betaling melden, profiel/instellingen, pushmeldingen ("uren goedgekeurd", "factuur vervallen").
Rapporten uitgebreid → v1.1.
- **Besluit 29 dec 2026: sales zit in het tabblad Uren, niet bij Facturen.** Een gebruiker heeft uren óf sales; met alleen
  sales heet het tabblad "Sales". Uren gaan via `dienUrenIn` naar het Urenoverzicht, sales via `dienSalesIn` naar het
  Salesoverzicht van de eigenaar. De server controleert de module (`eisModule`) en de eigenaar kiest per gebruiker uren óf
  sales: live sinds 29 dec 2026.
- **Uren en Sales gebouwd 29 dec 2026**, getest met verzonnen bedrijven: invullen, uren wijzigen, intrekken, toeslag, eigen tarief,
  dagtarief. De app rekent niets: hij toont het tarief en na het indienen het bedrag van de server. Opdrachtgevers en tarieven
  komen mee met `mijnBedrijven`. **Live sinds 30 dec 2026:** `mijnBedrijven`,
  `verwijderMijnAccount`, `verwijderKlantLogin` en de vier `telIngaves…`-functies. `dienUrenIn` en `wijzigUrenIn` hoeven niet opnieuw.
- **Facturen gebouwd 29 dec 2026**, getest met verzonnen bedrijven: open, vervallen en betaalde verkoopfacturen per jaar, de factuur
  zelf (dezelfde bedragen als het factuurdocument op de website), betaling melden en intrekken. Alles komt uit `overzicht/actueel` en
  `overzicht/facturen-{jaar}`; er was geen nieuwe server- of desktopcode voor nodig. Inkoopfacturen: voor nu niet (besluit eigenaar).
- **Factuur als PDF, Bonnen en Kassa gebouwd 29 dec 2026**, getest in de browser met verzonnen bedrijven, ook goedkeuren en afwijzen
  aan de desktopkant. De PDF is hetzelfde document als op de website; een test in de app-repo vergelijkt ze. Pas je
  `bouwFactuurHtml()` aan, dan moet `src/bestanden/factuurdocument.ts` in de app mee. Geen nieuwe servercode nodig.
  Door de eigenaar op de iPhone geprobeerd: werkt (29 dec 2026). Android nog niet bekeken.

## Fase 7 — Testen (L, 5–8 dagen)
Rechten en onbevoegde toegang (emulator), scheiding tussen bedrijven, cijfers app vs desktop,
offline/foutpaden, sync desktop ↔ app. Alleen fictieve data.
- **Eerste ronde 29 dec 2026, op de testserver:**
  - Afscherming (`tests/functions/afscherming.test.mjs`): elke functie, elk document en elk bestand van een ander bedrijf wordt
    geweigerd, ook direct nadat de toegang is ingetrokken. Een nieuwe functie die niet in die test staat, laat hem falen.
  - Tegelijk werken (`tests/functions/tegelijk.test.mjs`): vijf klanten van twee bedrijven sturen tegelijk uren, kassalijsten en bonnen in;
    elk bestand in Storage hoort bij de juiste bon. Ook gedaan met de echte desktop open: 46 keer opslaan en goedkeuren
    terwijl drie klanten 57 dingen instuurden. Niets kwijt of dubbel, elke lijst één keer geboekt.
  - Bedragen app en desktop: 24 maanden, 8 kwartalen en alle facturen gelijk tot op de cent.
  - Traag of weggevallen internet, leeg bedrijf, onderdelen uit, schermen van 320 tot 1024 breed.
- **Met de echte database, 30 dec 2026:** de app heeft twee standen (`npm run echt` in de app-repo; test blijft de standaard). Door de
  eigenaar op zijn iPhone geprobeerd met een eigen proefbedrijf: werkt.
- Nog te doen: echte Android-telefoon en iPad, een bedrijf met heel veel gegevens. (Opnieuw getest met alleen leesrecht voor klanten: goed, 29 dec 2026.)

## Fase 8 — Bèta (M, 3–5 dagen + wachttijd)
**30 dec 2026:** versie 1.0.0 staat in TestFlight en werkt op de iPhone van de eigenaar, zonder computer. App-code
`nl.demanoservice.ysboekhouding`, gebouwd bij Expo (account demanoservices); instellingen in `eas.json` van de app-repo.

TestFlight; Google Play gesloten test (persoonlijk account: 12 testers, 14 dagen; organisatie-
account met D-U-N-S heeft dat niet).

## Fase 9 — Publicatie (M, 3–5 dagen + review)
**30 dec 2026:** alles om in te vullen bij Apple staat klaar in de app-repo, map `winkel/` (`app-store.md`, `klantbericht.md`, `schermen/`),
met de volgorde om in te dienen. Schermen bekeken op iPhone-, iPad- en iPhone Duo-formaat in de browser: goed. Nog niets ingediend.

Privacybeleid, supportpagina, App Privacy (Apple) en Data safety (Google), verwijder-URL (Google),
demo-account met fictief bedrijf (Apple 2.1), screenshots, iconen, launch screen.

**Totaal:** ± 50–75 werkdagen + wachttijd van de stores.

## Eisen van Apple (App Review Guidelines, versie 16 oktober 2026)
Nagelopen op 26 dec 2026. Tussen haakjes staat het nummer van de regel. Kijk vóór fase 9 of er een nieuwere versie is.
Google Play heeft eigen regels; die zijn nog niet zo nagelopen.

**Besloten door de eigenaar (26 dec 2026)**
- [x] **Alleen via een link te vinden** ("unlisted app"): niet in zoekresultaten of categorieën. De app gaat wel gewoon
      langs App Review en moet af zijn, geen bèta. Aanvragen: in de reviewnotities melden en het formulier van Apple
      invullen. Iedereen met de link kan installeren, dus de inlog en de toegang per bedrijf blijven de echte beveiliging.
- [x] **Rechtsvorm: eenmanszaak.** Apple schrijft een eenmanszaak in als persoon ("individual"): geen D-U-N-S-nummer, en
      de wettelijke naam van de eigenaar staat als verkoper bij de app. Kosten: 99 dollar per jaar.

**Nog uitzoeken, vóór fase 3**
- [ ] Apple wil bij financiële diensten en gevoelige gegevens een rechtspersoon als aanbieder (5.1.1 ix); een eenmanszaak
      is dat niet. De eigenaar kiest ervoor om dit niet vooraf na te vragen (30 dec 2026); blijft een risico bij de beoordeling.
      De app doet geen betalingen, leningen of beleggingen: zet dat ook in de reviewnotities.
- [ ] Google Play: welk account past bij een eenmanszaak, en kan de app daar ook alleen via een link?

**Inloggen en account (fase 4)**
- [x] Account verwijderen in de app zelf, met uitleg wat wettelijk bewaard blijft (5.1.1 v). Serverkant live, de app zelf nog niet uitgebracht.
- [ ] Alleen ons eigen e-mailadres + wachtwoord. Komt er ooit inloggen met Google bij, dan is ook een
      privacyvriendelijke tweede keuze nodig, zoals Inloggen met Apple (4.8).
- [ ] Privacybeleid en contactgegevens makkelijk te vinden in de app, niet alleen in de winkel (5.1.1 i, 1.5).
      Gebouwd 29 dec 2026: knoppen op Profiel, bij het inloggen en bij het bevestigen. De pagina's `info/privacy.html` en
      `info/hulp.html` staan online sinds 30 dec 2026 en de app verwijst ernaar. De eigenaar vindt de tekst goed zoals hij is (30 dec 2026).

**Schermen en modules (fase 5 en 6)**
- [ ] Een echte app, geen verpakte website (4.2). Daarom Expo met eigen schermen.
- [ ] Geen prijzen, betaalknoppen of "neem een abonnement" in de app: klanten betalen de boekhouder erbuiten (3.1.1,
      3.1.3). Leg in de reviewnotities uit hoe het verdienmodel werkt.
- [ ] Camera pas vragen bij het maken van een bon, met een duidelijke reden. Voor foto's de systeemkiezer, geen toegang
      tot alle foto's. Zonder camera moet een bestand kiezen ook kunnen, ook uit Bestanden/iCloud (5.1.1 ii-iv, 2.5.15).
- [ ] Meldingen: de app werkt ook zonder, geen bedragen of klantnamen in de tekst, geen reclame (4.5.4).
- [ ] Updates buiten de winkel om (EAS Update) alleen voor kleine reparaties, nooit voor nieuwe functies (2.5.2).

**Testen (fase 7 en 8)**
- [ ] Getest op een echte iPhone, werkt ook op iPad en op een netwerk met alleen IPv6 (2.1, 2.4.1, 2.5.5).

**Indienen (fase 9)**
- [ ] Privacybeleid noemt welke gegevens we bewaren, waarom, hoe lang, hoe je verwijdering vraagt en dat Google
      Firebase ze voor ons opslaat (5.1.1 i, 5.1.2 i).
- [ ] Demo-account met verzonnen bedrijf, bevestigd e-mailadres en alle modules aan; de server staat aan en App Check
      houdt de beoordelaar niet tegen (2.1).
- [ ] Reviewnotities: uitleg per module, en dat een klant alleen ziet wat de boekhouder aanzet (2.3.1, 2.5.19).
- [ ] Naam maximaal 30 tekens, screenshots van de app in gebruik met verzonnen gegevens, geen verwijzing naar Android,
      leeftijdsvragen eerlijk ingevuld (2.3.3, 2.3.6, 2.3.7, 2.3.9, 2.3.10).

## Bestandsstructuur

```
Ysboekhouding/                 deze repo (publiek via GitHub Pages — geen secrets!)
  index.html, src/…            desktop, zoals nu
  firebase/                    firestore.rules, storage.rules, firebase.json, .firebaserc
    functions/                 Cloud Functions, deploy via CLI
  tests/rules/                 emulator-tests voor de rules
  docs/app-roadmap.md          dit bestand

ys-boekhouding-app/            nieuwe repo (Expo)
  src/app/                     schermen (expo-router)
    (auth)/                    inloggen, bevestigen, wachtwoord vergeten
    (tabs)/                    dashboard, uren, facturen, bonnen, kassa, profiel
    bedrijf-kiezen.tsx, account-verwijderen.tsx
  src/                         verder:
    firebase/                  init, auth, lezen (overzicht, facturen, ingaves), Functions-aanroepen
    sessie/                    wie is ingelogd en welk bedrijf (Sessie.tsx)
    toegang.ts                 welke tabbladen iemand ziet
    components/                kaarten, knoppen, formulieren
    theme/                     kleuren, typografie
    format/                    fmt (€), datums — alleen weergave, geen boekhoudlogica
  assets/                      icoon, splash
  app.config.ts, eas.json
```

Functions staan bij de backend (deze repo) omdat desktop én app ze gebruiken; de app-repo bevat
geen rekenlogica en dus geen gedeelde `core/`.
