# Report: part-core (trup, chrbát, strečing, ostatné)

Stav: rešerš k 2026-12-10. Firemná poznámka: výstup je návrh, ktorý musí overiť človek.

Súbor: `data/build/exercises/part-core.json`, 67 záznamov.
Vzory: core_flexion 14, core_anti_extension 9, core_rotation 6, core_lateral 8, back_extension 4, stretch_mobility 21, other 5.
Tier: home 43, future 14, gym 10.
Vstup: z výberu 54 selected a 11 toAuthor.

## Licenčný dodatok (2026-12-10), ako je uplatnený
- Technika všetkých 53 záznamov z free-exercise-db je vlastný krátky slovenský popis v 3 až 6 krokoch. Dataset slúžil len ako faktický podklad. Prvá verzia bližšia prekladu bola celá prepísaná.
- Pri každom zázname z datasetu je zdroj `{"what":"exercise","title":"free-exercise-db (štruktúrované polia, Unlicense)"}`.
- Do `media` som všade pridal `"imagesProvenance": "uncertain"`. Obrázky som nesťahoval.
- Chyby, bezpečnosť a poznámky k panve, ktoré pochádzali len z textu `instructions` v datasete, som vyradil. Ide o tieto záznamy: butt-ups, hyperextensions-back-extensions, cable-crunch, decline-crunch, exercise-ball-crunch, knee-hip-raise-on-parallel-bars, childs-pose, kettlebell-halo. Ostali len položky s otvoreným zdrojom (ACE, recenzované články, nemocničné príručky). Pri knee-hip-raise a hanging-leg-raise je pelvisNote podložená štúdiou Workman 2008.

## Zmeny vo výbere
- **Vyradený Cat_Stretch.** Nahradil ho nový záznam `cat-cow` podľa ACE (fáza mačky je jeho súčasťou), takže by išlo o duplicitu. Cat-cow robíme s rukami na podperách.
- **Doplnený `supine-pelvic-tilt`** (podsadenie panvy v ľahu). Zdroje: ACE Supine Pelvic Tilts a Hinge Health. Je to základ korekčného bloku a v datasete chýba.
- **Doplnený `modified-side-plank`** (bočný plank na kolene a predlaktí) podľa ACE Side Plank (Modified). Je to ľahší stupeň reťaze bočného planku.
- **Všetkých 11 toAuthor cvikov je vytvorených so zdrojom.** Pri dvoch je zdroj slabý, pozri časť "Neoverené alebo slabo podložené".
- **Barbell_Ab_Rollout_-_On_Knees ponechaný.** Je to gym varianta kolieska; ab_wheel je uvedené ako alternatívne vybavenie.

## Opravy datasetu
- Lower_Back_Curl: primárny sval abdominals som zmenil na lower back. Je to extenzia chrbta, poznámka kurátora to potvrdzuje.
- Kneeling_Hip_Flexor: vedľajší sval quadriceps bol duplicitný s primárnym, odstránil som ho.
- External_Rotation_with_Band: mechanic compound som zmenil na isolation. Ide o jednokĺbovú rotáciu, rovnako ako pri verzii s kladkou.
- Barbell_Ab_Rollout_-_On_Knees: difficulty expert som zmenil na intermediate. Je to ľahšia verzia z kľaku (poznámka kurátora).
- **Doplnené hodnoty, ktoré v datasete chýbali (null):**
  - Pole mechanic: isolation pri strečingoch a compound pri Side_Bridge, Worlds_Greatest_Stretch a Rope_Jumping.
  - Pole force: Rope_Jumping a Kettlebell_Halo majú force null, zvolil som "push". Hodnota je dohodnutá, nie zo zdroja.
- Side_Bridge má v datasete prázdne inštrukcie. Techniku som napísal podľa ACE Side Plank with Straight Leg (opora na predlaktí).
- Mountain_Climbers majú ako primárny sval quadriceps. Ponechal som to, lebo opravu by som nevedel podložiť zdrojom.
- Kettlebell_Halo nemá v datasete obrázky, preto `images: []`.

