# Report: časť pull (ťahy, ramená zozadu, krčenie, bicepsy, predlaktia, nosenie, krk)
Stav: k 2026-12-10. Súbor: data/build/exercises/part-pull.json (72 záznamov: home 25, future 21, gym 26; z toho 61 z free-exercise-db a 11 vlastných záznamov s citovanými zdrojmi).
Firemná poznámka: výstup je návrh, ktorý musí overiť človek.

## Licencia (DODATOK 2026-12-10)
- Technika všetkých 61 dataset záznamov je vlastný krátky slovenský popis v 3 až 6 krokoch (fakty z datasetu a z ACE/NASM, formulácia vlastná). Prvá verzia prekladu bola prepísaná.
- Zdroj datasetu je uvedený ako "free-exercise-db (štruktúrované polia, Unlicense)", what = exercise.
- media.imagesProvenance = "uncertain" pri dataset záznamoch; pri vlastných záznamoch images = [] a imagesProvenance = null. Obrázky sa nesťahovali.
- commonMistakes a safety, ktoré pochádzali len z textu datasetu (švihanie trupom pri upažovaní, zaistenie kotúčov pri pullovere a pod.), boli vypustené, lebo text datasetu nie je spoľahlivo licencovaný.

## Domáci tier: čo sa dá a čo nie
- Vertikálny ťah doma NIE JE MOŽNÝ: domáce vybavenie nemá hrazdu (ani gumy), preto všetky zhyby, negatívy, vis a sťahovanie gumy sú future alebo gym. Jediný cvik doma s dôrazom na široký sval chrbta je pullover s jednoručkou cez stabilný povrch.
- Ťažšie varianty doma (progression):
  - Veslovanie: bent-over-two-dumbbell-row (aj palms-in) -> one-arm-dumbbell-row (jednostranne, opora na predlaktí alebo pästi) -> one-arm-kettlebell-row (jednostranne bez opory, presunuté do home s jednoručkou) -> alternating-renegade-row.
  - Zadné ramená: reverse-snow-angel -> prone-y-t-w-raise -> bent-over-dumbbell-rear-delt-raise-with-head-on-bench -> seated-bent-over-rear-delt-raise -> (future) dumbbell-lying-rear-lateral-raise.
  - Bicepsy: dumbbell-bicep-curl -> concentration-curls (jednostranne, prísna forma) -> (future) dumbbell-prone-incline-curl; hammer-curls -> standing-dumbbell-reverse-curl -> zottman-curl.
  - Priťahovanie k brade: standing-dumbbell-upright-row -> dumbbell-one-arm-upright-row.
- Veslovanie s oporou hrudníka na zemi: zdroj pre variant "na zemi" som nenašiel, preto nie je v databáze. Opora hrudníka existuje len na šikmej lavici (future/gym).
- Pomalá excentrická fáza je metóda, nie cvik; samostatný záznam nemá. Výnimka je negatívny zhyb, ktorý NASM uvádza ako samostatný stupeň progresie.
- Renegade row: wrist.note aj restriction (wrist_extension_load, modify, náhrada one-arm-kettlebell-row) hovoria, že sa robí len na rukovätiach jednoručiek, kettlebellov alebo podpier s rovným zápästím, nikdy na dlani na zemi; oporná ruka na podpere, lebo okrúhle kotúče sa kotúľajú.
- Zápästie a predlaktie doma: seated-dumbbell-palms-up-wrist-curl (flexia), seated-dumbbell-palms-down-wrist-curl (extenzia), dumbbell-forearm-pronation-and-supination (nový). Pri oboch wrist curls je restriction wrist_extension_load, modify: rozsah od neutrálnej polohy (RBFT NHS), ľahká váha.
- Bolesť: žiadny otvorený zdroj k cvikom na zápästie neuvádza presne "pri bolesti prestaň a choď k odborníkovi". Do safety som dal len to, čo zdroje hovoria: začať podľa pokynov fyzioterapeuta (RBFT NHS 2023), pracovať v rámci hranice bolesti (QVH NHS 2024), pri ostrej bolesti znížiť intenzitu (CUH NHS 2023). "Prestaň pri bolesti" je doložené len pri visu na hrazde (Physitrack) a odporúčanie lekára alebo fyzioterapeuta pri pretrvávajúcej bolesti ramena či lakťa pri zhyboch (NASM).

