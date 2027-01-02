# YS Boekhouding — Project Context

## Wat is dit project
Boekhoud- + kassa(POS)-webapp met Firebase/Firestore als backend.
Gehost op GitHub Pages (`yschaken27.github.io/Ysboekhouding`) als PWA.
Doelgroep: zzp-beveiligers en kleine bedrijven (ook horeca/kappers via de kassa).

**Wie gebruikt de app?** De hoofdeigenaar (`ymeraldo@hotmail.com`) is de boekhouder en beheert alle
bedrijven op de desktop. De "kassiers" in de code zijn **de klanten zelf: de eigenaren van die
bedrijven**, die via de mobiele kassier-app hun eigen bedrijf zien en invoer doen. Per bedrijf
hebben alleen de boekhouder en die eigenaar(s) toegang. Ga er dus niet van uit dat het personeel is,
en bouw geen afscherming tussen gebruikers van hetzelfde bedrijf (zie Gebruikers).

Deze klanten zijn meestal zzp'ers **zonder personeel**. Zet daarom nooit een gebruikersnaam op een
factuurregel ("Beveiliging — hoofdpodium (Jan)"): de klant van de zzp'er heeft niets aan die naam,
en het suggereert medewerkers die er niet zijn. Namen horen hooguit in de interne overzichten.
Gebruik in UI-teksten "gebruiker", niet "medewerker".

De app was oorspronkelijk één grote `index.html` (~11.500 regels) en is gesliced naar losse bestanden.
`index.html` is nu de shell (~1.270 regels): laadt CSS/JS in en bevat de vaste HTML-structuur
(het menu links) plus ALLE modals — die modals zijn het leeuwendeel van de regels.
**Werk altijd in de `src/`-bestanden, nooit in de backup of de root-`index.html` van de parent-map.**

## Bestandskaart — wat staat waar

### Voordeur
| Bestand | Inhoud |
|---|---|
| `index.html` | HTML-shell: laadt CSS + JS in, bevat het menu (`#menu`) en ALLE modals |

### CSS — `src/css/`
| Bestand | Inhoud |
|---|---|
| `base.css` | CSS-variabelen, reset, layout |
| `components.css` | Knoppen, modals, tabellen, badges |
| `pages.css` | Mobiel kassier-scherm, media queries |
| `branding.css` | YS navy/blue kleurschema |
| `eigenaar.css` | Alles voor de kant van de boekhouder: menu links, letters, kleuren. Staat onder `body.eigenaar-modus` (`pasNavAanRol`), zodat de klantkant niets merkt. Goud = wacht op jou, rood = te laat of fout |

### JavaScript — `src/js/`
Drie mappen: `basis/` (opstarten, inloggen, opslaan, Firebase), `boekhouding/` (rekenen en rapporten) en
`klant/` (kassier-app, uren, sales, kassa, wat klanten indienen). `activa.js` staat in `klant/` omdat het grootste deel
de mobiele app is; de vaste activa zitten er ook in. De laadvolgorde staat in `index.html` en volgt NIET de mappen.

