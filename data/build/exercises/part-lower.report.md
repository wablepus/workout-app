# Report: časť LOWER (squat, lunge, hinge, hip_thrust, knee_flexion, knee_extension, calf_raise, hip_abduction, hip_adduction)
Stav: rešerš k 2026-12-10

Výstup: `data/build/exercises/part-lower.json`: 81 záznamov (62 z free-exercise-db, 19 napísaných z citovaných zdrojov). Tier: home 38, future 16, gym 27. commonMistakes má 57 záznamov, safety 31, pelvisNote 44.

Firemná poznámka: výstup je návrh, ktorý musí overiť človek (technika, chyby a bezpečnosť sú parafrázy zdrojov, nie odborné posúdenie konkrétneho človeka).

## Licenčný dodatok (DODATOK 2026-12-10)
- Žiadna technika nie je preklad viet z `instructions` free-exercise-db. Každý záznam má vlastný slovenský popis v 3 až 6 krokoch. Fakty pochádzajú z datasetu (štruktúrované polia) a z citovaných zdrojov (ACE, NASM a ďalšie, s URL).
- Pri dataset záznamoch je v sources `free-exercise-db (štruktúrované polia, Unlicense)`.
- `media.imagesProvenance`: `"uncertain"` pri dataset záznamoch (URL obrázkov sme ponechali, nič sa nesťahovalo), `"none"` pri napísaných záznamoch (`images: []`).
- Vynechali sme zastarané tvrdenie z datasetu „koleno nesmie ísť pred špičky“ (Dumbbell_Squat, Barbell_Squat, lunges). Straub a Powers 2024 opisujú posun píšťaly dopredu ako nastaviteľný parameter, nie ako chybu. ACE Front Squat dokonca príliš zvislú píšťalu uvádza ako chybu.

## Zmeny vo výbere
| Zmena | Položka | Dôvod |
|---|---|---|
| zlúčené | toAuthor „Two-Hand Kettlebell Swing“ (future) + „Two-Arm Kettlebell Swing“ (gym) -> `kettlebell-svih-oboma-rukami` (future) | Ide o ten istý cvik. |
| zlúčené | toAuthor „Backpack-Loaded Bulgarian Split Squat“ -> alternatívy vybavenia v `bulharsky-drep-s-jednoruckami` | Technika je rovnaká, líši sa len záťaž: [backpack, elevated_surface], [backpack, dumbbells, elevated_surface]. |
| zlúčené | toAuthor „Dumbbell Hip Thrust on Bench“ -> alternatíva [bench_flat, dumbbells] v `hip-thrust-o-hranu-gauca` | Cvik je rovnaký, gauč alebo lavička. |
| nevytvorené | toAuthor „Standing Cable Hip Abduction“ (gym) | Nenašiel sa otvorený zdroj s technikou. Stránka ACE 155 Standing Hip Abduction nemá text krokov. Pozri sekciu Neoverené. |
| pridané | `drep-v-strihu` (statický split squat, home) | Dataset má len Split_Squats (skokový, kategória stretching). Statický split squat je prvý stupeň reťaze drep -> split squat -> bulharský drep. Zdroj: Physitrack. |
| pridané | `jednonozny-rumunsky-mrtvy-tah-bez-zataze` (home) | Medzistupeň medzi RDL s jednoručkami a jednonožným RDL s jednoručkou. Zdroj: ACE 329. |
| pridané | `prinozovanie-v-lahu-na-boku` (home) | Ľahší stupeň pred kodanským plankom. Doma inak niet adduktorového cviku pre začiatočníka. Zdroj: ACE 39. |
| ponechané | všetkých 62 vybraných dataset cvikov | Žiadny nie je nevhodný. Tri s oporou o dlane (Hip_Circles_prone, Glute_Kickback, Floor_Glute-Ham_Raise) majú restriction `wrist_extension_load` / `modify` (predlaktia, päste alebo podpery). |
| poznámka | Single-Leg_High_Box_Squat | Podľa textu datasetu ide o jednonožný výstup na vysokú podložku, nie o drep. Pomenované `jednonozny-vystup-na-vysoku-podlozku`. V reťazi slúži ako most k drepu na stoličku. |
| poznámka | Kettlebell_One-Legged_Deadlift, Goblet_Squat, Kettlebell_Pistol_Squat | Dataset ich robí s kettlebellom. Doma sa robia s jednoručkou: required = dumbbells, alternatíva kettlebell. |