## Zmeny vo výbere
1. One_Arm_Kettlebell_Row: tier future -> home, required [dumbbells], alternatíva [kettlebell]. Technika je rovnaká s jednoručkou a dáva doma jednostranné veslovanie bez opory (ťažší stupeň).
2. toAuthor "Kettlebell Suitcase Carry" (future) a "Suitcase Carry" (gym) zlúčené do jedného záznamu suitcase-carry, tier home (jednoručka), alternatíva kettlebell. Takmer duplicitné; ACE Suitcase Carry používa jednoručku.
3. Pridané: dumbbell-forearm-pronation-and-supination (vlastný záznam, RBFT NHS + QVH NHS), lebo používateľ má obmedzenie zápästia a výber nemal pronáciu a supináciu.
4. Nepridané: Dumbbell_Lying_Pronation a Dumbbell_Lying_Supination z datasetu. Napriek názvu opisujú vonkajšiu rotáciu ramena, nie otáčanie predlaktia (chyba datasetu).
5. Toto som zvažoval a nepridal: Seated_One-Arm_Dumbbell_Palms-Up/Down_Wrist_Curl a Dumbbell_Lying_One-Arm_Rear_Lateral_Raise. Sú takmer duplicitné a jednostrannosť pri týchto cvikoch nemení obťažnosť.
6. ID: kebab z nameEn podľa pravidla 7; toAuthor "Band Row (seated or standing)" má nameEn "Band Row" (id band-row).

## Opravy datasetu
- Suspended_Row: text hovorí "protract", správne je sťahovanie lopatiek (retrakcia). V technike je to opravené.
- Bent-Arm_Dumbbell_Pullover: force push -> pull (pullover je ťah ramenom, sesterský Bent-Arm_Barbell_Pullover má pull).
- Bent-Arm_Barbell_Pullover: lats boli v primary aj secondary, zo secondary som ich odstránil.
- Farmers_Walk: force null -> static. Band_Assisted_Pull-Up: force null -> pull.
- Back_Flyes_-_With_Bands: mechanic compound -> isolation (pohyb len v ramennom kĺbe).
- Preacher_Curl: equipment barbell, ale inštrukcie používajú EZ tyč, preto tokeny ez_bar + preacher_bench.
- Pullover s jednoručkou (oba): dataset drží činku dlaňami pod kotúčom (zápästie v zaklonení). Pridaná restriction modify: úchop za rukoväť s rovným zápästím.
- Dumbbell_Lying_Pronation/Supination: nesprávny názov, pozri vyššie.

## Neoverené cviky a slabšie zdroje
- Všetky toAuthor cviky majú zdroj, žiadny nebol vyradený. Slabšie zdroje (nie ACE/NSCA/NASM), všetky otvorené v tejto relácii:
  - suspension-face-pull: blog výrobcu TRX (2023), autor je uvedený nejednoznačne.
  - dead-hang: Physitrack, generická stránka platformy pre fyzioterapeutov.
  - reverse-snow-angel, band-face-pull, band-lat-pulldown: The Prehab Guys (fyzioterapeuti).
  - band-row: University of Illinois Extension.
  - machine-assisted-pull-up: prepis videa na unmc.edu (útvar nie je uvedený) + NASM blog.
- negative-eccentric-pull-up: technika len z krátkej zmienky v NASM blogu (vyskoč alebo vystúp hore, pomaly spúšťaj). Je doplnená bežnými pokynmi ACE k zhybom.
- Seated_Cable_Rows: ACE stránka pre kladku (48) nemá upozornenia. commonMistakes sú prevzaté z ACE strojového veslovania (168) a takto sú aj označené.
- Bent-over rows s jednoručkami: chyby sú z ACE Bent-Over Row (verzia s veľkou činkou).
- Upright_Barbell_Row wrist.note je poznámka kurátora výberu bez zdroja (v texte je tak označená).
- Rozpor: Cable_Rear_Delt_Fly má v datasete kladky nad hlavou, ACE uvádza výšku pliec alebo nižšie. Uvedené sú obe.

## Cviky bez commonMistakes (44)
Hlavné cviky vzorov s chybami a zdrojom: zhyby (pullups, chin-up, v-bar-pullup, band-assisted, weighted, negative, machine-assisted), sťahovanie kladky (3), veslovania (two-dumbbell row 2x, one-arm-dumbbell-row, bent-over-barbell-row, seated-cable-rows, leverage-iso-row), bicepsové zdvihy (dumbbell, hammer, barbell, EZ), shrug s jednoručkami, face pull (kladka, guma, TRX), Y-T-W, snow angel, dead hang. Spolu 28 záznamov s chybami, 20 so safety.
Bez chýb (nenašiel som otvorený zdroj alebo som ho nehľadal, keďže nejde o hlavný cvik): one-arm-kettlebell-row, alternating-renegade-row, straight-arm-dumbbell-pullover, bent-over-dumbbell-rear-delt-raise-with-head-on-bench, seated-bent-over-rear-delt-raise, standing-dumbbell-upright-row, dumbbell-one-arm-upright-row, concentration-curls, standing-dumbbell-reverse-curl, zottman-curl, seated-dumbbell-palms-up-wrist-curl, seated-dumbbell-palms-down-wrist-curl, dumbbell-forearm-pronation-and-supination, farmers-walk, suitcase-carry, isometric-neck-exercise-front-and-back, isometric-neck-exercise-sides, scapular-pull-up, band-row, suspended-row, inverted-row-with-straps, dumbbell-incline-row, bent-arm-dumbbell-pullover, band-pull-apart, back-flyes-with-bands, dumbbell-lying-rear-lateral-raise, incline-dumbbell-curl, dumbbell-prone-incline-curl, t-bar-row-with-handle, inverted-row, bent-arm-barbell-pullover, straight-arm-pulldown, cable-rear-delt-fly, reverse-machine-flyes, barbell-shrug, cable-shrugs, upright-barbell-row, upright-cable-row, preacher-curl, standing-biceps-cable-curl, palms-up-barbell-wrist-curl-over-a-bench, palms-down-wrist-curl-over-a-bench, lying-face-down-plate-neck-resistance, lying-face-up-plate-neck-resistance.
Medzera v povinných cvikoch: obrátené veslovania (inverted-row, inverted-row-with-straps, suspended-row) a T-bar row nemajú chyby zo zdroja. Kandidát: Snarr a kol., "Exercise Highlight: Inverted Row" (Strength Cond J), PDF som neotvoril.

