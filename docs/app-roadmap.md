# Roadmap — native klant-app (iOS + Android)

Status: **plan, akkoord op architectuur (optie A) dec 2026 — nog niets gebouwd.**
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

## Fase 1 — Backend veilig maken (XL, 8–12 dagen) — vóór de app
Verbetert ook de huidige PWA meteen.
1. E-mailverificatie verplicht (rules + login-flow); bestaande klanten eerst een verificatiemail.
2. Uitnodigingsflow: eigenaar voegt e-mail toe → klant registreert → verifieert → pas dan toegang.
3. Cloud Functions (EU-regio) voor alle klant-writes:
   - `meldBetaling` → doc in `betaalmeldingen/`; factuur toont "betaling gemeld", eigenaar bevestigt
     en boekt op de desktop (vervangt de grootboek-write van `markeerFactuurBetaald` door klanten).
   - `dienKassalijstIn` → alleen begin/eind; BTW-splitsing pas bij goedkeuring (`keurKassaGoed`).
     Lost ook het kassalijst-lek uit CLAUDE.md op (eigen doc per lijst, buiten `save()`).
   - `dienUrenIn` / sales → bedrag rekent de Function uit het opdrachtgever-register
     (alleen bij `flexibelTarief` komt het tarief van de klant).
4. Schrijfrechten van klanten op `data/verkoop`, `data/kassalijsten` en `data/main` intrekken.
5. Bonnen naar Storage (+ thumbnail), alleen metadata in Firestore; `laadAlles()` haalt geen
   beelden meer op. Bestaande base64-bonnen migreren.
6. App Check op Firestore, Storage en Functions.
7. Desktop: inbox voor betaalmeldingen/kassalijsten verwerken (enige functionele desktopwijziging).
8. Controleren: datalocatie Firebase-project (EU), verwerkersovereenkomst klanten (AVG).

## Fase 2 — Overzichtsdocument (M, 3–4 dagen)
- Desktop schrijft na elke geslaagde `save()` `bedrijven/{b}/overzicht/{jaar}`: per maand omzet,
  kosten, netto (uit `plVoorMaanden`), BTW per kwartaal (uit `berekenBtwPeriode`), openstaande en
  vervallen facturen, top klanten. Klein, alleen-lezen voor klanten.
- Huidige PWA-kassierscherm mag dit ook gaan lezen (minder downloaden).

## Fase 3 — Expo-project opzetten (S, 2–3 dagen)
Expo + expo-router + TypeScript, EAS Build/Submit, huisstijl (navy/blauw, donker thema),
Firebase JS SDK (modulair) met AsyncStorage-persistentie.

## Fase 4 — Inloggen en toegang (M, 4–6 dagen)
Wachtwoord-login, verificatie, wachtwoord vergeten, bedrijfskiezer + wisselen,
account verwijderen (login + toegang weg; boekhouding 7 jaar bewaard, art. 52 AWR — uitleggen).

## Fase 5 — Dashboard (M, 3–5 dagen)
Leest het overzichtsdocument + eigen ingaves. Cijfers moeten gelijk zijn aan de desktop.

## Fase 6 — Modules (XL, 12–18 dagen)
Uren, sales, kassa, bonnen (camera/bestand, compressie), facturen bekijken (verkoop + inkoop),
betaling melden, profiel/instellingen, pushmeldingen ("uren goedgekeurd", "factuur vervallen").
Rapporten uitgebreid → v1.1.

## Fase 7 — Testen (L, 5–8 dagen)
Rechten en onbevoegde toegang (emulator), scheiding tussen bedrijven, cijfers app vs desktop,
offline/foutpaden, sync desktop ↔ app. Alleen fictieve data.

## Fase 8 — Bèta (M, 3–5 dagen + wachttijd)
TestFlight; Google Play gesloten test (persoonlijk account: 12 testers, 14 dagen; organisatie-
account met D-U-N-S heeft dat niet).

## Fase 9 — Publicatie (M, 3–5 dagen + review)
Privacybeleid, supportpagina, App Privacy (Apple) en Data safety (Google), verwijder-URL (Google),
demo-account met fictief bedrijf (Apple 2.1), screenshots, iconen, launch screen.

**Totaal:** ± 45–70 werkdagen + wachttijd van de stores.

## Bestandsstructuur

```
Ysboekhouding/                 deze repo (publiek via GitHub Pages — geen secrets!)
  index.html, src/…            desktop, zoals nu
  functions/                   Cloud Functions (TypeScript), deploy via CLI
  firestore.rules, storage.rules, firebase.json, .firebaserc
  tests/rules/                 emulator-tests voor de rules
  docs/app-roadmap.md          dit bestand

ys-boekhouding-app/            nieuwe repo (Expo)
  app/                         schermen (expo-router)
    (auth)/                    inloggen, registreren, verifiëren, wachtwoord vergeten
    (tabs)/                    dashboard, uren, facturen, bonnen, kassa, profiel
    bedrijf-kiezen.tsx
  src/
    firebase/                  init, auth, lezen (overzicht, facturen, ingaves), Functions-aanroepen
    hooks/                     useBedrijf, useOverzicht, useIngaves …
    components/                kaarten, knoppen, formulieren
    theme/                     kleuren, typografie
    format/                    fmt (€), datums — alleen weergave, geen boekhoudlogica
  assets/                      icoon, splash
  app.config.ts, eas.json
```

Functions staan bij de backend (deze repo) omdat desktop én app ze gebruiken; de app-repo bevat
geen rekenlogica en dus geen gedeelde `core/`.
