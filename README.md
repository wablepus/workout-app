# Workout App

Osobná aplikácia na posilňovanie (PWA) pre jedného používateľa. Beží offline v prehliadači Chrome na Androide, dáta sú len v prehliadači (IndexedDB), bez servera, účtov a platených služieb.

## Čo vie (etapa 1, MVP)
- Profil, obmedzenia (zápästie, náklon panvy) a miesta s vybavením. Dostupné váhy sa počítajú z kotúčov a aplikácia nikdy nenavrhne váhu, ktorú na mieste nemáš.
- Databáza 288 cvikov so slovenskými názvami, technikou, zdrojmi a poznámkami k zápästiu a držaniu panvy.
- Generátor tréningu "na teraz": miesto, partia a čas (20 až 90 min alebo bez limitu), superserie, výmena cviku, korekčný blok.
- Obrazovka "práve cvičím": zápis série ťuknutím, časovač prestávky, displej nezhasína.
- História, súhrn tréningu s rekordmi a návrhom na ďalšie použitie (dvojitá progresia).
- Export a import zálohy do JSON.

Stravovanie, plán s rotáciou a grafy prídu v ďalších etapách.

## Vývoj
```sh
npm install
npm run dev        # vývojový server
npm test           # testy jadra a zálohy (Vitest)
npm run build      # typová kontrola a produkčný build do dist/
npm run preview    # lokálne vyskúšanie buildu na /workout-app/
```
Poznámka: service worker (offline) sa zapína len v produkčnom builde.

## Dáta
- `data/exercises.json`: zostavené skriptom `npm run data:exercises` z `data/build/exercises/part-*.json` (validácia svalov, vybavenia a odkazov).
- `data/foods.usda.json`, `data/foods.off.json`: databázy potravín pre etapu 3 (`npm run data:foods`). Hodnoty preberá skript zo zdroja, nepíšu sa ručne.
- `data/rules.json`: konštanty pravidiel (série, opakovania, prestávky, progresia, výživa).

## Nasadenie na GitHub Pages
Workflow `.github/workflows/deploy.yml` pri každom pushi do `main` spustí testy, build a nasadí `dist/`. V repozitári treba v Settings, Pages, Source zvoliť **GitHub Actions**. Aplikácia beží na `https://<meno>.github.io/workout-app/`.

Názov repozitára (`workout-app`) je súčasťou adresy a `vite.config.ts` (`BASE`). Po zmene názvu alebo mena účtu sa zmení adresa a dáta v telefóne sa neprenesú, preto si pred tým urob zálohu (Viac, Záloha).

## Upozornenie
Aplikácia dáva všeobecné informácie o tréningu. Nie je to lekárska ani výživová rada, nediagnostikuje a nesľubuje nápravu zápästia ani držania tela. Pri bolesti cvičenie preruš a obráť sa na fyzioterapeuta alebo lekára. Výstupy generátora sú návrh.

## Zdroje a licencie
- Štruktúrované údaje o cvikoch: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense). Popisy techniky: 110 cvikov má vlastný popis podľa citovaných zdrojov; pri 178 cvikoch je technika skrátený preklad inštrukcií free-exercise-db (pôvod textov nie je overený, pravdepodobne bodybuilding.com), čo je uvedené v zdrojoch pri cviku. Prepísanie týchto textov je otvorená úloha. Obrázky sa načítajú z free-exercise-db ako odkazy a nie sú súčasťou repozitára.
- Potraviny: USDA FoodData Central, SR Legacy (verejná doména), a Open Food Facts (ODbL) v samostatnom súbore.
- Kód a vlastné dáta: pre osobné použitie, licencia nie je zvolená.