## Medzery (čo sa doma nedá trénovať)
- Vertikálny ťah (zhyby, sťahovanie) a vis: chýba hrazda, guma aj kladka.
- Ťažké veslovanie: 10-11 kg na ruku je pre 95 kg cvičenca ľahké. Dostupné sú len jednostranné varianty a výdrže; ťažšie veslovanie (závesný systém, guma, kladka) je future/gym.
- Krčenie pliec a nosenie: s 2 x 11 kg len ľahká práca na úchop a držanie tela.
- Opora hrudníka (chest-supported row, ľah na bruchu pri upažovaní) vyžaduje šikmú lavicu.
- Krk s odporom: doma len izometria rukami.

## Kontroly
Súbor sa parsuje (node). ID sú unikátne. Všetky odkazy progression a substituteId smerujú na id v tejto časti. Tokeny, svaly, vzory a enumy sú zo zoznamov. Jediný cvik s palmsOnFloor = true (one-arm-dumbbell-row) má restriction wrist_extension_load. Technika má 3 až 6 krokov. V súbore nie sú znaky en dash ani em dash.

## Zdroje (otvorené 2026-12-10)
1. ACE Exercise Library: Single-arm Row, Bent-Over Row, Seated Lat Pulldown, Seated Row (stroj, 168), Seated Row (kladka, 48), Pull-ups, Chin-ups, Hammer Curl, Seated Biceps Curl, Standing Shrug, Farmer's Carry, Suitcase Carry, Reverse Fly, Prone Scapular Stabilization Series I-Y-T-W-O. https://www.acefitness.org/resources/everyone/exercise-library/
2. NASM Exercise Library: Pull-Up, Barbell Bicep Curl, Face Pull. https://www.nasm.org/resource-center/exercise-library/
3. Cherry H., NASM blog (2022, aktualizované 2026): Chin-Ups vs. Pull-Ups. https://www.nasm.org/resource-center/blog/chin-ups-vs-pull-ups-the-difference-the-benefits-muscles-worked
4. Royal Berkshire NHS FT, Hand Therapy (2023): Wrist strengthening exercises. https://royalberkshire.nhs.uk/media/2nlmnkdu/wrist-strengthening-exercises_mar23.pdf
5. Queen Victoria Hospital NHS FT (2024): Wrist - Intermediate, Eccentric Supination/Pronation; Eccentric Flexion and Extension. https://www.qvh.nhs.uk/
6. Cambridge University Hospitals NHS FT (2023): Hand Therapy Active Wrist exercises. https://cuh.nhs.uk/patient-information/hand-therapy-active-wrist-exercises
7. The Prehab Guys (2026): Reverse Snow Angel; Long Sitting Face Pull - Band; Tall Kneeling Lat Pull Down - Band. https://theprehabguys.com/
8. University of Illinois Extension: Seated Row (band). https://eat-move-save.extension.illinois.edu/move/exercise/seated-row
9. Physitrack: Dead hang. https://www.physitrack.com/en-au/exercise-library/how-to-perform-the-dead-hang-exercise
10. TRX Training (2023): TRX Shoulder Exercises. https://www.trxtraining.com/blogs/news/trx-shoulder-exercises
11. UNMC: Assisted pull-up video transcript. https://www.unmc.edu/cfhl/_documents/assisted_pull-up_video_transcript.txt
12. free-exercise-db (štruktúrované polia, Unlicense). https://github.com/yuhonas/free-exercise-db

Zostavovacie skripty (dočasné): C:/Users/ADAM~1.BAR/AppData/Local/Temp/claude/s/071652233241/scratchpad/main.mjs (+ build-pull.mjs, build-pull-2.mjs, technique-own.mjs, validate.mjs).