## Zápästie (klasifikácia)
- **Predlaktia (štandard, bez záťaže zápästia):**
  - plank, butt-ups
  - side-bridge, modified-side-plank, forearm-side-plank-with-hip-dips, forearm-side-plank-with-top-leg-raise
  - stability-ball-stir-the-pot
  - calf-stretch-elbows-against-wall, doorway-chest-stretch
- **palmsOnFloor = true, všetky s obmedzením wrist_extension_load a efektom modify:**
  - mountain-climbers, exercise-ball-pull-in, suspended-reverse-crunch, worlds-greatest-stretch: na podperách na kľuky
  - bird-dog: podpery alebo predlaktia, ako náhrada `dead-bug`
  - cat-cow: podpery
- **Úchop s rovným zápästím:** ab-roller, barbell-ab-rollout-on-knees, suspended-fallout, cvičenia vo vise.
- **Zdroje k úprave opory:**
  - Úprava "na predlaktia": HSS/SilverSneakers (Karp 2018) pri planku, aby sa odľahčilo zápästie.
  - Úprava "na podpery": Inquirer 2021, kde šesťhranné jednoručky odstraňujú hlboké ohnutie zápästia. Ide o trénerský zdroj, nižšia sila.
- **Bez zdroja:** pre bird dog na predlaktiach a pre cat-cow na pästiach alebo predlaktiach som špecifický klinický zdroj nenašiel. Preto `fistsOk: false` všade a pri cat-cow aj `forearmsOk: false`. Pri bird dog je opora o predlaktia povolená len analógiou k planku (HSS). Označené ako neoverené.
- Strečing ohýbačov zápästia ide do pasívneho záklonu zápästia bez váhy tela. Je to v poznámke wrist.note, s pokynom len mierny až stredný ťah (Kaiser Permanente).

## Korekčný blok pre panvu (pole `corrective`)
Značku som dal len tam, kde zdroj uvádza súvis s daným typom náklonu:

| Cvik | corrective | Zdroj |
|---|---|---|
| supine-pelvic-tilt | pelvic_tilt_anterior | Hinge Health 2024 (posterior tilt pôsobí proti prednému náklonu), ACE technika |
| dead-bug | pelvic_tilt_anterior | NASM (Cherry 2021, akt. 2026) |
| plank (s podsadením panvy) | pelvic_tilt_anterior | NASM (plank s vedomou polohou panvy); Schoenfeld 2014 (EMG plank s podsadením) |
| pelvic-tilt-into-bridge | pelvic_tilt_anterior | NASM (glute bridges) |
| kneeling-hip-flexor | pelvic_tilt_anterior | NASM (polkľak s podsadením a stiahnutým zadkom); Preece 2021 (stretch flexorov bedra okamžite znížil predný náklon o 1,2 stupňa) |
| on-your-side-quad-stretch | pelvic_tilt_anterior | NASM odporúča strečing flexorov bedra; dataset uvádza, že tlačením boku dopredu sa naťahuje flexor bedra (inferencia, priamy zdroj pre rectus femoris stretch nemám) |
| 90-90-hamstring, leg-up-hamstring-stretch | pelvic_tilt_posterior | NASM (strečing hamstringov pri zadnom náklone); Han 2016 (stuhnuté hamstringy vedú k zadnému náklonu) |
| lower-back-curl, superman, weighted-ball-hyperextension, hyperextensions-back-extensions | pelvic_tilt_posterior | NASM (kontrolované extenzie chrbta) |