## Reťaze progresií (home)
- Kolenovo dominantné jednonožné: `drep-s-vlastnou-vahou` -> `drep-s-jednoruckou-pred-hrudnikom` -> `drep-v-strihu` -> `bulharsky-drep-s-jednoruckami` -> `jednonozny-drep-na-stolicku` (box pistol) -> `shrimp-drep` -> `pistolovy-drep`. Vedľajšia vetva: `vystupy-na-podlozku-s-jednoruckami` -> `jednonozny-vystup-na-vysoku-podlozku` -> `jednonozny-drep-na-stolicku`.
- Výpady: `drep-v-strihu` -> `zanozovanie-s-jednoruckami` -> `vypad-vpred-s-jednoruckami` -> `vypady-v-chodze`. Frontálna rovina: `siroky-drep-s-jednoruckou` -> `kozacky-drep`.
- Hinge: `rumunsky-mrtvy-tah-s-jednoruckami` -> `jednonozny-rumunsky-mrtvy-tah-bez-zataze` -> `jednonozny-rumunsky-mrtvy-tah-s-jednoruckou`.
- Hip thrust: `gluteus-mostik` -> `jednonozny-gluteus-mostik` -> `hip-thrust-o-hranu-gauca` -> `jednonozny-hip-thrust-o-hranu-gauca`.
- Zakopávanie: `sklz-paty-na-uteraku-v-lahu` -> `zakopavanie-v-moste-na-uteraku` (obe nohy, potom jedna) -> `nordicke-zakopavanie-na-zemi`.
- Predkopávanie: `obrateny-nordic` -> `sissy-drep`. Lýtka: `vypony-s-jednoruckami-na-podlozke` -> `jednonozny-vypon-na-schodiku`.
- Adduktory: `prinozovanie-v-lahu-na-boku` -> `kodansky-plank-na-predlakti`. Abduktory: `unozovanie-v-lahu-na-boku` -> `monster-walk-s-gumami` (future).
- Future a gym: `mrtvy-tah-s-kettlebellom` -> `kettlebell-svih-oboma-rukami` -> `kettlebell-svih-jednou-rukou` -> `kettlebell-zhyb-na-plece-jednou-rukou`; `mrtvy-tah-s-trap-bar-cinkou` -> `mrtvy-tah-s-velkou-cinkou`; `mostik-s-velkou-cinkou` -> `hip-thrust-s-velkou-cinkou`. Všetky odkazy smerujú na id v tejto časti.
- Poradie split squat -> bulharský drep -> shrimp drep potvrdzuje aj komunitná wiki r/bodyweightfitness (zrkadlo https://asdjflk.github.io/r/bodyweightfitness/wiki/exercises/squat, len orientačne) a Inspire US Foundation.

## Opravy datasetu
- Cable_Hip_Adduction: primary quadriceps -> adductors. Text opisuje adduktory, „abduct“ v texte je chyba.
- Barbell_Deadlift: primary lower back -> hamstrings, glutes, lower back. NASM uvádza ako hlavné svaly sedacie svaly, stehná a hamstringy. Quadriceps je v sekundárnych.
- Barbell_Step_Ups: quadriceps bol zároveň v primary aj secondary. Odstránený zo secondary.
- Glute_Kickback: mechanic compound -> isolation (jednokĺbová extenzia bedra, ACE Quadruped Bent-knee Hip Extensions).
- Front_Barbell_Squat: difficulty expert -> intermediate (ACE Front Squat: Intermediate).
- Hip_Circles_prone: kategória datasetu je stretching. Zaradené ako loadType/repProfile mobility.
- One-Arm_Kettlebell_Swings: dataset má prázdne instructions. Technika je napísaná podľa ACE Single Arm Swing.
- Vertical_Swing: dataset ho vedie ako beginner. Pre výbušný švih s výskokom sme dali intermediate (odhad z praxe).
- Weighted_Sissy_Squat a Floor_Glute-Ham_Raise: ponechané ako expert.
- Dataset opisuje Goblet_Squat a pištoľový drep s kettlebellom, my s jednoručkou. Floor_Glute-Ham_Raise zachytáva pád na dlane, my na päste alebo podpery.

## pelvisNote a restrictions panvy
- Drepy (squat pattern, pištoľ, shrimp, leg press): Straub a Powers 2024. Keď hĺbka prekročí dostupnú flexiu bedier, panva sa sklopí dozadu a driek sa ohne, čo zvyšuje tlak a strih na driekovú chrbticu. Predklon trupu cez ohnutý driek znižuje toleranciu záťaže. Tieto cviky majú restriction `pelvic_tilt_posterior` / `modify` (obmedziť hĺbku). Leg press: aj ACE Seated Leg Press (neodliepať zadok, nezaokrúhliť driek).
- Hinge (všetky mŕtve ťahy, RDL, švihy, good morning, pull-through): ACE Hip Hinge (kontakt hlava, hrudná chrbtica, krížová kosť, driek sa neprehýba) a Cherni a kol. 2026. Pri ťažkej záťaži a únave rastie ohnutie drieku a strih. Podľa tohto prehľadu je dôležitejšia kontrola lumbopelvickej oblasti než úplne strnulá poloha. Restriction sme nedávali, zdroj neuvádza súvis s typom náklonu panvy.
- Mostíky a hip thrusty, zanožovanie v kľaku: ACE Glute Bridge a Quadruped Hip Extensions. Príliš vysoký zdvih bokov alebo nohy prehýba driek. Tieto cviky majú restriction `pelvic_tilt_anterior` / `modify`.
- Jednonožné drepy: ACE Single Leg Squat (panva vodorovná). Unožovanie a prinožovanie: ACE (dvíhať, kým sa panva nezačne nakláňať). Wall sit: ACE Stability Ball Wall Squats (kontakt kostrče a drieku s oporou).
- Nič neprisľubuje nápravu náklonu panvy. Typ náklonu u používateľa je neznámy, preto sú restrictions len `modify` s poznámkou.

## Neoverené cviky (nevytvorené alebo so slabým zdrojom)
- **Standing Cable Hip Abduction (gym): nevytvorené.** Nenašiel sa otvorený zdroj s krokmi. Stránka ACE 155 je bez textu a NASM ju v knižnici nemá. Ako náhrada v gym tieri slúži `unozovanie-na-stroji`, doma `unozovanie-v-lahu-na-boku`.
- `shrimp-drep`: technika podľa Inspire US Foundation a Liftosaur. Oba sú blogy, recenzovaný ani fyzioterapeutický zdroj sa nenašiel (GMB a MasterClass blokovali prístup).
- `kozacky-drep`: Catalyst Athletics (trénerský web) a chyba z ACE Side Lunge (príbuzný cvik). PDF Monash University sme neotvárali (binárny súbor).
- `pretiahnutie-gumy-pomedzi-nohy`: Generation Iron (blog). Ani ACE, ani NASM tento cvik nemajú.
- `kodansky-plank-na-predlakti`: definíciu cviku dáva Schaber a kol. 2021 (hornú nohu drží partner, spodná sa spúšťa k zemi). Opora hornej nohy o gauč namiesto partnera je prax, zdroj ju neopisuje. Krátka páka s oporou pri kolene (úroveň 2 v Harøy 2019) sa našla len vo výsledku vyhľadávania (záznam ISRCTN), neotvorená, preto ju záznam neuvádza.
- `zakopavanie-v-moste-na-uteraku`: The Prehab Guys opisuje jednonožnú verziu. Obojnožná verzia je odvodená z ACE Stability Ball Hamstring Curl (rovnaký pohyb, iná podložka).
- `jednonozny-vypon-na-schodiku`: ACE opisuje jednonožný výpon pri stene. Pokles päty pod úroveň schodíka berieme zo Standing_Dumbbell_Calf_Raise (fakty z datasetu).
- Nordic (Floor_Glute-Ham_Raise): technika z faktov datasetu. Otvorený zdroj s chybami a bezpečnosťou sa nepodarilo načítať (Europe PMC: chyba spojenia), preto commonMistakes chýba.

## Cviky bez commonMistakes (24)
vydrz-v-podrepe-pri-stene (má safety), hack-drep-na-stroji, drep-v-strihu-so-zadnou-nohou-v-zavese (má safety), kettlebell-zhyb-na-plece-jednou-rukou, zanozovanie-na-kladke, sklz-paty-na-uteraku-v-lahu, nordicke-zakopavanie-na-zemi, zakopavanie-s-gumou-v-sede, nordicke-zakopavanie-na-stroji, sissy-drep, predkopavanie-na-stroji, jednonozny-vypon-na-schodiku, vypony-s-jednoruckami-na-podlozke, vypon-v-sede-s-jednoruckou, vypony-s-gumou, vypony-na-stroji-v-stoji, vypony-na-stroji-v-sede, krazenie-bedrom-v-kluku, monster-walk-s-gumami, unozovanie-na-stroji, kodansky-plank-na-predlakti (má safety), prinozovanie-s-gumou-v-stoji, prinozovanie-na-kladke, prinozovanie-na-stroji.
Všetky hlavné cviky vzorov majú chyby zo zdroja: drepy, výpady, bulharský drep, step-upy, RDL, mŕtve ťahy, hip thrust a mostíky, švihy, leg press, zakopávania na stroji, jednonožné drepy.

## Medzery (čo sa s domácim vybavením nedá dobre trénovať)
- Ťažký obojnožný drep a mŕtvy ťah: pre 95 kg človeka sú 2 x 11 kg len rozcvička alebo vysoké opakovania. Doma nesú záťaž jednonožné cviky (bulharský drep, box pistol, shrimp, pištoľ, jednonožný RDL a hip thrust).
- Zakopávanie: medzi sklzom na uteráku a nordickým zakopávaním je doma len zakopávanie v moste. Nordic je pre 95 kg veľmi ťažký a ľahšie sa dávkuje rozsahom (pomoc rukami).
- Izolované predkopávanie: doma len obrátený nordic a sissy drep. Oba sú náročné na kolená, dávkujú sa rozsahom.
- Lýtka: doma sa dá zaťažiť len vlastnou váhou na jednej nohe a jednou jednoručkou.
- Abduktory a adduktory: bez gúm doma len cviky v ľahu na boku a kodanský plank.

## Overenie
| Tvrdenie | Stav | Poznámka |
|---|---|---|
| Hĺbka nad dostupnú flexiu bedier vedie k zadnému sklopeniu panvy a flexii drieku (Straub a Powers 2024) | potvrdené | Plný text PMC10987311, sekcia o hĺbke drepu. |
| Predklon cez flexiu drieku znižuje toleranciu kompresie a kontrolu strihu (Straub a Powers 2024) | potvrdené | Plný text, sekcia Trunk Inclination. |
| Široký postoj nad 150 % šírky ramien zvyšuje valgózny moment v kolene o 23 % (Straub a Powers 2024) | potvrdené | Plný text, sekcia Stance width; použité v safety širokého drepu. |
| Únava a vysoká záťaž zvyšujú flexiu chrbtice pri mŕtvom ťahu (Cherni a kol. 2026) | potvrdené | Plný text PMC13120164. |
| Technika obráteného nordicu: vystreté bedrá, pevný trup, záklon v rozsahu pod kontrolou (Bouguezzi a kol. 2024) | potvrdené | Plný text PMC11676464, metodika. |
| Definícia kodanského cviku (Schaber a kol. 2021) | potvrdené | Plný text PMC8486394. |
| Postupný kodanský program začína izometriou kvôli bolesti svalov (Ahluwalia 2025) | potvrdené | Protokol PMC12414151. |
| Chyby z NASM Exercise Library (17 stránok) a ACE Exercise Library (47 stránok) | potvrdené | Stránky otvorené 2026-12-10 cez HTTP. |
| Úroveň 2 Harøy 2019 (krátka páka) | neoverené | Len výsledok vyhľadávania, nepoužité v zázname. |

## Zdroje
1. Straub RK, Powers CM (2024). A Biomechanical Review of the Squat Exercise: Implications for Clinical Practice. Int J Sports Phys Ther. https://pubmed.ncbi.nlm.nih.gov/38576836/ (klinický prehľad)
2. Cherni B a kol. (2026). Beyond the Neutral Spine: A Narrative Review and Modern Framework for Low Back Injury Prevention in Deadlifting. Sports (Basel). https://pubmed.ncbi.nlm.nih.gov/42043083/ (naratívny prehľad)
3. Bouguezzi R a kol. (2024). The Effects of Reverse Nordic Exercise Training... J Funct Morphol Kinesiol. https://pubmed.ncbi.nlm.nih.gov/39728249/ (štúdia)
4. Schaber M a kol. (2021). The Neuromuscular Effects of the Copenhagen Adductor Exercise: A Systematic Review. Int J Sports Phys Ther. https://pubmed.ncbi.nlm.nih.gov/34631242/ (systematický prehľad)
5. Ahluwalia AA, Ramteke SU (2025). Modified progressive Copenhagen exercise... study protocol. BMJ Open Sport Exerc Med. https://pubmed.ncbi.nlm.nih.gov/40922805/ (protokol RCT)
6. American Council on Exercise (bez dátumu, otvorené 2026-12-10). ACE Exercise Library. https://www.acefitness.org/resources/everyone/exercise-library/ (konkrétne URL v každom zázname; odborná organizácia)
7. National Academy of Sports Medicine (bez dátumu, otvorené 2026-12-10). NASM Exercise Library a blog Wall Sits. https://www.nasm.org/resource-center/exercise-library (odborná organizácia)
8. Physitrack (otvorené 2026-12-10). How to perform the Split Squat. https://www.physitrack.com/en-gb/exercise-library/how-to-perform-the-split-squat-exercise (fyzioterapeutická platforma)
9. The Prehab Guys (otvorené 2026-12-10). Single Leg Hamstring Curl - Slider. https://theprehabguys.com/vimeo-video/single-leg-hamstring-curl-slider/ (fyzioterapeuti)
10. South Tees Hospitals NHS Foundation Trust (otvorené 2026-12-10). Sit to stand from chair. https://www.southtees.nhs.uk/resources/sit-to-stand-from-chair-combined/ (nemocnica NHS)
11. University of Illinois Extension (otvorené 2026-12-10). Wall Sits. https://eat-move-save.extension.illinois.edu/move/exercise/wall-sits (univerzita)
12. Catalyst Athletics (otvorené 2026-12-10). Cossack Squat. https://catalystathletics.com/exercise/584/Cossack-Squat/ (trénerský web)
13. Inspire US Foundation (otvorené 2026-12-10). Shrimp Squat. https://www.inspireusafoundation.org/shrimp-squat/ (blog)
14. Liftosaur (otvorené 2026-12-10). Bodyweight Shrimp Squat. https://www.liftosaur.com/exercises/bodyweight-shrimp-squat (blog aplikácie)
15. Generation Iron (otvorené 2026-12-10). Banded Pull Through Exercise Guide. https://generationiron.com/banded-pull-through-exercise-guide/ (blog)
16. yuhonas/free-exercise-db. https://github.com/yuhonas/free-exercise-db (štruktúrované polia, Unlicense; texty instructions sme neprekladali)
