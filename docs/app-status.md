# Hoe ver zijn we met de telefoon-app?
Bijgewerkt: 29 december 2026 (alleen fase 2 tot en met 6, met de hand; de rest is van 25 december) · op basis van d7e2327 (gelijk aan origin/main), plus de nog niet vastgelegde tekst in de roadmap en CLAUDE.md

**Klaar om aan de app te beginnen: nog niet** — klanten hebben nog oude schrijfrechten en een bevestigd e-mailadres is nog niet verplicht. De basis van de app staat er al, met alleen de testdatabase.
**Volgende stap:** alle klanten hun e-mailadres laten bevestigen (status staat in Instellingen).

## Per fase
✅ klaar en live · 🟡 deels · ⬜ nog niet · ❓ niet na te gaan. Tests zijn gezien, maar bij deze controle niet gedraaid.

| Fase | Stand | Wat nog moet |
|---|---|---|
| 0 Voorbereiding | 🟡 | Emulator en regeltests staan er. Een apart test-project is er niet (alleen emulator). Budgetalarm ❓. |
| 1.1 Bevestigd e-mailadres verplicht | 🟡 | Bevestigscherm is live, met knop "Later". De regels staan op branch `fase1-verificatie-regels`, niet live. |
| 1.2 Uitnodigen en account | 🟡 | Live volgens documentatie, met test. Open: eigen scherm via actie-URL ❓, alle klanten bevestigd ❓, zelf registreren uit in Console ❓. |
| 1.3 Klantinvoer via server (betaling, kassa, uren, sales) | ✅ | Code, tests en schermen er; functies en leesregels live volgens documentatie. |
| 1.4 Oude schrijfrechten dicht | 🟡 | Klaar en getest op de testserver (29 dec 2026): een klant mag alleen nog lezen. Moet nog live, na akkoord. |
| 1.5 Bonnen naar Storage | 🟡 | Live volgens documentatie, met test. Oude bonnen nog verhuizen (geen haast). |
| 1.6 App Check | ⬜ | Niets van in de code. |
| 1.7 Verwerken op de desktop | ✅ | Betaling bevestigen en kassalijst goedkeuren zitten in de desktop. |
| 1.8 Datalocatie en verwerkersovereenkomst | ❓ | Database `eur3`, opslag `europe-west1` volgens documentatie. Overeenkomst: eigenaar. |
| 2 Overzichtsdocument | ✅ | Live, ook facturen, urentotalen en open kassalijsten, met tests. Inkoopfacturen zitten er nog niet in. |
| 3 Expo-project | 🟡 | Basis staat in `ys-boekhouding-app` en is op een iPhone bekeken. EAS volgt met het Apple-account. |
| 4 Inloggen en toegang | 🟡 | Gebouwd en door de eigenaar op een iPhone bekeken, met verzonnen bedrijven. Twee functies nog niet live; Face ID testen in de eerste eigen build. |
| 5 Dashboard | 🟡 | Gebouwd en vergeleken met de desktop. Nog op een telefoon bekijken. |
| 6 Modules | 🟡 | Uren, Sales, Facturen (met betaling melden en PDF), Bonnen en Kassa gebouwd, getest en door de eigenaar op de iPhone bekeken. Android nog niet. Inkoopfacturen: voor nu niet. |
| 7 Testen | 🟡 | Eerste ronde goed: afscherming, tegelijk werken, bedragen, foutsituaties, schermformaten. Nog: echte Android en iPad, veel gegevens, en opnieuw na het dichtzetten van oude schrijfrechten. |
| 8 Bèta | ⬜ | |
| 9 Publicatie | ⬜ | Geen privacybeleid of supportpagina gevonden. |

## Wat ons nu tegenhoudt
Van de eisen vóór fase 3:

| Eis | Stand | Toelichting |
|---|---|---|
| De app hoeft niets te rekenen | ✅ | Alles staat klaar in `overzicht/`; een test in de app houdt rekenwerk tegen. |
| Alle klantinvoer heeft een serverfunctie | ✅ | Betaling, kassalijst, uren, sales en bonnen. |
| Klant schrijft niet rechtstreeks in facturen, grootboek, kassalijsten, uren | 🟡 | Klaar, nog niet live. Zie stap 1.4. |
| Klant ziet alleen eigen bedrijf, met test | ✅ | Regels en tests aanwezig; live volgens documentatie. |
| Accounts: uitnodigen, wachtwoord kiezen en vergeten, bevestigd adres verplicht | 🟡 | Alleen "verplicht" ontbreekt nog. |
| `overzicht/` bevat alles voor het dashboard | ✅ | Jaar, maanden, BTW, openstaand, uren en "nog goed te keuren". |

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