- **Glute bridge** je v dolnej časti. Odkazujem naň cez `butt-lift-bridge`: dataset Butt_Lift_Bridge s názvom "Butt Lift (Bridge)" preložený na kebab. Ak dolná časť zvolí iné id (napr. `glute-bridge`), treba upraviť progression.harder pri `pelvic-tilt-into-bridge`.
- **Bez značky corrective** (zdroj typ náklonu neuvádza): bird-dog, side-bridge, hollow-body-hold, cat-cow, standing-pelvic-tilt.
- **Obmedzenia pelvic_tilt_anterior s efektom modify:**
  - crunches: ACE uvádza, že ťah flexorov bedra preklápa panvu dopredu.
  - flat-bench-lying-leg-raise: podľa Workman 2008 je pri prednom náklone nižšia aktivita priameho brušného svalu. Náhrada `reverse-crunch`.
  - Nápravu neprisľubujem.
- **pelvisNote** je pri zdvihoch nôh a pri cvikoch typu skracovačky, ak je podložená:
  - crunches, reverse-crunch, air-bike: ACE
  - janda-sit-up, flat-bench-lying-leg-raise, hanging-leg-raise, knee-hip-raise: Workman 2008
  - hanging-knee-raise: Healthline
  - leg-pull-in, jackknife-sit-up, decline-crunch, exercise-ball-crunch, cable-crunch: null, zdroj chýba

## Neoverené alebo slabo podložené
- `side-bend-on-back-extension-bench`: jediný zdroj je WorkoutLabs (fitness web bez autora). Ponechané, ale slabé, odporúčam overiť.
- `hanging-knee-raise`: Healthline (CPT, recenzia NASM-CPT, 2021), spotrebiteľský zdroj. Doplnené EMG štúdiou Workman 2008 pre panvu.
- `band-pallof-press`: Catalyst Athletics (trénerský web).
- `stability-ball-stir-the-pot`: Physitrack (fyzioterapeutická platforma) a Youdas 2018 (EMG, recenzované).
- `bird-dog` na predlaktiach a `cat-cow` na podperách: úpravu opory zdroj pre tieto konkrétne cviky neopisuje.
- Mountain climbers na podperách: princíp je z Inquirer 2021, nie z klinického zdroja.

## Cviky bez commonMistakes
51 z 67 záznamov nemá commonMistakes. Väčšinou ide o strečing a doplnkové cviky.

Medzi hlavnými cvikmi na brucho chýbajú chyby pri týchto:
- hyperextensions-back-extensions: chyby z datasetu som vyradil kvôli licencii
- flat-bench-lying-leg-raise, hanging-leg-raise
- russian-twist: ACE má len verziu na fitlopte bez chýb
- pallof-press, band-pallof-press, hollow-body-hold, stability-ball-stir-the-pot

Chyby majú tieto záznamy (16), všetky so zdrojom ACE, Catalyst, Healthline alebo UMass:
- plank, dead-bug, bird-dog, side-bridge
- crunches, reverse-crunch, air-bike, superman
- ab-roller, barbell-ab-rollout-on-knees, exercise-ball-pull-in, hanging-knee-raise
- supine-pelvic-tilt, kneeling-hip-flexor, on-your-side-quad-stretch, doorway-chest-stretch

## Medzery (domáce vybavenie)
- Bez hrazdy doma nejdú visy (zdvihy nôh a kolien vo vise, one-handed-hang). Náhrada: zdvihy nôh v ľahu a reverse crunch.
- Antirotácia (Pallof) doma nejde bez gumy alebo kladky. Doma ostáva len rotácia (russian twist, spell caster, bicykel).
- Bočné uklony so záťažou sú doma obmedzené na jednoručku do ~11 kg.
- Extenzie chrbta doma len s vlastnou váhou (superman, lower-back-curl). Záťažová extenzia potrebuje fitloptu alebo lavicu na hyperextenzie.
- Kolečko, závesný systém a fitlopta sú v tieri future (treba dokúpiť).