| Bestand | Inhoud |
|---|---|
| `basis/state.js` | `DB`-object, `save()`, `load()`, helpers (`fmt`, `uid`, `esc`, `rond`, `toast`, `bevestig`, `badge`), **`openModal`/`closeModal`**, `fbAanroep`, `wisselBedrijf`, factuurnummers, bedrijfsprofiel, opdrachtgever-register (centraal) |
| `basis/ui.js` | Klein (~86 regels): service-worker-registratie, `heeftToegang`, `showPage`, `laadAllePaginas`. Let op: `navTo` staat in `activa.js`, de modal-helpers in `state.js` |
| `basis/auth.js` | Inloggen, rolbepaling, kassier-beheer (CRUD), gebruiker-detail modal |
| `../../firebase/functions/rekenregels.js` | Alle rekenformules, gedeeld door app en server (#36) |
| `boekhouding/overzicht.js` | Kant-en-klare cijfers per jaar voor de klant-app (`bouwOverzicht`, `werkOverzichtBij`) |
| `boekhouding/archief.js` | Bedrijf downloaden als zip, terugzetten en verwijderen; melding als een klant zijn account verwijderde |
| `klant/betaalmeldingen.js` | Betaling melden (klant) en bevestigen/afwijzen op het dashboard (eigenaar) |
| `klant/kassa-ingediend.js` | Kassalijst indienen/intrekken (klant) en overnemen bij goedkeuren/afwijzen (eigenaar) |
| `boekhouding/facturen.js` | Dashboard, verkoop/inkoop CRUD, BTW-helpers, gedeelde factuurtemplate `bouwFactuurHtml` / `bouwVerkoopFactuurDocument` |
| `boekhouding/bank.js` | Banktransacties, CSV-import, reconciliatie |
| `boekhouding/btw-rapport.js` | BTW-aangifte (berekening in `berekenBtwPeriode`), grootboek(kaart), balans, P&L, jaaropgave |
| `klant/activa.js` | Vaste activa, afschrijvingsschema's, het menu (`navTo`, `werkMenuBij` = tellers en zichtbaarheid van Uren/Sales, `klapMenuGroep` = koppen in- en uitklappen, per computer onthouden), en de mobiele kassier-app: navigatie, dashboard (jaar/maand/BTW), facturen-tab, bonnen, kassa-invoer |
| `klant/kassier.js` | Desktop kassa, kassaoverzicht, urenoverzicht (eigenaar), `maakUrenFactuur()`, mobiele uren-invoer, sales-module (`maakSalesFactuur()`) |
| `basis/firebase-config.js` | Firebase init, `window.FB`/`window.FBAuth` (alle Firestore/Storage-aanroepen). De wrapper `fbAanroep` zelf staat in `state.js` |

### Pagina-HTML — `src/pages/`
| Bestand | Inhoud |
|---|---|
| `dashboard.html` | Dashboard-pagina (stats, charts, top klanten) |
| `facturen.html` | Verkoop- en inkoopfacturen pagina |
| `bank.html` | Banktransacties pagina |
| `btw-rapport.html` | BTW-rapport pagina |
| `activa-uren.html` | Vaste activa + urenoverzicht + jaaropgave pagina's |

### Modals — zitten in `index.html`
Alle modals staan in `index.html`. Zoek op `<!-- ... MODAL -->` commentaar.
Modals (okt 2026): `modal-bedrijf`, `modal-opdrachtgevers`, `modal-gebruiker-detail`, `modal-instellingen`,
`modal-factuur`, `modal-handmatig`, `modal-bijlagen`, `modal-koppel`, `modal-transfer`, `modal-regel`,
`modal-bank-beheren`, `modal-gb`, `modal-grootboekkaart`, `modal-va`, `modal-depr-vraag`,
`modal-eigenaar-uren`, `modal-uren-factuurnr`, `modal-sales`.
(Er is géén `modal-inkoop`.)

## Hoe we werken
- Informeel Nederlands. Typfouten → gewoon doorwerken.
- Eerst de hele flow + plan van aanpak laten zien, akkoord vragen, pas dán code aanraken.
- Geen aannames, geen code voordat ik ja zeg.
- Stap voor stap, met JS-syntaxcheck na elke wijziging (Node + `new Function()`).
- Geen dode of dubbele code.
- Code echt lezen voordat je conclusies trekt — niet gokken.
- Firebase is de single source of truth. localStorage mag nooit winnen, geen merging.
- Verwijderingen op één apparaat moeten na refresh doorzetten.
- **Na elk opgelost issue: zelf committen én pushen, zonder te vragen.** Deze repo
  (`Ysboekhouding/`) heeft een remote (`origin` → GitHub) en we werken direct op `main`.
  Let op: de bovenliggende map `Bookkeeping/` is GEEN repo — check dus altijd
  `Ysboekhouding/` zelf. Commit alleen de bestanden van de fix, niet losse
  rommel als `_backup/` of ongerelateerde `.claude/`-wijzigingen.
  Commit-messages met aanhalingstekens erin gaan mis in PowerShell → gebruik
  `git commit -F <bestand>` met de message in een tijdelijk bestand.

## Architectuur
- Firebase 10.12.0 (compat SDK: app, firestore, storage, auth)
- Storage is geïnitialiseerd en in gebruik
- De bedrijfsdata staat in **zes** documenten onder `bedrijven/{bedrijf}/data/`:
  `main` (profiel, grootboek, memoriaal, vasteActiva, kassiers, imports, btwNotities) plus
  `verkoop`, `inkoop`, `transacties`, `kassalijsten` en `uren` — die laatste vijf als `{items:[]}`.
  `laadAlles()`/`luisterAlles()` lezen alle zes. `slaAllesOp()` schrijft er **vijf** (alles behalve
  `uren`), elk met `.set()` **zonder merge**; het #22-risico geldt dus per document.
- **`uren` staat sinds okt 2026 BUITEN `save()`** (net als `kassierboekingen`). Het doc wordt
  alleen geschreven door de vier transactionele functies in firebase-config.js — `voegUrenToe`,
  `updateUrenStatus`, `updateUrenItem`, `verwijderUrenItem` (via `_urenTransactie`, `db.runTransaction`).
  Reden: `saveCloud()` pint `_bouwSaveData()` vast, en zolang die save onbevestigd is negeert
  `verwerkCloudData()` snapshots — een uren- of sales-ingave die een kassier in dat venster indiende
  werd door de `.set()` van de eigenaar stil overschreven (vooral eind van de maand, factureren).
  Regels: **elke wijziging aan `DB.uren` moet óók via één van die vier functies naar de cloud** —
  een lokale mutatie + `save()` persisteert niets meer en verdwijnt bij de volgende snapshot. Doe
  `checkOnline()` vóór de lokale wijziging (offline is er geen `save()` meer die het later "redt").
  **Een klant gebruikt die vier niet meer** (dec 2026): hij dient in, wijzigt en trekt in via de Cloud
  Functions `dienUrenIn` / `wijzigUrenIn` / `dienSalesIn` / `trekUrenIn` (`firebase/functions/uren.js`, client:
  `_stuurKlantIngave` in kassier.js). De server rekent tarief, toeslag, label en bedrag uit het register,
  met dezelfde formules als de app (`rekenregels.js`, zie #36). Alleen bij status `ingediend`. Het id komt
  van de telefoon, zodat opnieuw versturen na een fout nooit dubbel is.
  Zet `uren` nooit terug in `_bouwSaveData()`/`slaAllesOp()`.
- **`kassa_ingediend/{kassaId}`** (dec 2026): een klant dient een kassalijst in via de Cloud Functions
  `dienKassalijstIn` / `trekKassalijstIn` (`firebase/functions/kassalijsten.js`). Alleen ruwe invoer (datum, begin,
  eind, notities), buiten `save()` en `DB`, zodat een save van de eigenaar hem niet overschrijft. BTW
  wordt berekend uit `profiel.btwStandaard` (`_kassalijstUitInzending`); zonder tarief weigert `keurKassaGoed`.
  Goedkeuren en afwijzen halen de lijst eerst over naar `DB.kassalijsten` (`neemKassalijstOver`, leest de
  cloud: hij kan net ingetrokken zijn) en doen dan `save()`. Het losse document blijft daarna een week als
  reserve staan (`ruimKassaIngediendOp`): verwerkt = het id staat in `DB.kassalijsten`, niet "document weg". Schermen gebruiken `alleKassalijsten()`; rapporten en
  boekingen lezen `DB.kassalijsten`. Schrijf nooit meer een ingediende lijst rechtstreeks in `data/kassalijsten`.
- **`kassierboekingen`** is een ZEVENDE document en staat bewust BUITEN `slaAllesOp()`:
  een append-only logboek (max 200 regels) van facturen die een gebruiker in de kassier-app op betaald
  heeft gezet. Omdat `save()` het niet overschrijft, blijft het spoor staan als een
  save van de eigenaar een kassier-boeking wegdrukt. `controleerKassierBoekingen()`
  (state.js) vergelijkt dit na elke geslaagde save met `DB.verkoop` en waarschuwt.
  Voeg hier nooit velden aan toe die `save()` óók schrijft — dan is het nut weg.
- **`betaalmeldingen/{factuurId}`** (dec 2026): een klant meldt dat een factuur betaald is, via de Cloud
  Functions `meldBetaling` / `trekBetaalmeldingIn` (`firebase/functions/betaalmeldingen.js`). Dat boekt NIETS. De
  eigenaar bevestigt op het dashboard → `zetFactuurBetaald('verkoop', id, meldingsdatum)`, of koppelt de
  factuur aan een bankregel. Een melding is afgehandeld zodra de factuur op betaald staat; het document
  gaat pas weg na een bevestigde save (`ruimBetaalmeldingenOp` in `_kickSave`). Buiten `save()` en `DB`.
  Laat een klant nooit meer rechtstreeks in facturen of grootboek schrijven. `kassierboekingen` en
  `betaaldDoorKassier` bestaan alleen nog voor betalingen van vóór deze wijziging.
- **`overzicht/{jaar}` en `overzicht/actueel`** (dec 2026, `src/js/boekhouding/overzicht.js`): kant-en-klare cijfers voor de
  klant-app, door de desktop van de eigenaar geschreven na elke bevestigde save en na clouddata. Afgeleid: buiten
  `save()` en `DB` (geen #22), mislukken raakt het opslaan niet. Alle bedragen komen uit `plVoorMaanden`,
  `plPerMaand`, `berekenBtwPeriode` en `dashboardSaldi`; reken er nooit zelf iets uit. Een klant leest alleen.
  `overzicht/facturen-{jaar}`: de verkoopfacturen precies zoals op het factuurdocument (`verkoopFactuurGegevens`).
  `overzicht/ingaves` is van de SERVER (`firebase/functions/ingaves.js`): uren per maand/jaar, open sales en open kassalijsten, opnieuw
  geteld bij elke wijziging in `uren`, `kassalijsten`, `main` of `kassa_ingediend`. `schrijfOverzicht` ruimt alleen jaardocumenten op.
  `_getBetalingen` heeft tijdens het bouwen een cache (`_betalingenCache`), anders bevriest het scherm bij kasstelsel.
- **Bonnen** (dec 2026) lopen via de Cloud Functions `dienBonIn` / `bonnenLijst` / `haalBon` (`firebase/functions/bonnen.js`,
  client `uploadBon`/`laadUploads`/`haalBon`). Het bestand (JPG/PNG/WebP/PDF, max 7 MB) staat in Storage op
  `{bedrijf}/bonnen/{id}`, de gegevens in `bedrijven/{bedrijf}/uploads/{id}`. De lijst bevat nooit bestanden; openen
  gaat per bon (`openBonBestand`, activa.js). Oudere bonnen hebben nog `bestandData` in Firestore: `haalBon` leest
  beide, dus die terugval blijft tot ze verhuisd zijn. Naam en omschrijving komen van de klant: altijd `esc()`, en
  in een `onclick` alleen het id. Een geboekte bon staat als `bonId` op de inkoopfactuur: zo wordt hij nooit twee
  keer geboekt, ook niet als de status "verwerkt" door een wegvallende verbinding niet aankwam. De status
  gaat pas weg na een bevestigde save (`meldBonnenVerwerkt` in `_kickSave`).
- **Tekst van buiten altijd door `esc()`**, ook in `value="..."` en `title="..."`: klantinvoer, maar ook
  bankomschrijvingen (die schrijft degene die betaalt).

## Gebruikers
- Er is **géén** top-level `gebruikers`-collectie (die stond hier ooit gepland, maar is er nooit gekomen).
- Kassiers staan per bedrijf in het veld `kassiers` van `data/main`, geschreven via `slaKassiersOp`
  (gericht, merge) én bij elke `save()` via `slaAllesOp`.
- Wie welk bedrijf mag zien: `bedrijven/{bedrijf}/toegang/lijst` (`getGastenlijst`/`setGastenlijst`)
  plus de top-level collectie `bedrijven_toegang`.
- Inloggen gaat via Firebase Authentication (wachtwoord) — een aparte laag dan de kassierlijst.
- **Geen opdrachtgever-filter per gebruiker** (verwijderd okt 2026). De gebruikers in de
  kassier-app zijn de bedrijfseigenaren zelf; alleen zij en de hoofdeigenaar hebben toegang, dus
  iedereen ziet alle facturen en opdrachtgevers. Bouw zo'n filter niet opnieuw in zonder overleg:
  het verborg eerder alle facturen zodra een gebruiker werd opgeslagen. Oude `k.opdrachtgevers`
  in de data wordt genegeerd en bij de volgende `slaGebruikerDetailOp` verwijderd.

## Rolbepaling
- Hoofdeigenaar = `ymeraldo@hotmail.com` (de boekhouder, ziet alles, desktop-interface)
- Anderen zijn kassier (`_bepaalToegankelijkeBedrijven`, auth.js) — in de praktijk de bedrijfseigenaren
  (klanten), mobiele interface. Hun bedrijven komen uit `bedrijven_toegang/{email}`
  (`getBedrijvenVoorKassier`), met `DB.kassiers` als fallback; `toegang/lijst` regelt alleen de
  datatoegang in de security rules.
- `_actieveKassier` wordt verrijkt via `verrijkActieveKassier()` (naam, email, bedrijven, modules)

## Uren-module (af)
- Per-bedrijf toggle: `DB.profiel.urenAan`
- Mobiel invoerscherm, goedkeuren/afwijzen door eigenaar, factuurgeneratie
- Hulpfuncties: `nextFactuurNummer('uren')`, `vraagUrenFactuurGegevens()` + `modal-uren-factuurnr`,
  `_boekGegenereerdeFactuur()`. Cloud-writes alleen via `voegUrenToe` / `updateUrenStatus` /
  `updateUrenItem` / `verwijderUrenItem` (zie Architectuur).
- Los daarvan: `uploadBijlage` (bijlagen in de factuurmodal van de eigenaar) zet een bestand in
  Storage onder `${bedrijf}/facturen/${factuurId}/${naam}` en geeft de downloadURL terug
  (`driveUrl` in `bijlagenMeta` = staat in Storage). **Maar die upload draait niet:**
  `slaaBijlagenOp` bestaat twee keer — de IndexedDB-versie in btw-rapport.js laadt ná state.js en
  overschrijft de Storage-versie. Bijlagen staan dus alleen in IndexedDB van het apparaat waar ze
  zijn toegevoegd (niet zichtbaar op andere apparaten). De state.js-versie niet zomaar activeren:
  bekijken/thumbnails (`openBijlage`, `renderBijlagenModalLijst`) lezen alleen uit IndexedDB.
  `verwijderBijlage` en `verwijderAlleBijlagen` halen bijlagen mét `driveUrl` ook uit Storage
  (`verwijderBijlagenCloud`).

## Archief en bedrijf verwijderen (`src/js/boekhouding/archief.js`, dec 2026)
"Archief downloaden" bij het open bedrijf maakt één zip: facturen, bonnen, bijlagen, jaaroverzichten, lijsten voor Excel en
`Reservekopie/gegevens.json` (de Firestore-documenten zoals ze zijn, zonder `kassiers`: daar staan ook andere klanten in).
Verwijderen kan pas als de eigenaar die zip aanwijst en de inhoud gelijk is aan de cloud (`_controleerArchief`), en vlak voor het
verwijderen nog eens. "Archief terugzetten" zet het bedrijf weer neer; de gebruikers moeten opnieuw worden toegevoegd.
- **Komt er een nieuwe collectie onder `bedrijven/{b}`**, zet hem dan in `haalBedrijfRuw` én `verwijderBedrijfCloud`, anders gaat hij
  stil verloren of blijft hij achter. Nieuw veld in `data/*`: gaat vanzelf mee.
- Bijlagen bij facturen staan alleen op de computer waar ze zijn toegevoegd: daar het archief maken. Wat ontbreekt staat in "Lees mij".
- Heeft een klant geen ander bedrijf meer, dan gaat zijn login mee weg (Cloud Function `verwijderKlantLogin`, weigert zolang hij ergens
  toegang heeft). Verwijdert een klant zelf zijn account, dan schrijft de server `accounts_verwijderd/{email}` en staat dat op het dashboard.

- `voerBedrijfWegUit` sluit eerst de toegang van de klant, vergelijkt dan nog eens met het archief en wist pas daarna; is er niets
  gewist, dan gaat de toegang weer open. Een tweede poging mag documenten missen die al weg zijn (`_allesInArchief`), nooit nieuwe
  of gewijzigde hebben. Zolang het loopt blokkeert `bedrijfWegBezig()` het wisselen van bedrijf: niet weghalen.
- De lijsten rekenen niets zelf uit: ze gebruiken dezelfde functies als de rapporten (`_factuurBoekRegels`, `_kassaBedragen`, `_bankGbDelen`, `berekenSchema`).

Het verwijderen zelf (`verwijderBedrijfCloud`):
Cloud eerst, lokaal pas bij `{ok:true}`; anders blijft het bedrijf in de lijst en kan het opnieuw.
Volgorde, elke stap alleen als de vorige gelukt is: bijlagepaden verzamelen (`listAll` op
`{bedrijf}/facturen/`, terugval op `bijlagenMeta`, plus `{bedrijf}/bonnen/` zonder terugval) → Storage + `bedrijven_toegang` bijwerken →
`toegang` → data-docs + uploads → bedrijf-doc → `data/main` als allerlaatste (zolang die bestaat
vindt `getBedrijvenLijst` het bedrijf nog). Vooraf `flushSave()`, achteraf de naam uit
`DB.kassiers[].bedrijven`. **Bekend risico:** heeft een tweede apparaat het bedrijf nog open, dan
maakt een `save()` daar `data/main` opnieuw aan — sluit het bedrijf eerst op andere apparaten.

### Instellingen per opdrachtgever (centraal register, `DB.profiel.opdrachtgevers`)
Beheerd in één scherm: de ⚙ Opdrachtgevers-modal (`modal-opdrachtgevers`), getekend door
`_tekenOpdrachtgeversModal` (state.js). Het tweede scherm in de Bedrijven-modal is nov 2026
verwijderd. Een nieuw veld moet op drie plekken mee: `_tekenOpdrachtgeversModal` (invoer),
`slaOpdrachtgeversModalOp` (opslaan — anders verdwijnt het) en `voegOpdrachtgeverModalToe`
(default-waarde).
- `eenheid` — 'uur' of 'dag' (bepaalt labels en tariefweergave, zie `eenheidInfo`)
- `tarieven[]` — vaste tarieven (`naam` + `bedrag`)
- `flexibelTarief` — kassier mag zélf het tarief invullen bij het schrijven van uren.
  Voorinvulling = het vaste tarief; wijkt het ingevulde bedrag af, dan krijgt de regel
  het label 'Eigen tarief'. Zichtbaar in het mobiele urenscherm én in de eigenaar-urenmodal.
- **Toeslag per ingave** (dec 2026, geen opdrachtgever-instelling): vinkje "Toeslag" + percentage
  VAN het tarief (150 = × 1,5) in het mobiele urenscherm én de eigenaar-urenmodal (`toggleToeslag`,
  `_leesToeslag`, kassier.js). Het verhoogde tarief (`toeslagTarief`, op centen) wordt gewoon het
  `tariefBedrag`, het label wordt "Standaard + 50% toeslag" (`toeslagLabel`) — `maakUrenFactuur` en
  de boekingen hoeven er niets van te weten (aparte regel via groepering op label|tarief). Daarnaast
  staan `toeslagPct`, `basisTarief` en `basisLabel` op de ingave voor het terugvullen bij wijzigen.
  `updateUrenItem` merget, dus bewerken stuurt die drie velden altijd mee (0 = toeslag weggehaald).
- `regelPerDienst` — factuur krijgt een regel per ingave (notitie, datum, aantal,
  tarief, bedrag) i.p.v. de standaard groepering per tarieftype. Lege notitie valt terug op
  het tarieflabel, zodat de factuur altijd geldig blijft.
- `allesOpEenRegel` (jan 2027): alle uren samen op één regel (`_voegUrenRegelsSamen`, kassier.js). Sluit `regelPerDienst` uit;
  beide zitten in één keuzelijst "Regels op de factuur". Verschillende tarieven worden 1 × het totaal (nooit een gemiddeld
  tarief: dat komt door afronding niet op het totaal uit), met de uren en prijs per tarief in de omschrijving (art. 35a Wet OB).
  `urenNaam` = de omschrijving van die regel, aan te passen per factuur in `modal-uren-factuurnr`. De factuur heeft dan geen kolom
  Uurtarief; uren × prijs staan klein onder de omschrijving (cel `{tekst, klein}` in `bouwFactuurHtml`). Die regel nooit weglaten.

### Relaties (klanten + leveranciers, `DB.profiel.relaties`, nov 2026)
Eén lijst `{naam, adres, kvk, btwnr}` per bedrijf, gedeeld door verkoop- en inkoopfacturen (facturen.js,
sectie "RELATIES"). Staat in `profiel` → synct mee met `data/main`, geen #22-uitbreiding nodig.
- `slaFactuurOp()` doet `bewaarRelatie(f)` vóór `save()` (toevoegen/bijwerken op naam, hoofdletterongevoelig;
  alleen ingevulde velden overschrijven). Beheer via 👥 Relaties (`modal-relaties`).
- Zolang `relaties` nog geen array is, leidt `getRelaties()` de lijst af uit de bestaande facturen.
- Suggesties in het naamveld = relaties + opdrachtgevers (`_relatieKandidaten`).
- **`slaBedrijfProfielOp()` bouwt `DB.profiel` opnieuw op** — elk nieuw profielveld moet daar
  expliciet meegenomen worden (zoals `opdrachtgevers` en `relaties`), anders wist opslaan het.

### Decimale invoer: komma én punt
Nederlandse gebruikers typen `7,5`, maar een `<input type="number">` weigert de komma op
mobiel. De invoervelden in het urenscherm (mobiel en eigenaar) zijn daarom `type="text"` met `inputmode="decimal"`,
en worden uitgelezen via **`parseDecimaalInvoer()`** (kassier.js). Voorinvulling toont het
getal in komma-notatie. Gebruik dit patroon voor elk nieuw bedrag-/aantalveld. De tariefvelden in het opdrachtgever-register
volgen het ook.

## Sales-module (okt 2026)
Een gebruiker met module `sales` (vinkje bij de gebruiker) vult in het Facturen-tabblad van de
kassier-app per opdrachtgever per maand één bedrag excl. BTW in; eigenaar keurt goed in
menu Van klanten → Sales (alleen zichtbaar als een gebruiker van dit bedrijf de module heeft of er
nog sales-ingaves staan, `werkMenuBij()`) en maakt per opdrachtgever per maand een factuur (`maakSalesFactuur`,
type `'sales'`, reeks `SF-`, regels aantal 1 × bedrag). Logica in kassier.js, sectie "SALES"; de
tab- en sectiezichtbaarheid in activa.js.
- **Opslag: sales-ingaves staan in `DB.uren` met `soort:'sales'`** (zelfde transactionele
  cloud-writes en security rules als uren, buiten `save()`, geen sync-uitbreiding #22). Daarom: **elke doorloop over `DB.uren`
  die uren telt/toont MOET `isSalesIngave(u)` uitsluiten** — nu in `_urenVanMaand`,
  `renderMobUrenLijst` en het mobiele dashboard. Vergeet je dat, dan telt een salesbedrag als uren.
- Boeken loopt via de gedeelde `_boekGegenereerdeFactuur()` (ook gebruikt door
  `maakUrenFactuur`); de BTW-drempel daarin moet gelijk blijven aan `draaiFactuurGBTerug()`.
- Bedragen lezen met `_parseBedragInvoer()` (snapt "2.500" = 2500), niet met
  `parseDecimaalInvoer()` (die maakt er 2,5 van).
- Factuurgegevens-dialoog `vraagUrenFactuurGegevens({type})`: alleen een bestaande factuur van
  hetzelfde type mag via het nummer vervangen worden.
- **Meerdere facturen per opdrachtgever per maand (nov 2026).** In het Salesoverzicht vink je per
  goedgekeurde ingave aan wat op de factuur komt (`_salesVink`, standaard = nog niet gefactureerd).
  De factuur legt in **`salesIds`** vast welke ingaves erop staan (`_salesFactuurVan(id)`); een ingave
  mag op maximaal één factuur staan — `maakSalesFactuur` blokkeert een selectie over twee facturen en
  een ander nummer voor al gefactureerde ingaves. Oude salesfacturen zonder `salesIds` worden alleen
  gesignaleerd (`_oudeSalesFactuur`, exacte periode, #29), nooit aan ingaves toegewezen.
  `slaFactuurOp()` bewaart `type`/`periode*`/`salesIds` bij bewerken — anders lijken de ingaves weer open.
- **Gefactureerde ingave wijzigen/verwijderen/afwijzen** → `_werkSalesFactuurBij(id, nieuweVelden|null)` bouwt
  de factuur opnieuw op (zelfde nummer/datums, `_bouwSalesFactuurEntry`) en boekt hem opnieuw via
  `_boekGegenereerdeFactuur`, of verwijdert hem als er niets overblijft. Loopt **vóór** de cloud-write van de
  ingave; faalt hij (betaald/gekoppeld, balans), dan verandert de ingave ook niet.
- Factuurdocumenten tonen bedragen via `fmt()` (€ 3.000,00), nooit `toFixed(2)`.
- Eén gebruiker mag meerdere bedragen per opdrachtgever per maand hebben, mits de **notitie** verschilt
  (`_salesDubbel` vergelijkt ook de notitie). Een ingevulde notitie vervangt op de factuurregel de
  standaardtekst volledig: de ingevulde omschrijving komt **ongewijzigd** op de factuurregel — geen
  maand en geen naam eraan plakken (zie "Wie gebruikt de app?"). Alleen bij een lege omschrijving
  valt de regel terug op "Sales-/verkoopwerkzaamheden <maand>", zodat een factuurregel nooit leeg is.
  Gevolg: art. 35a Wet OB (aard van de dienst + periode) moet in die omschrijving zelf staan.

## Kassier-app (mobiel) — wat de klant ziet
Wat een gebruiker ziet, hangt af van de modules die de boekhouder per gebruiker aanvinkt
(`modDefs` in `openGebruikerDetail`, auth.js): `dashboard`, `kassa`, `uren`, `facturen`,
`uploads` (Bonnen), `sales` en `btw`. Tabbladen bouwt `mobBouwNav()` (activa.js); de starttab
staat in auth.js. Voeg je een module of tab toe, raak dan modDefs, `mobBouwNav`, de starttab én
`mobNav()` (`allTabs`/`titels`). De Uren-tab vraagt ook `DB.profiel.urenAan`; de tab Lijsten volgt
de module `kassa`.
- **Uren óf sales, nooit allebei** (dec 2026): `kiesUrenOfSales`/`_leesModules` (auth.js) bewaken de vinkjes, `eisModule`
  (`firebase/functions/hulp.js`) weigert op de server wat niet aan staat. Uren vragen daar ook `profiel.urenAan`.
- `sales` is geen eigen tab maar zit in Facturen (in de telefoon-app straks in Uren); `btw` is een blok op het Dashboard (en toont
  daarom ook de Dashboard-tab).
- **Dashboard** (`renderMobDashboard`): jaarknoppen, jaaromzet, grafiek van 6 maanden met bedrag
  erboven, cijfers van de getikte maand, BTW per kwartaal (`_renderMobBtw`, module `btw`).
  Omzet, kosten en netto = de P&L (`plVoorMaanden`, zie #32) — dezelfde cijfers als het
  W&V-rapport. Ingediende kassalijsten staan daar pas na goedkeuring in; die tonen apart als
  "Nog goed te keuren". Aantallen (facturen, lijsten) vergelijken datums op de
  `'YYYY-MM'`-prefix, niet via `new Date()` (tijdzone).
- **BTW-blok** rekent via `berekenBtwPeriode` — exact dezelfde berekening als het BTW-rapport (#26).
- **Facturen-tab**: open, vervallen en ALLE betaalde facturen; bij open facturen
  "Betaling melden" / "Melding intrekken" (betaalmeldingen.js). Terugdraaien doet alleen de eigenaar.

## Planning
1. **Maandfacturen-mailflow** — goedgekeurde uren per beveiliger groeperen per opdrachtgever, per opdrachtgever een factuur (PDF) maken, als bijlage mailen én in Storage archiveren. Mailen via Firebase Trigger Email-extensie (schrijf doc naar `mail`-collectie; die collectie bestaat nog niet). Vereist Blaze-plan + SMTP-provider + geverifieerd afzenderdomein. PDF-library moet nog toegevoegd worden.
2. **Native klant-app (iOS + Android, Expo)** — volledige roadmap, besluiten en bestandsstructuur in
   [`docs/app-roadmap.md`](docs/app-roadmap.md). Kern (optie A, dec 2026): de app rekent niets, de desktop
   zet de cijfers klaar in een overzichtsdocument; klant-invoer loopt via Cloud Functions, nooit
   rechtstreeks in grootboek of facturen. Eerst fase 0–1 (backend veilig), dan pas de app.
   Hoe ver we zijn staat in [`docs/app-status.md`](docs/app-status.md); draai na elke afgeronde stap de
   agent `app-klaar-checker`, die dat bestand bijwerkt.

**Af sinds aug 2026:** wachtwoord-login (`inloggenMetWachtwoord`, `wachtwoordResetten` in
firebase-config.js) — magic-link is volledig verwijderd.

## Accounts en uitnodigen (dec 2026)
Klanten registreren zichzelf niet meer. De eigenaar voegt een gebruiker toe (`voegKassierToe`) en stuurt
zelf de **uitnodigingslink** (`maakUitnodigingslink` → Cloud Function `uitnodigingscode`, `firebase/functions/index.js`,
regio europe-west1; één keer te gebruiken, ongeveer een uur geldig). De knop "Stuur wachtwoordmail"
(`FBAuth.nodigUit` → `maakAccount`) is de tweede weg: die mails kwamen dec 2026 niet betrouwbaar aan. Wie via die link een wachtwoord kiest, heeft meteen een bevestigd adres.
- **Elke login loopt via `naInloggen()`** (auth.js): niet bevestigd → bevestigscherm, anders de kiezer.
  Na elke `await` in die flow eerst `_nogIngelogdAls(email)`: iemand kan intussen uitgelogd zijn.
- **`behandelMailLink()`** vangt `?mode=…&oobCode=…` af vóór het sessieherstel (kassier.js). De code blijft
  in de adresbalk tot hij gebruikt is, zodat verversen kan.
- De functions eisen dat de eigenaar zelf een bevestigd adres heeft. Live sinds 25 dec 2026. Uitrollen, altijd
  op naam en pas na akkoord: `npm run firebase -- deploy --only functions:maakAccount,functions:accountStatus,functions:uitnodigingscode --project prod`.
- `syncToegangVoorEmail()` geeft `false` als er iets niet is weggeschreven; meld dan nooit succes.
- **Proefdraaien zonder echte data:** `npm run emulator`, dan `npm run emulator:seed`, dan de app op localhost
  met `?emulator` achter het adres. Zonder `?emulator` praat localhost met de ECHTE database.
  `npm run test:functions` test de functions.

## Security rules
Alles van Firebase staat in de map `firebase/`: `firestore.rules`, `storage.rules`, `functions/`, `firebase.json` en
`.firebaserc`. De Firebase CLI werkt alleen vanuit die map; `npm run firebase -- <opdracht>` in de hoofdmap doet dat.
Alleen `src/js/basis/firebase-config.js` staat bij de app. Ze zijn NIET automatisch
actief: een wijziging moet gepubliceerd worden (Console → Firestore → Regels, of later
`npm run firebase -- deploy --only firestore:rules --project prod`). De Firebase-config in
`firebase-config.js` is openbaar, dus alleen de live regels beschermen de data.
- **Live sinds 2026-12-30 = exact `firestore.rules` op `main`** (nagelezen na publicatie: een
  tweede deploy meldt "already up to date"). Wijzig je `firestore.rules`, publiceer
  dan meteen en lees de live versie na — anders lopen repo en live weer uit elkaar.
- Het project staat in de Console onder een **ander Google-account dan de app-eigenaar**
  (in de Console-URL `/u/1/`), en sinds 25 dec 2026 op **Blaze**. De Firestore-database staat in `eur3`.
  Storage staat sinds 25 dec 2026 aan (`boekhouding-6bcfe.firebasestorage.app`, europe-west1), met `storage.rules`
  uit de repo live. Wijzigen: `npm run firebase -- deploy --only storage --project prod`.
- **Tests:** `npm run test:rules` (emulator, Java nodig) controleert de regels, inclusief wat de
  klant-app moet kunnen. `RULES_FILE=<pad> npm run test:rules` test een andere versie (bv. een
  kopie van wat live staat). Zie `tests/rules/` en `docs/app-roadmap.md` (fase 0/1).

Wat de regels toestaan, kort:
- Hoofdeigenaar (`ymeraldo@hotmail.com`, hardgecodeerd op drie plekken — wijzig je het adres,
  wijzig het overal) mag alles.
- Een kassier mag alleen bij bedrijven waar zijn e-mail in `bedrijven/{bedrijf}/toegang/lijst`
  (veld `emails`) staat, en mag daar alleen LEZEN. Alles wat hij indient gaat via de Cloud Functions.
  Geef een klant nooit schrijfrecht terug; een nieuwe klantactie = een nieuwe function.
- Storage: alleen de hoofdeigenaar, op `{bedrijf}/facturen/{pad=**}` en `{bedrijf}/bonnen/{pad=**}`. De `**` is nodig voor
  `listAll` bij bedrijf verwijderen (okt 2026) — terugzetten naar `{factuurId}/{bestand}` breekt
  het opruimen van oude bijlagen (er is dan een terugval, maar die mist losse bestanden).

Twee dingen om te weten bij het aanpassen:
- `laadAlles()` leest zes documenten in één `Promise.all` (bonnen bewust niet: die bevatten foto's). Weiger je
  er één, dan faalt het laden van dat bedrijf volledig — niet gedeeltelijk.
- `initLogin()` draait VÓÓR het inloggen en leest dan bedrijfsdata. Met regels actief worden die
  reads geweigerd; dat is opgevangen (`.catch(()=>{})` in `laadKassiersVoorLogin()` en
  `laadBedrijfNamenUitFirebase()`, try/catch in `syncBedrijvenVanuitFirebase()`) en het
  loginscherm valt terug op de localStorage-cache. Haal die vangnetten dus niet weg.

## Veelgemaakte fouten — NOOIT HERHALEN

_De nummers zijn vaste referenties (code-commentaar en agents verwijzen naar "#15", "#22" enz.) —
niet hernummeren. Daarom staat #6 na #9 en bestaat #12 niet._

### 1. `function` / `async` keyword valt weg bij PowerShell-vervanging
Bij elke string replace in PowerShell moet je de volledige regel inclusief `function` of `async function` in zowel `$old` als `$new` zetten. Controleer altijd daarna met `grep -n "^ function \|^ async "` of er regels zijn met een spatie voor `function`.

### 2. Mixed line endings in index.html
Het bestand heeft gemengde CRLF/LF-regels. Verifieer altijd met `cat -A` of `Format-Hex` welk einde de doelregel gebruikt vóór je een replace doet. Gebruik de juiste `$nl`.

### 3. Functies die verdwijnen tijdens edits
Bij een grote string-replace kan een omliggende functie per ongeluk meegenomen worden. Altijd na elke edit `grep -n "function naam"` draaien om te bevestigen dat de definitie nog bestaat.

### 4. Nooit dubbele Service Worker registraties
Er mag maar één `navigator.serviceWorker.register()` in de codebase staan — staat in `src/js/basis/ui.js` bovenaan. Check altijd met `grep -rn "serviceWorker.register"` voor én na een SW-edit. De registratie bevat ook een `controllerchange`-listener die de pagina automatisch herlaadt als een nieuwe SW activeert.

### 5. Checks na elke wijziging — vanuit de hoofdsessie
Na elke edit: `node --check` op de gewijzigde JS, en dan de agents uit de tabel "Verplichte
combinaties" in `.claude/agents/code-check.md` **rechtstreeks vanuit de hoofdsessie** starten
(parallel waar het kan). Een subagent kan zelf géén subagents starten — `code-check` kan dus niet
naar js-checker/css-checker delegeren (gebleken okt 2026); hij doet de JS/CSS-basischecks zelf.
**Zuinig met tokens (dec 2026):** de hoofdsessie is de hoofdagent. Start een agent alleen als een bestand uit zijn
rij in die tabel echt is gewijzigd, één keer als de wijziging af is (niet per edit), en laat hem alleen die diff bekijken.
Na een fix op zijn bevindingen niet opnieuw alles draaien, alleen de agent van wie de bevinding was.
Doel is altijd 0 fouten vóór de push. Logica die je in Node kunt draaien (berekeningen,
rapportbedragen): test hem ook echt met voorbeelddata, oud vs nieuw.

### 7. Sessie altijd starten vanuit de juiste map
Open Claude Code altijd met `Ysboekhouding/` als werkmap, niet de bovenliggende map.
De agents uit `.claude/agents/` horen bij die map. Er zijn bewust geen automatische agent-hooks meer (dec 2026): die
startten bij elke losse edit meerdere agents en kostten veel tokens. De hoofdsessie start ze zelf, zie #5.

### 8. `verrijkActieveKassier()` — altijd `.email` als lookup-sleutel, nooit `.naam`
Na de eerste aanroep van `verrijkActieveKassier()` is `_actieveKassier.naam` de weergavenaam (bijv. "Jan"), NIET het e-mailadres. Elke volgende lookup op `.naam` zoekt dan op "Jan" in `DB.kassiers`, vindt niets, en retourneert `false` → module-wijzigingen propageren nooit naar de ingelogde kassier op andere apparaten of browsers.
Gebruik altijd: `const email = String(_actieveKassier.email || _actieveKassier.naam || '').toLowerCase();`
en zoek op `x.email`, nooit op `x.naam`.

### 9. PWA blijft in geheugen — Firestore listener vuurt niet opnieuw
iOS en Android houden een PWA in het geheugen wanneer de gebruiker wisselt van app. De pagina wordt NIET herladen, dus `onAuthStateChanged` en `kiesBedrijfNaLogin()` worden niet opnieuw aangeroepen. De Firestore realtime listener herstart WEL, maar vuurt niet opnieuw als er ondertussen niets veranderd is in Firebase — waardoor de kassier verouderde data ziet.
Oplossing: gebruik altijd een `visibilitychange`-listener voor acties die vers moeten zijn bij foreground-switch (bijv. kassier-modules herladen). Nooit vertrouwen op de Firestore-listener alleen voor PWA-correctheid.
Zie: `kassier.js` → `document.addEventListener('visibilitychange', ...)`.
Bij elke nieuwe feature die data toont die een ander apparaat kan wijzigen: controleer of er een `visibilitychange` handler nodig is.

### 6. Browser cache ≠ server cache
`<meta http-equiv="Cache-Control">` tags werken niet als de browser al een gecachte versie heeft. De echte oplossing is `sw.js` (Service Worker): JS en CSS haalt die ALTIJD vers van het netwerk (`cache:'no-store'`, nooit gecachet), HTML network-first met cache alleen als offline-fallback. `CACHE_NAME` ophogen is daardoor alleen nodig als je het gedrag van `sw.js` zelf verandert. Nooit zeggen "hard refresh lost het op" voor klanten — zij weten dat niet. Na een push staat de nieuwe versie pas live als GitHub Pages klaar is (meestal < 1 min).

### 10. Na elke boekhoudkundige actie altijd js-checker + boekhoud-checker aanroepen
Elke functie die een factuur aanmaakt, grootboeksaldi wijzigt, BTW berekent of verkoop/inkoop opslaat
MOET gecontroleerd worden door zowel `js-checker` als `boekhoud-checker`.
Dit geldt voor: `facturen.js`, `btw-rapport.js`, `bank.js`, `state.js`, `activa.js` én **`kassier.js`**
(want `maakUrenFactuur()`/`maakSalesFactuur()` doen grootboekboekingen).
De verplichte combinaties staan in `.claude/agents/code-check.md`.

### 11. `maakUrenFactuur()` / `maakSalesFactuur()` — factuurstelsel vereist drie grootboekboekingen
Beide boeken via de gedeelde `_boekGegenereerdeFactuur()` (kassier.js). Bij het aanmaken MOETEN deze boekingen plaatsvinden:
- **Debet Debiteuren (1300)** += totaalIncl
- **Credit Omzet** (type='omzet') += subtotaalExcl
- **Credit BTW te betalen (1510**, fallback 1530) += btwBedrag (alleen als `!zonderBtw && btwBedrag > 0.01`)
Boekingen gaan via `DB.grootboek` saldo-updates, daarna `save()`.
`btwBedrag` **en `btwTarief`** moeten ook opgeslagen worden in de `DB.verkoop`-entry: `btwBedrag`
voor het terugdraaien bij verwijderen, `btwTarief` omdat de BTW-aangifte een OUDE uren-factuur anders
niet kan indelen in rubriek 1a/1b (die hebben geen `regels`, alleen `totaalExcl`; nieuwe uren- en
salesfacturen hebben wél `regels`).

### 13. Kassier kan bedrijvenlijst niet lezen — weergavenamen laden aparte stap
`laadBedrijfNamenUitFirebase()` loopt over `getBedrijven()` (de eigenaar-lijst). Kassiers mogen de
volledige `bedrijven`-collectie niet lezen in Firestore, dus `_bedrijfNamen[sleutel]` wordt nooit
gevuld voor kassier-bedrijven → kassier ziet de interne aanmaak-sleutel i.p.v. de weergavenaam.
Fix: in `toonBedrijfsKiezer()` (auth.js) ontbrekende namen alsnog laden via `fbAanroep(fb=>fb.laadAlles(b))`
voor elk bedrijf uit `res.bedrijven` dat nog niet in `getBedrijfProfielNamen()` staat.
Pas `toonBedrijfsKiezer()` nooit aan zonder dit laadblok intact te houden.

### 14. `DB.uren` is een platte array — gebruik nooit `.items`
`laadAlles()` en `luisterAlles()` in `firebase-config.js` retourneren `uren` al als array
(`urSnap.data().items||[]`). Lokaal wordt `DB.uren` ook als array bijgehouden (`DB.uren.push(ingave)`).
Gebruik dus altijd `DB.uren||[]`, nooit `DB.uren?.items||[]` of `DB.uren.items` — `.items` is altijd `undefined`.

### 15. Opslaan mag NOOIT verdwijnen bij bedrijf wisselen (bevestigde seriële cloud-save)
De cloud-save in `state.js` is bewust bevestigd en serieel. Deze garanties mogen nooit teruggedraaid worden (bug juli 2026: "verwerk bankregels → wissel bedrijf → wijziging weg, en later dook een oudere versie weer op"):
- `saveCloud()` pint bedrijf + data VAST bij het inplannen (`_pendingSaveData = { bedrijf: huidigBedrijf, data: _bouwSaveData() }`) — nooit pas bij het afvuren van de timer.
- `_kickSave()` schrijft serieel via `_saveInFlight` (één write tegelijk; nieuwere versie erachteraan; bij faal terug in de wachtrij, geen auto-retry-lus).
- De bedrijfswissel doet `await flushSave()` als ALLEREERSTE statement, vóór listeners stoppen / DB legen / `huidigBedrijf` wisselen. Deze `await` mag nooit weg. (Staat sinds de refactor in `_wisselBedrijfKern()`; `wisselBedrijf()` is de try/finally-wrapper eromheen.)
- `flushSave()` draait ook op `visibilitychange` (hidden) en best-effort op `beforeunload`.
- `verwerkCloudData()` negeert inkomende Firebase-snapshots zolang `_heeftOnbevestigdeSave()` true is. De oude tijd-gok `_recentlySaved`/`_syncBezig`/`_pendingSave`/`_doSaveCloud` is verwijderd en mag NIET terugkeren.
- `_bouwSaveData()` stuurt `imports` mee (anders wist `slaAllesOp()` de afschriftgeschiedenis, want die `.set()` overschrijft het hele doc).
Controleer dit met de `sync-checker` agent (punt 8) na elke wijziging aan de save/load-flow.

### 16. CSV-import duplicaatdetectie is een MULTISET, geen "bestaat er één identieke?"
In `bank.js` → `bevestigImport()`: twee ECHTE betalingen van hetzelfde bedrag op dezelfde dag met dezelfde omschrijving zijn GEEN dubbelen en moeten allebei geïmporteerd worden. Sla een rij alleen over als er nog een BESTAANDE identieke transactie "over" is (her-import van hetzelfde bestand). Gebruik een telling (`bestaandTeller[sleutel]--`), nooit `DB.transacties.some(...)` — dat laatste gooit legitieme dubbele betalingen binnen dezelfde import weg. Rijen binnen één CSV mogen elkaar nooit als duplicaat zien.

### 17. Grootboeksaldo-conventie: credit-normale rekeningen worden POSITIEF bewaard
De hele app (`renderBalans`, `checkBalansEvenwicht`, factuurboekingen) bewaart passiva, eigen_vermogen en omzet als POSITIEVE credit-saldi; activa en kosten als positieve debet-saldi. De balansvergelijking is `totActiva == totPassiva + totEV + totOmzet − totKosten` (kale som van `g.saldo`, geen sign-flip).
Elke boeking die grootboeksaldi muteert via debet/credit MOET het teken op rekeningtype baseren — nooit blind `debet? +bedrag : −bedrag` voor álle rekeningen (dan wordt een credit op eigen vermogen/passiva/omzet als minbedrag opgeslagen en klopt de balans niet). Gebruik `_memSaldoEffect(g, dc, bedrag)` in `btw-rapport.js`. Memoriaalboekingen slaan de toegepaste mutatie op als `r.effect`; `verwijderMemoriaal()` draait terug met `r.effect` en valt terug op de oude formule voor pre-fix boekingen (die fallback NOOIT verwijderen als "dode code" — bestaande gebruikersdata heeft boekingen zonder `.effect`). Contra-activa (accum afschrijving, type passiva) wordt in `renderBalans` via `Math.abs` getoond.

### 18. Bankkoppeling boekt ALTIJD via `_boekTegenrekening()` — BTW-richting + teken
Elke koppeling van een banktransactie aan een grootboekrekening in `bank.js` (`inlineBevestig` enkel + split, `snelKoppelGB`, `bevestigKoppeling`, `bevestigBulkKoppeling`) MOET `_boekTegenrekening(g, bedrag, btwTarief)` gebruiken — nooit met de hand `g.saldo += bedrag` + losse BTW-boeking. Die losse varianten liepen mis met drie fouten tegelijk:
- BTW-bedrag met een haakjesfout (`...))*100)/100` → gaf voor €15 @ 9% −13,61 i.p.v. +1,24;
- BTW altijd naar de eerste BTW-rekening (1500, activa) i.p.v. richting-afhankelijk: ontvangst → 1510 'te betalen' (passiva), uitgave → 1500 'te vorderen' (activa);
- vol bedrag i.p.v. excl. op de rekening, én geen teken op rekeningtype → een uitgave op een kostenrekening werd negatief → balans ~2× scheef.
`_boekTegenrekening` doet: excl. op de rekening met teken via type (credit-normaal = omzet/passiva/eigen_vermogen → +excl; anders −excl), en het BTW-deel op de richting-juiste BTW-rekening. Bij een gesplitste koppeling moeten de deelbedragen samen exact het bankbedrag dekken vóór er geboekt wordt. Controleer met `node` dat elke variant op €0 balansverschil uitkomt. Zie boekhoud-checker Check 9 en #17.
**Terugdraaien MOET spiegelen:** ontkoppelen/verwijderen (`draaiBoekingTerug` in bank.js) draait een grootboek-koppeling terug via `_boekTegenrekening(g, bedrag, btwTarief, -1)` (de `mult=-1` variant) — nooit met `g.saldo -= bedrag` (vol bedrag, geen BTW). Dat laatste liet bij verwijderen een verschil staan (excl + BTW) waardoor de balanscontrole de verwijdering blokkeerde. De BTW-richting blijft op het originele `bedrag` bepaald, zodat terugdraaien dezelfde BTW-rekening raakt. Oude boekingen zonder `t.tegenrekeningId`/`t.btwTarief` vallen terug op `g.saldo -= bedrag` (zo zijn ze destijds geboekt).

### 19. Grootboekkaart = read-only reconstructie, sluit altijd op `g.saldo`
De grootboekkaart (drill-down vanuit Balans, P&L en de Grootboek-tab) is een READ-ONLY weergave in `btw-rapport.js` — de wéérgave muteert NOOIT saldi.
**Eén uitzondering: `gbkVerwijderPost()` / `gbkVerwijderPaar()`** (aug 2026). Zie #19b hieronder; alle andere code in de kaart blijft read-only. `bouwGrootboekkaart(gbId)` reconstrueert de boekingen per rekening uit de bestaande data:
- **Facturen** (`DB.verkoop`/`DB.inkoop`): omzet/kosten via `_factuurBoekRegels(f, type)` — dezelfde helper
  als `balansAudit`, die spiegelt hoe facturen.js/kassier.js boeken: per regel naar `r.gbId`, regel zonder
  `gbId` → eerste omzet-/kostenrekening, factuur zonder `regels` (oude urenfactuur) → `totaalExcl` in één
  keer. Nooit alleen op `r.gbId` filteren: dan belandt die omzet als "Niet-toegewezen" restpost op de kaart
  (okt 2026: € 1.244,62 op 4000). Bedragen ONafgerond optellen, alleen het eindtotaal afronden — halve
  centen (8,5 × tarief) gaven anders een vals auditverschil van € 0,01. Debiteuren 1300 / crediteuren 2100 = totaalIncl, BTW naar 1510/1530 (verkoop) of 1500/1520 (inkoop) = btwBedrag.
- **Banktransacties**: de bankrekening zelf (`t.bankGbId`) = bedrag; directe grootboek-koppeling (tegenrekening via `t.tegenrekeningId`, anders `t.gekoppeldAan` startsWith `nr — `) excl. BTW via `t.btwTarief`, met teken op rekeningtype; factuurbetaling boekt 1300/2100 af. Ook splitsingen, de BTW van een bankkoppeling, privé en betalingsverschillen staan er per stuk op (jan 2027), met `_bankGbDelen`/`_bankExclSigned`. Mutaties (`bouwMutatiesLijst`) is de som van alle kaarten, dus een boeking die de kaart mist, staat daar zonder datum.
- **Memoriaal**: `r.gbId` met `r.effect` (exacte mutatie); fallback via `_memSaldoEffect(g, r.dc, r.bedrag)` — NOOIT naïef `dc?bedrag:-bedrag`, want dat geeft credit-normale rekeningen (omzet/passiva/EV) het verkeerde teken.

`effect` = de ondertekende mutatie op het saldo van díe rekening (credit-normale rekening → +excl, anders −excl). Is iets niet te herleiden (verwijderde rekening, heel oude koppeling), dan wordt een **sluitregel "Niet-toegewezen / correctie"** = `g.saldo − som(effecten)` toegevoegd, zodat de kaart ALTIJD eindigt op het echte rekeningsaldo. `g.saldo` blijft de bron van waarheid; de kaart mag daar nooit overheen schrijven.
Ingangen: `openGrootboekkaart(gbId)` (modal `#modal-grootboekkaart` in index.html) vanuit klikbare Balans-regels, per-rekening P&L-rijen (`rij(...,gbId)`) en de "Kaart"-knop in `renderGB`. Regels zijn doorklikbaar via `gbkOpenBron()` naar de factuur/bank/memoriaal. Wil je ooit exacte cent-precisie (ook splitsingen), vervang dit door een echt grootboek-logboek (aanpak B) — dat raakt wél alle boekingscode.

### 19b. `gbkVerwijderPost()` / `gbkVerwijderPaar()` — de enige toegestane saldocorrecties zonder brondocument
De sluitregel "Niet-toegewezen / correctie" op een grootboekkaart is geen boeking maar een
restpost: `g.saldo − som(herleidbare effecten)`. Staat daar een bedrag dat uit geen enkele
factuur, bankregel of memoriaalboeking komt, dan staat de balans dáármee scheef en is dat met
een normale boeking niet te repareren — een sluitende tegenboeking verandert debet en credit
even veel en verschuift het verschil alleen. Alleen een eenzijdige correctie op de rekening
waar de restpost op staat haalt hem weg.

`gbkVerwijderPost(i)` doet dat, met de balans zelf als enige poortwachter:
1. Alleen posten **zonder `ref`** (geen bron). Posten mét bron krijgen "Naar bron" — daar
   verwijder je ze, zodat de tegenboeking meegaat. Het saldo-effect losweken van een nog
   bestaand brondocument lost niets op: bij de volgende reconstructie staat er gewoon weer
   een sluitregel van hetzelfde bedrag.
2. **Simuleer eerst**: `g.saldo -= effect`, `_balansVerschil()` opnieuw, en het saldo
   ALTIJD terugzetten — ook bij annuleren. Alleen doorlaten als het verschil daarna
   ≤ €0,005 is. Sluit de balans na de enkele post niet, dan zoekt hij een tegenhanger op een
   andere rekening (`_paarKandidaten`, keuze via `gbkToonPaarKeuze`); `gbkVerwijderPaar()` corrigeert
   dan beide rekeningen in één `saldocorrectie` met twee regels. Geen kandidaat = gaat niet door.
3. `effect` zit al in `g.saldo`-eenheden (het komt uit `werkelijk − som`), dus er is géén
   type-vertaling nodig zoals bij `_memSaldoEffect`. `g.saldo -= effect` klopt voor zowel
   debet- als credit-normale rekeningen. Gebruik hier nooit alsnog `_memSaldoEffect`.
4. Auditspoor in `DB.memoriaal` met **`type:'saldocorrectie'`**, regel zonder `effect`-veld.

**`saldocorrectie` MOET overal uitgesloten worden waar `DB.memoriaal` gereconstrueerd wordt**,
want de mutatie zit al in `g.saldo`; meetellen laat hem dubbel wegen en geeft direct een nieuwe
sluitregel van hetzelfde bedrag. Nu uitgesloten in `balansAudit`, de P&L-reconstructie,
`bouwGrootboekkaart` en de BTW-aansluitcontrole `_btwGeboektInPeriode`. Voeg je een nieuwe memoriaal-doorloop toe, sluit dit type dan ook uit.
(Niet nodig in `voerJaarafsluitingUit` — die telt rechtstreeks `g.saldo` op, waar de correctie
al in verwerkt zit — en in `berekenBtwPeriode` (BTW-aangifte), die geen memoriaal leest.)

`verwijderMemoriaal()` **blokkeert** dit type, net als `jaarafsluiting` en `afschrijving`. De
regel heeft bewust geen `effect`, en de terugdraai-fallback gaat ervan uit dat de vooruit-boeking
optélde — terugdraaien zou de aftrekking dus een tweede keer toepassen. Die blokkade nooit weghalen.

Dit doorbreekt bewust "elke boeking raakt minstens twee rekeningen" (#21.1). Dat mag hier omdat
de invariant die het écht moet bewaken — `Activa = Passiva + EV + (Omzet − Kosten)` — vooraf
wordt gecontroleerd en de ingreep die invariant juist herstelt.

### 20. P&L is categorie-gebaseerd uit ALLE bronnen (niet alleen facturen)
`berekenPLVoorPeriode` (btw-rapport.js) bouwt `omzetPerRek` en `kostenPerRek` per grootboekrekening uit drie bronnen samen — nooit meer alleen verkoop-/inkoopfacturen:
1. **Facturen**: via `_factuurBoekRegels(f)` — precies zoals geboekt. **Altijd op factuurdatum, ook
   bij het kasstelsel**: dat is een BTW-regeling (`berekenBtwPeriode` volgt wél de betaaldatum),
   de winst hoort bij het jaar waarin de omzet ontstaat. Gebruik hier nooit `_getBetaaldRatio`.
2. **Directe bankkoppelingen** (`t.gekoppeldType==='grootboek'`): rekening via `t.tegenrekeningId` (of `t.splitsRegels` bij een gesplitste koppeling), anders fallback op de `gekoppeldAan`-tekst; bedrag EXCL. BTW via `t.btwTarief` (0% voor oude data), **met teken** (`_bankExclSigned`): omzet `+excl`, kosten `−excl` — exact zoals `_boekTegenrekening` het saldo muteert. Een terugbetaling op een kostenrekening verlaagt dus de kosten, een creditering op omzet de omzet. (Tot okt 2026 telde alleen "ontvangst op omzet / uitgave op kosten" en week de P&L af van het grootboek.) Balansrekeningen tellen niet mee.
3. **Memoriaal** (`m.type` niet `jaarafsluiting` of `saldocorrectie`): per regel via `r.gbId`.
`totOmzet`/`totKosten` = som van de maps. `renderPL` toont elke rekening als eigen klikbare regel (→ grootboekkaart, #19).

Nieuw opgeslagen bij het koppelen (bank.js): `t.tegenrekeningId` + `t.btwTarief` (enkel-rekening) en `t.splitsRegels` (gesplitst). Nodig voor exacte, BTW-vrije P&L én grootboekkaart. Voeg dit toe bij ELKE nieuwe grootboek-koppeling.

**KRITIEK — memoriaal-fallback**: waar `r.effect` ontbreekt (`kassalijst`-boekingen uit `keurKassaGoed`, en oude `opening_saldo`-regels van vóór de fix — `slaGBOp` en `voegBankToe` zetten `effect` nu wél) MOET de reconstructie het teken via `_memSaldoEffect(g, r.dc, r.bedrag)` bepalen, nooit via het naïeve `r.dc==='debet'?bedrag:-bedrag`. Anders krijgt een credit op een omzet-/passiva-/eigen-vermogenrekening het verkeerde teken (kassa-omzet gaat dan omlaag i.p.v. omhoog). Zet bij voorkeur `r.effect` al bij het aanmaken van memoriaalregels (zoals `slaMemoriaalOp` doet). Zie boekhoud-checker Check 10.

### 21. Het boekhoudmodel — kerninvarianten (overzicht)
Elke boeking/terugdraai/rapportage moet hieraan voldoen. Wijkt code hiervan af, ook als het "toevallig" balanceert, dan is dat fout. Laat de `boekhoud-checker` dit verifiëren na elke wijziging aan `bank.js`, `facturen.js`, `btw-rapport.js`, `kassier.js`, `activa.js` of `state.js`.
1. **Dubbel boekhouden**: som debet = som credit → `Activa = Passiva + EV + (Omzet − Kosten)` klopt altijd; `checkBalansEvenwicht()` bewaakt en blokkeert.
2. **Saldo-conventie** (#17): debet-normaal (activa, kosten) stijgt bij debet; credit-normaal (passiva, eigen_vermogen, omzet) stijgt bij credit; teken altijd op rekeningtype.
3. **Alleen excl. BTW = omzet/kosten (P&L)**; BTW is een balanspost. Uitgave: Debet kosten (excl.) + Debet 1500 BTW te vorderen / Credit bank (incl.). Ontvangst: Debet bank (incl.) / Credit omzet (excl.) + Credit 1510 BTW te betalen. Omzet-BTW→1510, kosten-BTW→1500 (#18).
4. **Terugdraaien = exacte spiegel** (#18): boeken + verwijderen = netto €0 op ELKE geraakte rekening. Bank-grootboek via `_boekTegenrekening(...,-1)`; factuur via `boekFactuurTegenboeking(...,'draai')`; memoriaal via omgekeerde `r.effect`. Nooit het volle bedrag i.p.v. excl. terugdraaien, en de BTW-rekening MOET mee.
5. **Balans ↔ P&L ↔ grootboek gelijk**: het P&L-resultaat (reconstructie, excl. BTW) moet gelijk zijn aan de resultaat-beweging in het grootboek (balans). Wijken ze af, dan is er een booking-/terugdraai-bug of vervuilde data — dit is de belangrijkste stille-fout-detector, want een verkeerde BTW-/tekensplitsing valt bij één boeking niet op maar stapelt op. Het excl.-bedrag op de rekening moet identiek zijn aan wat de P&L uit `t.btwTarief` afleidt.

### 22. Elk veld dat `save()` wegschrijft MOET `verwerkCloudData()` ook inlezen
De schrijf-set (`_bouwSaveData()` in state.js → `slaAllesOp()` in firebase-config.js) en de
lees-set (`laadAlles()`/`luisterAlles()` → `verwerkCloudData()`) moeten veld voor veld identiek
zijn. Voeg je een veld aan `DB` toe dat gepersisteerd moet worden, dan raak je **zes** plekken:
`_bouwSaveData`, `slaAllesOp`, `laadAlles`, `luisterAlles`, `verwerkCloudData` én `maakBedrijf`
(initiële waarde), plus de resets in de initiële `DB`-declaratie, `loadLokaal()` en `_wisselBedrijfKern()`.

Een veld dat wél geschreven maar niet gelezen wordt, geeft **actief dataverlies**, niet alleen
stale data: `slaAllesOp()` doet `.set()` zonder merge op `data/main`, dus een apparaat dat het veld
niet kent schrijft de lege standaardwaarde over de echte data van een ander apparaat heen. Zo ging
`imports` verloren (juli 2026: importgeschiedenis weg op laptop 2 → geen "Verwijder import"-knop,
en de eerstvolgende save wiste de geschiedenis ook voor laptop 1).
Andersom — geschreven naar localStorage maar nooit naar Firebase — geeft stille apparaat-lokale
opslag (`btwNotities`, zelfde ronde gefixt). Let op het juiste type-default: `{}` voor objecten
zoals `btwNotities`, `[]` voor arrays. Laat de `sync-checker` de lijst na elke uitbreiding
opnieuw veld-voor-veld vergelijken.

**Bewuste uitzondering: `uren`.** Dat veld wordt wél gelezen (`laadAlles`, `luisterAlles`,
`verwerkCloudData`) maar NIET door `save()` geschreven — net als het doc `kassierboekingen` staat
het buiten `_bouwSaveData()`/`slaAllesOp()`. De sync-checker moet dit als correct zien, niet als
asymmetrie. Lezen-zonder-schrijven is hier veilig omdat geen enkele `save()` het doc overschrijft;
elke uren-/sales-wijziging loopt via de transactionele losse writes (zie Architectuur).

### 23. De `profiel`-guard in `verwerkCloudData()` is OPZETTELIJK — niet "opruimen"
```js
if(d.profiel && Object.keys(d.profiel).length) DB.profiel=d.profiel;
```
Dit ziet eruit als een schending van "cloud wint altijd" (#15) en is al eens als zodanig
aangemerkt, maar de asymmetrie is correct en moet blijven. Voor `profiel` is "leeg" nooit een
geldige waarheid: `maakBedrijf()` schrijft altijd 4 keys, `slaBedrijfProfielOp()` altijd ~18 keys —
ook als de gebruiker elk veld leegmaakt blijven de keys bestaan. Een leeg `d.profiel` betekent dus
"main-doc ontbreekt of is legacy", niet "de eigenaar heeft het profiel gewist".
Maak je dit onvoorwaardelijk, dan wist de eerstvolgende snapshot het lokale profiel, schrijft dat
naar localStorage, en pusht de volgende `save()` een leeg profiel via `.set()` zonder merge →
definitief weg op alle apparaten. Met de guard heelt zo'n bedrijf juist vanzelf bij de volgende save.
`kiesBedrijfNaLogin()` (auth.js) heeft dezelfde guard — die twee moeten gelijk blijven.
Voor `kassiers` geldt het omgekeerde: daar is een lege cloud-lijst wél de waarheid, dus daar is de
onvoorwaardelijke overschrijving terecht (#15).

### 24. Balansfout bij een correcte boeking = verkeerd `type` op een grootboekrekening (DATA, niet code)
Boekingen zoeken rekeningen op **nummer** (`find(g=>g.nummer==='1300')`), maar `checkBalansEvenwicht()`
(state.js) en `renderBalans` groeperen op **`g.type`**. Die twee zijn niet aan elkaar gekoppeld: een
rekening met het juiste nummer maar een verkeerd `type` laat een correcte boeking aan de verkeerde
kant van de balans landen → "Boekhoudkundige fout" terwijl de code niets fout doet. Sinds de fix
weigert `slaGBOp()` een afwijkend type op een standaardnummer uit `DEFAULT_GB`, en `herstelGBTypes()`
(state.js) zet het bij elke load terug. Eigen nummers mogen elk type hebben — dáár kan dit nog optreden.

**Zoek dus eerst in de data, niet in de code.** Diagnose vanuit de alert-tekst zelf:
1. **Tel beide kanten op.** Is `Activa + (Passiva+EV+Resultaat)` gelijk aan de som van alle bedragen
   die de boeking zou maken, dan zijn álle boekingen gedaan en staat er alleen iets aan de verkeerde
   kant. Ontbreekt er juist een bedrag in het totaal, dan is een rekening niet gevonden (lookup faalt,
   nummer bestaat niet) — dát is wél een codeprobleem.
2. **Een bedrag X aan de verkeerde kant telt dubbel door**: `verschil = 2 × Σ(verkeerd geplaatste bedragen, getekend)`.
   Deel het verschil door 2 en zoek welke boekingsbedragen daarop uitkomen.
3. Bevestig met `console.table(DB.grootboek.map(g=>({nr:g.nummer,naam:g.naam,type:g.type,saldo:g.saldo})))`.

Praktijkgeval (aug 2026) — verkoopfactuur €75 excl. + 21% BTW: alert gaf Activa €15,75,
Passiva+EV+Resultaat €165,75, verschil €150,00. Som = €181,50 = 90,75 + 75 + 15,75 → alle drie de
boekingen gedaan. `2 × (90,75 − 15,75) = 150` → Debiteuren (1300, €90,75) stond aan de credit-kant en
BTW te betalen (1510, €15,75) aan de activa-kant: hun `type` was in de bedrijfsdata verwisseld.
`DEFAULT_GB` in state.js was correct (1300 = `activa`, 1510 = `passiva`); de types waren via
Grootboek → bewerken verkeerd gezet. Fix = types goedzetten, niet de boekingscode aanpassen.

Zie boekhoud-checker Check 11 voor de verplichte nummer↔type-koppeling.

### 25. Standaard BTW per grootboekrekening (`g.btwStandaard`) is een VOORINVULLING, geen boekregel
Elke grootboekrekening kan een standaard BTW-tarief hebben voor het bank verwerken (aug 2026,
gebouwd omdat de eigenaar de BTW-knop bij omzet vergat aan te klikken):
- **Veld**: `g.btwStandaard` = `null`/afwezig (geen standaard) of `0`/`9`/`21`. Ingesteld via
  Grootboek → rekening bewerken (`#gb-btw-standaard` in index.html, gelezen/geschreven in
  `openGBModal`/`slaGBOp`, btw-rapport.js). Zit ín de grootboek-objecten, dus synct automatisch
  mee met `DB.grootboek` — géén aparte sync-uitbreiding nodig (#22 geldt hier niet).
- **Toepassing in bank.js** via helper `_gbBtwStandaard(g)` (null = geen standaard) op:
  het inline-koppelformulier (`iwGbGekozen` → `setBTW(tId,std,true)` zodra een rekening
  gekozen wordt), splitsregels (`splitsGbGekozen` → `setSplitsBTW(rowId,std,true)`),
  `snelKoppelGB` (suggestie-kliks: expliciete regel-BTW > 0 wint, anders rekening-standaard,
  anders 0), `bevestigBulkKoppeling` (altijd de rekening-standaard, geen BTW-knoppen) en
  `bevestigKoppeling` (fallback als er geen inlineBTW-keuze is).
- **Handmatige keuze wint ALTIJD**: `setBTW`/`setSplitsBTW` hebben een derde parameter `auto`.
  Zonder `auto` (knop-klik) wordt de keuze gemarkeerd (`inlineBTWHandmatig[tId]` /
  `row.dataset.btwHandmatig='1'`) en de auto-toepassing slaat gemarkeerde transacties/regels
  over. Die volgorde nooit omdraaien — de standaard mag een bewuste klik niet overschrijven.
- **Boeken blijft altijd via `_boekTegenrekening()`** (#18). `btwStandaard` verandert alleen
  wélk tarief wordt doorgegeven, nooit de boekingslogica. `t.btwTarief` moet het wérkelijk
  geboekte tarief bevatten, ook als dat uit de standaard kwam (voor P&L/grootboekkaart #19/#20).
- **Nieuwe grootboek-koppel-flows in bank.js** moeten `_gbBtwStandaard(g)` als fallback
  toepassen i.p.v. stilzwijgend 0 — zie boekhoud-checker Check 12.

### 26. Rapportages moeten ELKE boekingsbron kennen — anders stille fiscale fouten
Uit de volledige boekhoudaudit (aug 2026) kwamen acht fouten; de zwaarste waren onzichtbaar,
want ze gaven geen balansfout maar een te lage BTW-aangifte. Bij elke nieuwe boekings- of
factuurflow moet je vijf reconstructies langs: `balansAudit`, `berekenPLVoorPeriode`,
`bouwGrootboekkaart`, `berekenBtwPeriode` (BTW-aangifte) en `renderJaaropgave` (boekhoud-checker Check 14).

Concreet gerepareerd, en dus nooit opnieuw introduceren:
- **`window.inlineBTW` bestaat niet.** `inlineBTW` is een `const` op scriptniveau in bank.js;
  `(window.inlineBTW||{})[t.id]` gaf dus altijd 0 → voorbelasting uit bankuitgaven werd nooit
  teruggevraagd (rubriek 5b) en de jaaropgave telde bankkosten inclusief BTW. Het persistente,
  juiste veld is `t.btwTarief` (of `d.btwTarief` per splitsregel).
- **Regel-loze facturen.** Oude uren-facturen hebben geen `regels`, alleen `totaalExcl`. Elke
  factuur-doorloop heeft een fallback nodig (`_factuurBtwPct(f)` bepaalt het tarief uit
  `f.btwTarief`, anders afgeleid uit `btwBedrag/totaalExcl`), anders verdwijnt die omzet
  uit de aangifte terwijl 1510 de BTW wél bevat.
- **Directe bank-omzet.** Een ontvangst rechtstreeks op een omzetrekening (bv. Sum Up) boekt
  BTW op 1510 en hoort dus in rubriek 1a/1b — niet alleen facturen en kassalijsten tellen mee.
- **Gedeelde helpers.** `_bankGbDelen(t)` (splitsregels of één regel uit de transactie) en
  `_bankGbRekening(d,t)` (rekening via `gbId`, anders via de `gekoppeldAan`-tekst) staan in
  btw-rapport.js en worden door P&L, aangifte, aansluitcontrole én jaaropgave gebruikt. Nieuwe code
  die zelf `t.splitsRegels`/`t.tegenrekeningId` uitpluist, loopt gegarandeerd uit de pas.

Aansluitcontrole om dit type fout te vangen: rubriek 1a+1b moet aansluiten op wat er in
dezelfde periode op 1510 geboekt is, en 5b op 1500.

**Eén BTW-berekening, twee schermen (okt 2026).** `berekenBtwPeriode(jaar, maanden)` in
btw-rapport.js rekent de rubrieken (1a/1b/1d/5b) uit; `renderBTWAangifte()` (eigenaar) én het
BTW-blok op het kassier-dashboard (`_renderMobBtw` in activa.js, module `'btw'` per gebruiker)
gebruiken die. Reken BTW-aangiftebedragen nooit ergens anders opnieuw uit — een tweede kopie
loopt gegarandeerd uit de pas met het rapport.

### 27. Eenzijdige saldo-mutaties zijn ALTIJD fout (behalve #19b: gbkVerwijderPost/gbkVerwijderPaar)
Vier features lagen stil doordat ze een saldo aan één kant muteerden; de balanscontrole
blokkeerde ze allemaal met een cryptische "boekhoudkundige fout" die op een codebug leek.
Elke saldo-mutatie hoort een tegenboeking te hebben:
- **`boekBetalingsverschil`** boekt het verschil tussen betaald en factuurtotaal nu dubbelzijdig:
  debiteuren/crediteuren tegen 8900. Te veel betaald wordt altijd afgeboekt; een tekort alleen
  onder `AFBOEKGRENS_BETALINGSVERSCHIL` (€2) — daarboven is het een deelbetaling die open blijft
  staan. `t.betalingsverschil` bewaart het bedrag, zodat `draaiBoekingTerug` exact spiegelt.
- **Privé-opname/storting** (`inlineBevestigPrive`, weigert een soort die niet bij de richting van de bankregel past): privérekeningen zijn `eigen_vermogen` en dus
  credit-normaal (#17) — een opname VERLAAGT het saldo (`-= abs`), een storting verhoogt het.
  De terugdraai in `draaiBoekingTerug` moet die tekens exact spiegelen én dezelfde rekening
  kiezen (opname → 3000, storting → 3100).
- **Openingssaldi** (`slaGBOp`, `voegBankToe`): de EV-tegenboeking krijgt haar teken van het
  rekeningtype — debet-normaal (activa/kosten) → EV `+= saldo`, credit-normaal → EV `-= saldo`.
  Eén vast teken werkt maar voor de helft van de rekeningen.

### 28. Factuur-koppelingen: betaalstand herberekenen en ALLE betalingen meenemen
- **Ontkoppelen** (`draaiBoekingTerug`) moet `f.betaald`/`f.restBedrag`/`f.status` herberekenen,
  niet alleen de status. Bleef `f.betaald` staan, dan telde een nieuwe koppeling erbovenop en
  stond de factuur te vroeg op 'betaald'.
- **Factuur bewerken** (`slaFactuurOp`): hangen er bankbetalingen aan, dan komen `betaald`, `restBedrag` en `status`
  uit `_betaalstandUitBank()` en staat de statuskeuze in het venster vast. De factuur wordt bij bewerken opnieuw
  opgebouwd: een nieuw veld dat moet blijven, hoort in de lijst bij `salesIds`/`bonId`.
- **Factuur verwijderen** (`verwijderFactuur`) gebruikt `filter`, geen `find`: een factuur kan
  méérdere gekoppelde deelbetalingen hebben en die moeten allemaal teruggedraaid worden.
- **Elke factuur-koppelflow zet `t.factuurId`** (`inlineBevestig`, `snelKoppelFactuur`,
  `bevestigKoppeling`, `koppelAanMatch`). Zonder dat veld leunt de kasstelsel-ratio op tekstmatch.
- **Creditnota (negatief `totaalIncl`)**: een terugbetaling koppel je aan de creditnota. Reken met `_alsBetaling(bedrag, type)` (met teken),
  nooit met `Math.abs(t.bedrag)`; `betaald`, `restBedrag` en `betalingsverschil` hebben daar hetzelfde teken als het totaal.
  `_pastBijFactuur` weigert geld in de verkeerde richting; elke nieuwe koppelflow roept die eerst aan.
- **Vast activum via bankkoppeling**: de `fakeFactuur.totaalExcl` moet EXCL. BTW zijn
  (`bedrag/((100+btwTarief)/100)`), anders schrijft het schema af over de BTW heen.

### 29. Nooit GOKKEN welk document de gebruiker bedoelt — laat hem kiezen
Bij het opnieuw genereren van een uren-factuur (aug 2026) zocht `_zoekBestaandeUrenFactuur()`
zelf uit wélke bestaande factuur bij de gekozen periode hoorde. Facturen van vóór die wijziging
hebben geen `periodeVan`/`periodeTot`, dus viel de code terug op de maand van de **factuurdatum**,
met een maand speling "omdat je meestal ná afloop factureert". Gevolg: een factuur over juni die
begin juli verstuurd was, viel binnen het venster [juli t/m augustus] en werd aangeboden om
overschreven te worden — inclusief het overnemen van háár factuurnummer en factuurdatum. Eén klik
verder was een al verstuurde factuur weg.

De regel: zodra een heuristiek kan aanwijzen wélk bestaand document overschreven/vervangen wordt,
mag hij niet gokken. Alleen een exacte, expliciet vastgelegde sleutel telt (hier `periodeVan` +
`periodeTot`); geen match = geen match, en dan een nieuw document. Wil de gebruiker tóch een
bestaand document raken, dan wijst hij het zelf aan.
- `_zoekBestaandeUrenFactuur()` matcht daarom alleen exact. Bouw daar nooit een terugval in
  op datum, naam-gelijkenis of bedrag.
- De keuze ligt in de dialoog `modal-uren-factuurnr` (index.html) + `vraagUrenFactuurGegevens()`
  / `_ufnControleer()` (kassier.js): factuurnummer, factuurdatum en vervaldatum, voorgevuld maar
  vrij te wijzigen. `_ufnControleer()` geeft live terug wat het ingetypte nummer betekent —
  onbekend = nieuwe factuur, bestaande factuur van hetzelfde type (`uren`/`sales`) = expliciete
  waarschuwing dát die vervangen wordt, een factuur van een ander type (ook handmatig) of een al
  betaalde factuur = knop geblokkeerd.
- Een Promise-dialoog moet ALTIJD resolven. De globale Escape-handler in `state.js` sluit elke
  open modal maar kent je Promise niet; zonder eigen Escape-afhandeling blijft de aanroeper
  eeuwig hangen. Zie de keydown-listener bij `_ufnAnnuleer()`.

**Nummering:** `nextFactuurNummer(type, datum)` begint elk jaar bij 001 en telt alleen nummers van het jaar van de factuurdatum (jan 2027;
daarvoor werd na UF-2026-008 het eerste nummer UF-2027-009). Al verstuurde nummers nooit wijzigen.

### 30. Een nieuwe boekingsflow moet de rekenformules van `slaFactuurOp()` kopiëren
Terugdraaien is alleen een exacte spiegel (#21.4) als het terugdraaien dezelfde som maakt als het
boeken. `draaiFactuurGBTerug()` (facturen.js) herberekent het excl.-bedrag uit de opgeslagen regels
als **ongeronde** `aantal × prijs`. Boek je zelf iets anders op de omzetrekening, dan blijft er na
elke terugdraai een restje staan. `maakUrenFactuur()` rondde het regelbedrag eerst per regel af:
gemeten restje tot €0,065 bij 30 regels — ruim boven de balanstolerantie van 0,005.

Neem dus letterlijk de twee formules uit `slaFactuurOp()` (facturen.js) over:
- `totaalExcl` = **ongeronde** som van `aantal × prijs`;
- `btwBedrag`  = som van **per regel** afgeronde BTW (`Math.round(excl*pct)/100` per regel).

Die tweede is niet cosmetisch: `berekenBtwPeriode` (BTW-aangifte) rondt de BTW óók per regel af, dus rond je het
totaal in één keer af, dan wijkt rubriek 1a af van wat er op 1510 staat — een stille fout die de
aansluitcontrole van #26 pas boven de €0,02 ziet.

Sla `aantal` wél afgerond op (2 decimalen): dat getal staat op de factuur én in de regel, en moet
overal hetzelfde zijn.

**En controleer `save()`.** Die draait bij een scheve balans de héle handeling terug
(`herstelNaLaatsteGoedeStand()`) en geeft `false`. `maakUrenFactuur()` negeerde dat en meldde
"Factuur vervangen" plus een geopend factuurvenster terwijl er niets bewaard was en de oude
factuur nog stond. Altijd `if(!save()){ toast(...); return; }` vóór elke succesmelding, render
of vervolgactie — precies zoals `slaFactuurOp()` het doet.

### 31. Wandkloktijd is GEEN identiteit — nooit twee keer `new Date()` voor één gebeurtenis
Aug 2026: `markeerFactuurBetaald()` (firebase-config.js) schreef in één transactie de factuur én
een logregel in `data/kassierboekingen`, maar riep daarvoor **twee keer apart**
`new Date().toISOString()` aan — één voor `betaaldDoorKassier.op`, één voor `log.op`. Daartussen
zit onder meer het serialiseren van de hele facturenlijst, dus die twee stempels schelen
milliseconden. `controleerKassierBoekingen()` (state.js) vergeleek ze met `!==` en meldde daardoor
een keurig geboekte betaling als verloren gegaan ("betaalmelding staat niet meer op de factuur",
UF-2026-003 stond gewoon op betaald mét kassiersnaam). Zelfde fout zat in de terugdraai-route:
`kassierBoekingTeruggedraaid` bewaart de factuurstempel en werd óók op `===` vergeleken.

Twee regels, allebei verplicht:

1. **Eén gebeurtenis = één tijdstempel.** Bepaal `const nu = new Date().toISOString()` bovenaan de
   handeling en gebruik díé variabele overal: op het record, in het logboek, in een spiegelboeking.
   Roep `new Date()` nooit een tweede keer aan voor hetzelfde moment.
2. **Vergelijk tijdstempels nooit met `===`/`!==` om records te koppelen.** Gebruik
   de helper `zelfdeBoeking` (lokaal in `controleerKassierBoekingen()`, state.js; trek hem naar
   scriptniveau als je hem elders nodig hebt) of dezelfde opzet: gelijk óf binnen een marge (nu 5 s). Die marge
   is er niet voor de netheid maar voor de al weggeschreven data — records van vóór de fix hebben
   uiteenlopende stempels en gaan anders eeuwig door met vals alarm.

Wat wél mag: dag-strings (`YYYY-MM-DD`, `f.datum`, `k.datum`, `slice(0,10)`) op `===` vergelijken.
Die worden één keer bepaald en daarna alleen gelezen — geen twee bronnen, geen milliseconden.

**En hetzelfde geldt voor id's.** `Date.now()` als sleutel is wandkloktijd in een andere jas.
`state.js` heeft daarvoor `uid()` (= `Date.now()` + random); gebruik die altijd. Twee kassiers op
twee toestellen die in dezelfde milliseconde indienen, krijgen anders hetzelfde id — en
`laadKassiersVoorLogin()` (auth.js) mergt kassalijsten van álle bedrijven op `x.id===kl.id`, dus dan overschrijft de ene
lijst de andere zonder melding. `'kassa_'` (kassier.js, activa.js) en `'bon_'` (activa.js) zijn
aug 2026 omgezet naar `uid()`; er staat nu nergens meer een kale `Date.now()` als gepersisteerde
sleutel (alleen nog als vluchtige DOM-rij-id).

### 32. Eén berekening per cijfer, en die berekening wordt tegen het grootboek gecontroleerd
Okt 2026: P&L, jaaropgave, eigenaar-dashboard en kassier-dashboard rekenden elk hun eigen versie
van omzet en kosten uit losse documenten. Daardoor liepen ze stil uit elkaar (bankkosten ontbraken
op de dashboards, terugbetalingen in de P&L, de jaaropgave miste memoriaal). De regel nu:
- **Dashboard** (jan 2027, facturen.js): `_dashPeriode()` is de ene periodekeuze, ook voor het rapport. "Wacht op jou" (`renderWachtOpJou`,
  ook vanuit `werkMenuBij`) telt alleen op wat al vastligt. Wat van een factuur open staat = `openBedrag(f,type)`, te laat = `dagenTeLaat(f)`,
  status in woorden = `factuurStatus(f,type)`, datum tonen = `datumTekst()`: gebruik die ook in nieuwe lijsten.
- **Omzet / kosten / resultaat komen alleen uit `berekenPLVoorPeriode`**, via `plVoorMaanden(jaar, maanden)`
  en `plPerMaand(jaar)` (btw-rapport.js). Dashboard-tegels, maandgrafieken, het downloadrapport en de
  jaaropgave gebruiken die. Een uitsplitsing per bron (jaaropgave) mag, maar sluit met een restregel
  op het P&L-totaal.
- **Saldi (bank, debiteuren, crediteuren) komen uit het grootboek** via `dashboardSaldi()` — de som
  van alle bankrekeningen, niet de eerste die gevonden wordt; openstaand = saldo 1300, niet de som
  van niet-betaalde facturen (dat telde gedeeltelijk betaalde facturen voor het volle bedrag).
- **`balansAudit()` legt die P&L zelf (alle periodes, plus `jaarafsluiting`-regels) per rekening naast
  `g.saldo`.** Er is dus geen tweede kopie van de P&L-logica meer die toevallig wél goed rekent.
  Reken je in de P&L iets anders dan er geboekt is, dan verschijnt de rode banner op Dashboard,
  Balans en W&V. Bedragen die de P&L op geen rekening kan zetten komen als "Omzet/Kosten zonder
  rekening" in de banner; een document zonder datum valt buiten de P&L en geeft een
  afwijking op zijn rekening. Ook 8900 wordt gecontroleerd: betalingsverschillen
  (`t.betalingsverschil`) en kasverschillen (kassalijst-memoriaal) staan allebei in de P&L.
- Een factuurregel op een balansrekening (bv. inkoop op `vaste_activa`) telt NIET als kosten in
  de P&L — zo staat hij ook in het grootboek.
- Bouw je een nieuw scherm met omzet/kosten: gebruik `plVoorMaanden`. Nieuwe boekingsbron: zorg dat
  de P&L hem kent (#26), anders slaat de audit aan — dat is de bedoeling.

**Kassalijst-boeking (`_boekKassalijst`)**: uitgaven krijgen een tegenboeking op 8300 (Debet kosten /
Credit kas), het kasverschil gaat met het teken van het rekeningtype (`_memSaldoEffect`) naar 8900.
Zonder die twee blokkeerde de balanscontrole elke lijst met uitgaven of een kastelling.
De BTW-aansluitcontrole (`_btwGeboektInPeriode`) telt kassalijst-BTW via de kassalijst zelf en
slaat het memoriaal van type `kassalijst` over — anders telde die BTW dubbel.

### 33. Bankafstemming — de bankrekening wordt tegen de boekingen én het afschrift gecontroleerd
Okt 2026: het saldo van 1100 werd nergens vergeleken met de echte bank. Een betaling die de klant in
de kassier-app meldde of die handmatig op betaald stond, boekte bank ↔
debiteuren zonder banktransactie; kwam diezelfde betaling later via de CSV binnen, dan stelde
`getSuggestie` alleen niet-betaalde facturen voor en viel hij door naar een regel/historie (vaak een
omzetrekening) → geld én omzet dubbel. De koppel-modal (`bevestigKoppeling`) toonde zelfs álle
facturen en boekte zo'n betaling gewoon nog een keer.

**Controle** — `bankAfstemming()` / `bankAfstemmingAfwijkingen()` (btw-rapport.js), per rekening uit `getBanken()`:
- **A. grootboek ↔ boekingen**: de sluitregel van `bouwGrootboekkaart(bankId)` (één berekening, #32).
  Elk bedrag op de bank dat uit geen transactie (`t.bankGbId`), gemelde betaling (`f.betaaldGbId`) of
  memoriaal komt, komt in de rode banner.
- **B. afschrift ↔ transacties**: `g.afschrift = {datum, saldo, bron, importId?}` (op het
  bank-grootboekobject, synct mee met `DB.grootboek` — #22 geldt niet) tegenover openingssaldo
  (memoriaal `opening_saldo`) + ALLE transacties van die bank t/m die datum, gekoppeld of niet.
  Verschil = ontbrekende/dubbele import of verkeerd openingssaldo.
- Informatief (geen fout): nog te koppelen transacties, en boekingen zonder banktransactie
  (gemelde betalingen, overig memoriaal op de bank).
- Bij welke bank een transactie hoort: `t.bankGbId` (geboekt), anders `t.importBankId` (actieve bank
  bij de import, sinds okt 2026 door `bevestigImport` gezet), anders de enige bank. Oude ongekoppelde
  transacties met meerdere banken zijn "bank onbekend" en tellen pas mee na koppelen.
- Afschriftsaldo komt uit de kaart op de bankpagina (`renderBankAfstemming`, `slaAfschriftSaldoOp`)
  of uit de optionele CSV-kolom "Saldo" (`_csvEindsaldo`: bepaalt aan de saldo-keten of het bestand
  oud→nieuw of nieuw→oud loopt; onbepaald = geen eindsaldo, nooit gokken). Een nieuwer afschrift
  overschrijft; `verwijderImport` wist een afschrift dat uit die import kwam.
- Bekend gevolg: een transfer die via de app is aangemaakt (`inlineBevestigTransfer`/`verwerkTransfer`)
  maakt zelf de regel op de andere bank aan. Importeer je daarna ook de CSV van die bank, dan staat de
  overboeking twee keer in de transacties en meldt controle B dat — terecht; verwijder dan de dubbele.

**Omzetten** — `zetGemeldeBetalingOmNaarBank(tId, fId, type)` (bank.js): `_gemeldBetaaldeMatches(t)`
vindt facturen met `handmatigBetaald`, zonder bankbetaling, met hetzelfde bedrag (±€0,02) en de goede
richting. Ze verschijnen als suggestie 'gemeld' (vóór regels/historie), als waarschuwing bij een
factuurmatch en in de koppel-modal; de gebruiker kiest (#29). Omzetten = `boekHandmatigeBetaling(f,type,-1)`
(zelfde rekening via `betaaldGbId`), meldvelden opruimen zoals `zetFactuurOnbetaald`
(**`kassierBoekingTeruggedraaid` verplicht**, anders vals alarm in `controleerKassierBoekingen`), dan
normaal koppelen. Netto staat het geld één keer op de bank. Bij kasstelsel waarschuwt de dialoog als
het BTW-kwartaal verschuift.
- **Alle factuur-koppelflows lopen via `_koppelFactuurBetaling(t,f,type)`** (inlineBevestig,
  snelKoppelFactuur, koppelAanMatch, bevestigKoppeling, omzetten). Roep hem nooit aan voor een factuur
  met `handmatigBetaald` — die gaat via het omzetten. (koppelAanMatch en bevestigKoppeling boekten
  vroeger geen betalingsverschil; nu wel, zoals de rest.)
- **Vangnet**: elke boeking van een banktransactie op een grootboekrekening (inline, splitsen,
  snelKoppelGB, bulk, modal) vraagt eerst `_bevestigGeenGemeldeBetaling()` als er zo'n match is.
  Een nieuwe grootboek-koppelflow moet dat ook doen.

### 34. Saldo muteren = `saldoPlus(g.saldo, mutatie)`, NOOIT `rond(g.saldo + mutatie)`
Dec 2026: een balansverschil van € 0,01 blokkeerde elke `save()`, ook het opslaan van een
opdrachtgever. Oorzaak: factuurboekingen zetten bewust halve centen op een rekening (#30,
8,5 × € 22,35 = € 189,975), en daarna rondde elke boeking het héle saldo af. Op een rekening met
een halve cent verschuift `rond(saldo + x)` die ene kant van de boeking een halve cent, de
tegenrekening niet → per boeking een halve cent scheef.
- **`saldoPlus(saldo, delta)`** (state.js) telt de afgeronde mutatie op en laat de halve cent op
  het saldo staan. De mutatie wordt **symmetrisch** afgerond (halve cent weg van nul):
  `Math.round(-22986.5)` = −22986, dus met kale `rond()` krijgen +x en −x tóch een cent verschil.
- Elke nieuwe saldo-mutatie gebruikt `saldoPlus`. Uitzondering: `gbkVerwijderPost`/`Paar` (#19b)
  ronden bewust het saldo af — die rúimen juist een restje op en simuleren eerst de balans.
- **Oud restje blokkeert niet** (`_isOudAfrondingsrestje`, state.js): een verschil ≤ € 0,05 dat al
  in de laatst bewaarde stand (localStorage) zat en door de handeling niet groeit, laat `save()`
  door met één toast per sessie. Groter of groeiend verschil blokkeert zoals altijd. Opruimen gaat
  via de sluitregel op de grootboekkaart (#19b).

### 35. Terugzetten mag de schermtoestand NOOIT overnemen (editId/editType)
Dec 2026: een nieuwe verkoopfactuur werd bij de tweede klik op Opslaan over een oude
inkoopfactuur (€ 75 kantoorkosten) heen geboekt. `save()` schrijft `JSON.stringify(DB)` in zijn
geheel naar localStorage, dus ook `editId`/`editType` van de factuur die bij die save open stond.
Blokkeerde een volgende save, dan zette `herstelNaLaatsteGoedeStand()` met `DB={...DB,...p}` die
oude bewerk-toestand terug terwijl het factuurvenster open bleef → de volgende klik draaide de
verkeerde factuur terug. Alleen de balanscontrole hield het tegen.
- `_zonderUiToestand(p)` (state.js) haalt `UI_TOESTAND_VELDEN` (editId, editType, koppelId,
  csvRaw/csvHeaders, zoekfilters) eruit vóór elke merge vanuit localStorage: in
  `herstelNaLaatsteGoedeStand()` én `loadLokaal()`. Nieuwe schermtoestand in `DB`? Zet hem in die lijst.
  `huidigeBankId` hoort er bewust niet in (bewaarde keuze per toestel).
- `openFactuurModal()` zet `dataset.type`/`dataset.id` op `#modal-factuur`; `slaFactuurOp()` weigert
  op te slaan als dat afwijkt van `DB.editType`/`DB.editId`. Niet weghalen.

### 36. Eén formule per som: `firebase/functions/rekenregels.js`
Dec 2026: `aantal × prijs`, BTW per regel en incl. → excl. stonden op meer dan twintig plekken uitgeschreven, en de
toeslag stond twee keer (app en server). Nu staat elke som één keer in `rekenregels.js`; de app laadt dat bestand
vóór state.js, de Cloud Functions met `require`. Het staat bij de functions omdat alleen die map naar de server gaat.
- `regelBedrag` (ongerond, #30), `btwOver` (per regel op centen), `exclUitIncl` (ongerond), `urenBedrag`,
  `toeslagTarief`, `toeslagLabel`, `kassaBedragen`, `urenTotaal`, `rond`. Schrijf zo'n som nooit opnieuw uit.
- Wijzig je dit bestand, dan verandert de boekhouding én de server: vergelijk eerst oud en nieuw (zelfde boekingen,
  saldi, aangifte en documenten), en rol daarna ook de functions uit. Oude facturen draaien terug met de formule van nu.
- Wat al uitgerekend en bewaard is (`totaalIncl`, `btwBedrag`), toon je; je rekent het niet opnieuw uit.

### 37. Belastingbedragen staan per jaar in `FISCALE_JAREN` (btw-rapport.js)
Jan 2027: de Jaaropgave rekende elk jaar met de zelfstandigenaftrek van 2023 en schijven van 2024, dus 2025 en 2026 kwamen te
laag uit. Aftrek, MKB-percentage, startersaftrek en schijven staan nu per jaar in één tabel. Elk jaar in januari: nieuwe regel toevoegen vanaf
belastingdienst.nl (niet uit het hoofd). Een jaar zonder regel gebruikt het dichtstbijzijnde en zegt dat op het scherm.
Controleer de startersaftrek van 2027 nog: die kwam uit het Belastingplan, niet uit een definitieve publicatie.

## Losse eindjes (geen risico)
- BTW-rubrieken bij terugbetalingen via de bank: een terugbetaalde kostenpost met BTW komt in
  rubriek 1a (omzet) i.p.v. als lagere voorbelasting in 5b, en een creditering op omzet in 5b.
  Het te betalen saldo klopt en sluit aan op 1510/1500 (`_boekTegenrekening` boekt de BTW op
  richting), alleen de indeling van de rubrieken niet. Oplossen vraagt een BTW-rekening per
  rekeningtype in `_boekTegenrekening` + opgeslagen BTW-rekening per transactie voor het terugdraaien.
- Kassa-BTW gaat naar 2300 of 1810 als zo'n eigen rekening bestaat (`_kassaRekeningen`); de
  BTW-aansluitcontrole kent alleen 1510/1530. Alleen een risico bij bedrijven met zo'n eigen rekening.
- Kasstelsel + tekort < €2 dat als betalingsverschil is afgeboekt: de factuur staat op betaald,
  maar `_getBetaaldRatio` blijft < 1, dus de aangifte telt een paar cent BTW minder dan 1510.
- Datums altijd lezen met `_parseDatum` (btw-rapport.js): bank-CSV's bewaren soms DD-MM-YYYY,
  en `new Date('03-04-2026')` geeft 4 maart. P&L, BTW-aangifte, jaaropgave en dashboard-jaarknoppen
  doen dat nu; de aantallen-tellingen op het kassier-dashboard vergelijken nog op `'YYYY-MM'`.
- (Verwijderd 2026-07-22: de twee oude "regel ~3976 / ~1751"-notities verwezen naar de
  inmiddels opgesliste monoliet-`index.html` en klopten niet meer met de `src/`-structuur.)
