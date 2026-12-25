# Hoe ver zijn we met de telefoon-app?
Bijgewerkt: 25 december 2026 · op basis van d7e2327 (gelijk aan origin/main), plus de nog niet vastgelegde tekst in de roadmap en CLAUDE.md

**Klaar om aan de app te beginnen: nog niet** — klanten hebben nog oude schrijfrechten, een bevestigd e-mailadres is nog niet verplicht en de app zou sommige bedragen nog zelf moeten uitrekenen.
**Volgende stap:** alle klanten hun e-mailadres laten bevestigen (status staat in Instellingen).

## Per fase
✅ klaar en live · 🟡 deels · ⬜ nog niet · ❓ niet na te gaan. Tests zijn gezien, maar bij deze controle niet gedraaid.

| Fase | Stand | Wat nog moet |
|---|---|---|
| 0 Voorbereiding | 🟡 | Emulator en regeltests staan er. Een apart test-project is er niet (alleen emulator). Budgetalarm ❓. |
| 1.1 Bevestigd e-mailadres verplicht | 🟡 | Bevestigscherm is live, met knop "Later". De regels staan op branch `fase1-verificatie-regels`, niet live. |
| 1.2 Uitnodigen en account | 🟡 | Live volgens documentatie, met test. Open: eigen scherm via actie-URL ❓, alle klanten bevestigd ❓, zelf registreren uit in Console ❓. |
| 1.3 Klantinvoer via server (betaling, kassa, uren, sales) | ✅ | Code, tests en schermen er; functies en leesregels live volgens documentatie. |
| 1.4 Oude schrijfrechten dicht | ⬜ | Geldt voor `verkoop`, `kassalijsten`, `uren`, `main` en het oude logboek. Tests staan klaar als "todo". |
| 1.5 Bonnen naar Storage | 🟡 | Live volgens documentatie, met test. Oude bonnen nog verhuizen (geen haast). |
| 1.6 App Check | ⬜ | Niets van in de code. |
| 1.7 Verwerken op de desktop | ✅ | Betaling bevestigen en kassalijst goedkeuren zitten in de desktop. |
| 1.8 Datalocatie en verwerkersovereenkomst | ❓ | Database `eur3`, opslag `europe-west1` volgens documentatie. Overeenkomst: eigenaar. |
| 2 Overzichtsdocument | ✅ | Live (regels volgens documentatie). Regeltest voor lezen is er; geen test op de cijfers zelf. |
| 3 Expo-project | ⬜ | Er is nog geen app-repo. |
| 4 Inloggen en toegang | ⬜ | Ook "account verwijderen" bestaat nog niet. |
| 5 Dashboard | ⬜ | |
| 6 Modules | ⬜ | |
| 7 Testen | ⬜ | |
| 8 Bèta | ⬜ | |
| 9 Publicatie | ⬜ | Geen privacybeleid of supportpagina gevonden. |

## Wat ons nu tegenhoudt
Van de eisen vóór fase 3:

| Eis | Stand | Toelichting |
|---|---|---|
| De app hoeft niets te rekenen | 🟡 | Niet in `overzicht/`: bedragen van nog niet goedgekeurde kassalijsten, urentotalen (ook incl. BTW) en de BTW-indeling op een factuurdocument. De huidige app rekent die zelf. |
| Alle klantinvoer heeft een serverfunctie | ✅ | Betaling, kassalijst, uren, sales en bonnen. |
| Klant schrijft niet rechtstreeks in facturen, grootboek, kassalijsten, uren | ⬜ | Zie stap 1.4. |
| Klant ziet alleen eigen bedrijf, met test | ✅ | Regels en tests aanwezig; live volgens documentatie. |
| Accounts: uitnodigen, wachtwoord kiezen en vergeten, bevestigd adres verplicht | 🟡 | Alleen "verplicht" ontbreekt nog. |
| `overzicht/` bevat alles voor het dashboard | 🟡 | Jaar, maanden, BTW en openstaand staan erin. Urencijfers en "nog goed te keuren" niet. |

Let bij `fase1-verificatie-regels`: die branch is van vóór de nieuwe mappenindeling, dus controleer na samenvoegen of de wijzigingen in `firebase/` en `src/js/basis/` zijn beland.

## Zelf nakijken door de eigenaar
- Hebben alle klanten hun e-mailadres bevestigd?
- Console → Authentication: actie-URL ingesteld? Zelf registreren uitgezet?
- Draait elke klant de nieuwste versie? Dat moet vóór de oude schrijfrechten dichtgaan.
- Komen de live regels en functies nog overeen met de repo?
- Staat er een budgetalarm? Is er een verwerkersovereenkomst met klanten, en klopt de datalocatie?
- Voor later: Apple- en Google-ontwikkelaarsaccount, en testtelefoons (iPhone en Android).

## Veranderd sinds de vorige keer
Eerste keer: er was nog geen eerdere status.