## Overenie
| Tvrdenie | Stav | Poznámka |
|---|---|---|
| Preece 2021: hip flexor stretch zvýšil pasívnu extenziu bedra o 2,6 stupňa a znížil predný náklon o 1,2 stupňa (n=23 mužov) | potvrdené | abstrakt PMID 34090549 |
| Workman 2008: Janda sit-up má najvyššiu aktivitu priameho brušného svalu a najnižšiu aktivitu rectus femoris; podsadenie panvy dáva viac aktivity priameho brušného svalu ako predný náklon | potvrdené | abstrakt PMID 18714231 |
| Schoenfeld 2014: plank s podsadením panvy mal vyššiu aktivitu externého šikmého svalu | potvrdené | abstrakt PMID 25325773 |
| Han 2016: stuhnuté hamstringy vedú k zadnému náklonu a zníženej lordóze | potvrdené | úvod abstraktu PMID 27197706 |
| Youdas 2018: stir the pot aktivuje RA, EO a IO nad 61 % MVIC | potvrdené | abstrakt PMID 28922049 |
| NASM: odporúčania pre predný a zadný náklon | potvrdené | stránka otvorená 2026-12-10, autor H. Cherry |
| Technika ACE (cvik 7, 9, 14, 15, 32, 52, 60, 76, 99, 101, 142, 147, 149, 241) | potvrdené | stránky stiahnuté v tejto relácii |

## Zdroje
1. free-exercise-db, Unlicense, https://github.com/yuhonas/free-exercise-db (štruktúrované polia)
2. ACE Exercise Library, https://www.acefitness.org/resources/everyone/exercise-library/ (ID 7, 9, 14, 15, 32, 52, 60, 76, 99, 101, 142, 147, 149, 241)
3. Cherry H., NASM (2021, akt. 2026) Pelvic Tilt: How Personal Trainers Can Assess and Address It in Clients, https://www.nasm.org/resource-center/blog/recovery/pelvic-tilt-how-personal-trainers-can-assess-and-address-it-in-clients
4. Preece SJ et al. (2021) J Manipulative Physiol Ther, https://pubmed.ncbi.nlm.nih.gov/34090549/
5. Workman JC et al. (2008) J Strength Cond Res, https://pubmed.ncbi.nlm.nih.gov/18714231/
6. Schoenfeld BJ et al. (2014) Sports Biomech, https://pubmed.ncbi.nlm.nih.gov/25325773/
7. Han HI et al. (2016) J Back Musculoskelet Rehabil, https://pubmed.ncbi.nlm.nih.gov/27197706/
8. Youdas JW et al. (2018) Physiother Theory Pract, https://pubmed.ncbi.nlm.nih.gov/28922049/
9. Hinge Health (2024) Posterior pelvic tilt, https://www.hingehealth.com/gb/en/resources/articles/posterior-pelvic-tilt/
10. Hinge Health (2025) Hollow body hold, https://www.hingehealth.com/gb/en/resources/articles/hollow-body-hold/
11. Karp A., HSS/SilverSneakers (2018), https://news.hss.edu/what-to-do-if-pushups-planks-and-other-exercises-hurt-your-wrists/
12. Greenblatt AB, Philadelphia Inquirer (2021), https://inquirer.com/health/wellness/wrist-pain-exercise-modifications-plank-pushup-20210209.html
13. Physitrack: Swiss Ball Stir the Pot; Side planking with dips; Pectoralis stretching (physitrack.com)
14. Catalyst Athletics: Pallof Press; Ab Rollout (catalystathletics.com)
15. Healthline (2021) Hanging Knee Raises, https://www.healthline.com/health/fitness/hanging-knee-raises
16. WorkoutLabs: Roman Chair Side Bends, https://workoutlabs.com/exercise-guide/roman-chair-hyperextension-bench-side-bends/
17. Kaiser Permanente / WebMD Ignite (2026) Wrist flexor stretch; MSD Manual (2026) Wrist Extensor Stretch; UMass Memorial Health: Doorway Pectoral Stretch
