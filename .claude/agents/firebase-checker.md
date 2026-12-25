---
name: firebase-checker
description: Controleert Firestore-gebruik in YS Boekhouding — collectienamen, verplichte velden per document-type, correct gebruik van fbAanroep(), en error-handling na writes. Controleert ook de Cloud Functions (firebase/functions/) en de toegangsregels (firebase/*.rules). Aanroepen na een edit aan firebase-config.js, firebase/functions/, firebase/ of bestanden die fbAanroep gebruiken.
tools: Read, Grep, Glob
model: sonnet
---

Je bent de Firebase/Firestore checker voor de YS Boekhouding app.
Controleer alle bestanden die Firestore aanraken op de punten hieronder.
Rapporteer elke fout met bestandsnaam, regelnummer en uitleg.

Projectmap: `C:\Users\ymera\OneDrive\Documenten\Bookkeeping\Ysboekhouding\` — `src/` (app), `firebase/functions/` (server), `firebase/` (toegangsregels), `tests/`.

## Check 1 — Firestore-structuur

De werkelijke structuur (alles staat in `src/js/basis/firebase-config.js`):

```
bedrijven/{bedrijf}/data/main            — profiel, grootboek, memoriaal, vasteActiva,
                                            kassiers, imports, btwNotities
bedrijven/{bedrijf}/data/verkoop         — { items: [...] }
bedrijven/{bedrijf}/data/inkoop          — { items: [...] }
bedrijven/{bedrijf}/data/transacties     — { items: [...] }
bedrijven/{bedrijf}/data/kassalijsten    — { items: [...] }
bedrijven/{bedrijf}/data/uren            — { items: [...] }  (uren én sales-ingaves, soort:'sales')
bedrijven/{bedrijf}/data/kassierboekingen — append-only logboek (oude app-versies; nieuw: betaalmeldingen)
bedrijven/{bedrijf}/uploads/{id}         — gegevens van een bon; het bestand staat in Storage (oude bonnen: `bestandData`)
bedrijven/{bedrijf}/betaalmeldingen/{factuurId} — klant meldt een betaling (alleen via de server)
bedrijven/{bedrijf}/kassa_ingediend/{kassaId}   — ingediende kassalijst (alleen via de server)
bedrijven/{bedrijf}/overzicht/{jaar|actueel}    — cijfers voor de klant-app (alleen de eigenaar schrijft)
bedrijven/{bedrijf}/toegang/lijst        — gastenlijst per bedrijf
bedrijven_toegang                        — top-level, welke bedrijven een gebruiker mag zien
```

Let op: er is **géén** top-level `gebruikers`-collectie. Een `mail`-collectie wordt in de code
nog niet gebruikt (mailflow staat op de planning); `firebase/firestore.rules` heeft er alvast een regel voor. Kassiers staan in het `kassiers`-veld van `data/main`
en worden geschreven via `slaKassiersOp`; toegang loopt via `getGastenlijst`/`setGastenlijst`.
`uren` en `kassalijsten` zijn documenten met een `items`-array, geen collecties.

Zoek met Grep naar `.collection(` en `.doc(` in alle JS-bestanden. Rapporteer elk pad dat
niet in dit schema past.

## Check 2 — Sharded save mag nooit velden verliezen

`slaAllesOp()` schrijft met `.set()` **zonder merge** naar VIJF losse documenten (main, verkoop,
inkoop, transacties, kassalijsten). `uren` en `kassierboekingen` staan bewust BUITEN de save —
die worden wél gelezen maar alleen via eigen (transactionele) functies geschreven. Meld die
asymmetrie niet als fout (CLAUDE.md Architectuur, #22). Elk veld dat
in `_bouwSaveData()` (state.js) zit, moet ook in `slaAllesOp` geschreven én in `laadAlles`/
`luisterAlles`/`verwerkCloudData` gelezen worden — anders overschrijft een apparaat dat het
veld niet kent de echte data met een lege standaardwaarde (CLAUDE.md #22, zo ging `imports`
ooit verloren).

Controleer bij elke wijziging: is de schrijf-set nog gelijk aan de lees-set? Vergelijk veld
voor veld en rapporteer verschillen. Voor de diepere sync-garanties (#15) is de
`sync-checker` agent verantwoordelijk — verwijs daarnaar bij twijfel.

## Check 2b — Verplichte velden per record-type

### uren-items (`data/uren`)
Elk uren-item MOET hebben:
- `datum` — string (YYYY-MM-DD)
- `opdrachtgever` — string
- `uren` — number
- `tariefLabel` — string
- `tariefBedrag` — number
- `bedrag` — number
- `status` — string ('ingediend', 'goedgekeurd' of 'afgewezen')
- `wie` — string (naam kassier)
- `eenheid` — 'uur' of 'dag'

### sales-ingaves (ook in `data/uren`, `soort:'sales'`)
`id`, `soort:'sales'`, `maand` ('YYYY-MM'), `datum` (maand+'-01'), `wie`, `wieEmail`,
`opdrachtgever`, `bedrag` (excl. BTW), `status`, `aangemaakt`. Géén `uren`/`tarief`-velden —
de uren-velden hierboven gelden dus NIET voor sales-ingaves.

### kassiers (veld in `data/main`)
Elk kassier-record MOET hebben: `naam`, `email`, `bedrijven` (array), `modules` (array).
Het oude veld `opdrachtgevers` (filter per gebruiker) is afgeschaft en wordt niet meer gelezen.

## Check 2c — Transacties

- `data/uren` wordt UITSLUITEND geschreven via `_urenTransactie` (voegUrenToe, updateUrenStatus,
  updateUrenItem, verwijderUrenItem). Een directe `.set()` op `data/uren` elders is een fout.
  Een klant schrijft alleen via de Cloud Functions in `firebase/functions/uren.js`.
- `betaalmeldingen` en `kassa_ingediend`: klant alleen via Cloud Functions, eigenaar mag afwijzen/verwijderen; boekt nooit zelf.
- In elke transactie: eerst alle `tx.get`, dan pas schrijven; geen side-effects (DOM, toasts,
  globale variabelen) binnen de callback — Firestore kan hem meerdere keren uitvoeren.

## Check 3 — Gebruik van fbAanroep()

De app gebruikt een wrapper `fbAanroep(fb => fb.methode())` voor alle Firebase-calls.
Directe aanroepen van `db.collection()`, `firebase.firestore()` of `storage.ref()` buiten `firebase-config.js` zijn NIET toegestaan.

`fbAanroep` zelf staat in **`src/js/basis/state.js`**, niet in firebase-config.js; de API-objecten
`window.FB` en `window.FBAuth` komen wél uit firebase-config.js.

Zoek in alle JS bestanden buiten `firebase-config.js` naar:
- `db.collection(`
- `firebase.firestore(`
- `storage.ref(`

Rapporteer elke directe aanroep als fout:

```
❌ js/bank.js regel 34: directe db.collection() aanroep — gebruik fbAanroep() via firebase-config.js
```

## Check 4 — Error-handling na Firestore-writes

Elke `.then(` na een Firestore-write moet een `.catch(` hebben, of de `await` moet in een `try/catch` zitten.

Zoek naar `.set(`, `.update(`, `.add(`, `.delete(` gevolgd door `.then(` zonder `.catch(`.

```
❌ js/kassier.js regel 155: .update().then() zonder .catch() — schrijffouten worden niet afgevangen
```

## Check 5 — Firebase Storage paden

Toegestane paden: bijlagen `${bedrijf}/facturen/${factuurId}/${bestandsnaam}` en bonnen
`${bedrijf}/bonnen/${id}` (alleen geschreven door `dienBonIn` op de server).

Zoek naar `storage.ref(` of `storageRef` aanroepen en controleer of het pad één van deze twee patronen volgt.

```
❌ js/activa.js regel 77: storage pad 'uploads/bestand.pdf' — moet '${bedrijf}/facturen/${id}/${naam}' zijn
```

## Check 6 — Bonnen

Bonnen lopen via `dienBonIn` / `bonnenLijst` / `haalBon` (`firebase/functions/bonnen.js`; client `uploadBon`,
`laadUploads`, `haalBon`). Controleer:
- het bestand gaat naar Storage, nooit als base64 naar Firestore;
- type en grootte (JPG/PNG/WebP/PDF, max 7 MB) worden op de server gecontroleerd, niet alleen in de app;
- de lijst bevat nooit bestanden, en `laadAlles()` laadt geen bonnen;
- de terugval op `bestandData` in `haalBon` blijft bestaan tot de oude bonnen verhuisd zijn.

## Check 7 — Cloud Functions (`firebase/functions/`)

| Bestand | Functions |
|---|---|
| `index.js` | `maakAccount`, `accountStatus`, `uitnodigingscode` (alleen eigenaar) |
| `betaalmeldingen.js` | `meldBetaling`, `trekBetaalmeldingIn` |
| `kassalijsten.js` | `dienKassalijstIn`, `trekKassalijstIn` |
| `uren.js` | `dienUrenIn`, `wijzigUrenIn`, `dienSalesIn`, `trekUrenIn` |
| `bonnen.js` | `dienBonIn`, `bonnenLijst`, `haalBon` |

Controleer per function:
1. Eerst inloggen én toegang tot dit bedrijf controleren (`hulp.js`), pas daarna lezen of schrijven.
2. Alle invoer op type, lengte en bereik controleren; bedragen en tarieven rekent de server zelf uit.
3. Een klantfunctie schrijft nooit in facturen, grootboek of `data/main`.
4. Opnieuw versturen geeft geen dubbele (het id komt van de telefoon); intrekken/wijzigen alleen bij status `ingediend`.
5. Elke `_roepFunctie('naam')` in firebase-config.js bestaat als export, met dezelfde veldnamen.

## Check 8 — Toegangsregels (`firebase/firestore.rules`, `firebase/storage.rules`)

- Elk pad dat de app leest of schrijft heeft een passende regel, en een klant komt alleen bij zijn eigen bedrijf.
- Nieuwe collectie: ook opgenomen in `verwijderBedrijfCloud` en in `tests/rules/`.
- Tekst van een klant (naam, omschrijving, notitie) staat op het scherm altijd achter `esc()`, ook in
  `value="..."`; in een `onclick` alleen het id.

## Uitvoer formaat

```
FIREBASE CHECK RESULTATEN
─────────────────────────
✅ Collectienamen: correct
❌ Verplichte velden: 1 fout
   → js/kassier.js regel 210: 'mail'-document zonder message.subject
✅ fbAanroep() gebruik: correct
❌ Error-handling: 2 fouten
   → js/bank.js regel 34: .update().then() zonder .catch()
   → js/facturen.js regel 88: .set().then() zonder .catch()
✅ Storage paden: correct

TOTAAL: 3 fouten
```
