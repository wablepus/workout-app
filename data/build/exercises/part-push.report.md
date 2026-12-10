# Report: part-push (horizontal_push, vertical_push, dip, chest_fly, lateral_raise, front_raise, elbow_extension)

Stav: 2026-12-10. Výstup: data/build/exercises/part-push.json (68 záznamov: 58 z free-exercise-db, 10 toAuthor).
Firemná poznámka: výstup je návrh, ktorý musí overiť človek.

## Súhrn
- Tier: home 27, future 18, gym 23.
- palmsOnFloor = true: 9 záznamov, všetky majú restrictions wrist_extension_load (effect modify, rob na podperách s rovným zápästím).
- Kľuky navrhnuté priamo na podperách (toAuthor) majú palmsOnFloor = false, ale tiež restriction modify, aby aplikácia nikdy neponúkla verziu s dlaňami na zemi.
- Dipy na bradlách: palmsOnFloor = false (uchopené bradlá, neutrálne zápästie), ale restriction modify so substituteId band-assisted-dip (celá váha tela ide cez zápästia, toleranciu treba overiť postupne; poznámka kurátora z výberu).
- commonMistakes so zdrojom: 48 záznamov. pelvisNote: 17 záznamov (všetky tlaky nad hlavu, pike/stojka, bench press).
- Kontroly z briefu prešli: JSON sa parsuje, id unikátne, všetky odkazy progression a substituteId existujú v tejto časti, svaly a tokeny zo zoznamov, technika 3 až 6 krokov, žiadne en/em pomlčky.

## Licenčný dodatok (DODATOK 2026-12-10)
- Technika všetkých záznamov je vlastný krátky slovenský popis (3 až 6 krokov), nie preklad viet z free-exercise-db. Dataset slúžil len ako faktický podklad; kde technika vychádza z iného zdroja (ACE, NASM, StrongFirst, Physitrack, PureGym, Fitness Volt, Marcolin 2015, Fang 2023), je zdroj uvedený v sources s "what": "technique".
- Pri záznamoch z datasetu je v sources {"what":"exercise","title":"free-exercise-db (štruktúrované polia, Unlicense)",...}.
- media.imagesProvenance = "uncertain" pri všetkých 58 záznamoch z datasetu; pri 10 toAuthor (images = []) je hodnota "none". Obrázky sa nesťahovali.

## Reťaze progresie (na podperách)
- Hlavná: incline-push-up -> pushups -> push-ups-with-feet-elevated -> push-up-on-handles-neutral-grip-deficit -> pseudo-planche-push-up-on-handles -> isometric-wipers (archer/side-to-side) -> single-arm-push-up. Poradie incline < štandard < nohy vyššie potvrdzuje Ebben 2011 (sily reakcie podložky); deficit a pseudo planche sú zaradené podľa poradia v briefe.
- Široký: push-up-wide (easier incline-push-up, harder isometric-wipers).
- Úzky: incline-push-up-close-grip -> push-ups-close-triceps-position.
- So záťažou: pushups -> backpack-loaded-push-up-on-handles -> band-resisted-push-up-on-handles.
- Pike: pike-push-up-on-handles -> feet-elevated-pike-push-up-on-handles -> handstand-push-ups (na podperách pri stene).
- Dipy: band-assisted-dip alebo machine-assisted-dip -> dips-triceps-version; dips-chest-version easier band-assisted-dip.
- Ďalšie: dumbbell-floor-press -> dumbbell-bench-press; dumbbell-floor-fly -> dumbbell-flyes; machine-bench-press -> barbell-bench-press-medium-grip; standing-military-press -> push-press; one-arm-kettlebell-military-press-to-the-side -> one-arm-kettlebell-push-press.
- Archer push-up: samostatný zdroj (NASM Archer Push-Up) existuje, v databáze ho zastupuje záznam Isometric_Wipers (kľuk do strán) s aliasom "Archer Push-Up (približne)"; samostatný toAuthor záznam sa nevytváral.

## Zmeny vo výbere
| Zmena | Cvik | Dôvod |
|---|---|---|
| vyradený | Body-Up | Štandard je opora o dlane pri prechode z predlaktí; verzia na podperách sa s predlaktiami na zemi nedá rozumne urobiť a verzia na päste nemá v relácii overený zdroj. Rovnaké zameranie (triceps vlastnou váhou) pokrýva push-ups-close-triceps-position na podperách. |
| vyradený | Front_Dumbbell_Raise | Takmer duplikát Front_Two-Dumbbell_Raise (líši sa len striedaním rúk); doplnený alias "Front Dumbbell Raise (striedavo)" a technika uvádza "spolu alebo striedavo". |
| doplnený | Incline_Push-Up_Close-Grip | Ľahší stupeň úzkeho kľuku (brief žiada úzku reťaz na podperách); úchop tyče Smithovho stroja je neutrálny, doma podpery tesne pri sebe na schode. Marcolin 2015: úzke postavenie viac aktivuje triceps a prsný sval. |
| doplnený | Handstand_Push-Ups | Vrchol reťaze pike kľukov (StrongFirst: pike -> nohy vyššie -> stojka pri stene); na podperách s rovným zápästím, substitút feet-elevated-pike-push-up-on-handles. |

## Opravy datasetu
- Push-Up_Wide: force null -> push.
- Butterfly: force pull -> push (rozpažovanie, ostatné fly záznamy v datasete sú push).
- Incline_Dumbbell_Flyes a Cross_Over_-_With_Bands: mechanic compound -> isolation (izolovaný pohyb v ramene).
- Single-Arm_Push-Up: level intermediate -> expert (NASM uvádza archer kľuk ako pokročilý variant, ktorý vedie ku kľuku na jednej ruke).
- Isometric_Wipers: level beginner -> intermediate (NASM: archer kľuk až po zvládnutí bežných kľukov).
- Dips_-_Triceps_Version: level beginner -> intermediate (zladené s chest verziou; ISSA: väčšina začína s dopomocou).
- Push_Press: pole instructions je prázdne; technika podľa ACE Push Press.
- Dataset Side_Lateral_Raise opisuje naklonenie rúk "ako pri nalievaní vody" (vnútorná rotácia), ACE odporúča nad 60 až 70 stupňami mierne vytočiť ruky nahor kvôli riziku impingementu. Technika ponechaná neutrálne, safety cituje ACE.
- Zdrojové chyby NASM (nepoužité): stránka Close Grip Bench Press má v Common Mistakes texty o mŕtvom ťahu, stránka Bench Dips má svaly mŕtveho ťahu, stránka Inverted Push-Up opisuje veslovanie. Z close-grip stránky je použitá len časť FAQ o šírke úchopu.

## Zdroje (všetky otvorené v tejto relácii)
ACE Exercise Library (stránky push-up, bent-knee push-up, chest press, lying chest fly, push press, incline chest press, lateral raise, lying barbell triceps extensions, seated overhead press, front raise, triceps kickback, triceps extension, standing chest fly, standing incline cable flyes, triceps pushdowns, triceps pressdown, seated shoulder press stroj, seated chest press stroj, close-grip bench press, single-arm lateral raise, single arm overhead press); ACE Verstegen: Train This, Not That (rok neuvedený); NASM Exercise Library 2026 (push-up, incline, decline, archer, pike, barbell bench, bench with bands, incline barbell, incline DB, close grip FAQ, chest press machine, cable crossover); NSCA 2013 TSAC Module 3.2; ISSA (overhead press, shoulder exercises 2026, chest dips, triceps); Boyle 2016 (Human Kinetics úryvok); Polovinets 2018 (PMID 28684196); Ebben 2011 (PMID 21873902); Calatayud 2014 (PMID 25419894) a 2015 (PMID 24983847); Kikuchi & Nakazato 2017 (PMC5812864); Marcolin 2015 (PMID 26488636); Fang 2023 (PMC9975595); StrongFirst (Smith K.); Physitrack; PureGym; Fitness Volt (Dale 2021).
Blogy a trénerské stránky (označené v title): Fitness Volt (deficit), PureGym (floor fly), StrongFirst (pike/stojka), Physitrack (band-assisted dip). Lepší otvorený zdroj pre tieto cviky sa nenašiel.

## Neoverené alebo len čiastočne overené
- pseudo-planche-push-up-on-handles: chýba autoritatívny popis techniky. Záznam je zložený z definície "backward" postavenia rúk (ruky 20 cm za ramenami) v Marcolin 2015 a z cue "planche lean" v ISSA (lopatky od seba, lakte vystreté). commonMistakes prázdne.
- band-resisted-push-up-on-handles: umiestnenie gumy cez lopatky je z Fang 2023 (opis v kontexte plyometrie); účinnosť z Calatayud 2015. Chýba popis techniky od odbornej organizácie.
- backpack-loaded-push-up-on-handles: zaťaženie na chrbte podporuje len zmienka Kikuchi 2017 ("weight plate on the back"); technika je technika bežného kľuku (ACE). Upevnenie batohu nemá zdroj.
- Poznámky k zápästiu pri kettlebelli, push presse a dipoch (front rack, rukoväť šikmo cez dlaň, test vzporom) pochádzajú z poznámok kurátora vo výbere, nie z externého zdroja; v texte sú označené "(poznámka kurátora)".
- fistsOk je všade false: verzia kľukov na päste nemá v tejto relácii otvorený zdroj (len zmienky v blogoch z výsledkov hľadania). Neznamená to zákaz, len neoverené.
- pelvic_tilt_* restrictions som nepridal: zdroje (ISSA, Boyle, NSCA, ACE, StrongFirst) hovoria o prehýbaní driekovej chrbtice pri tlakoch nad hlavu, nie o type náklonu panvy. Súvis je preto len v pelvisNote.
- Roky niektorých webových zdrojov (ISSA overhead press, ISSA dips, ISSA triceps, ACE Verstegen, StrongFirst) nie sú na stránkach uvedené.

## Cviky bez commonMistakes (zdroj sa nenašiel)
pseudo-planche-push-up-on-handles, single-arm-push-up, suspended-push-up, dumbbell-floor-press, close-grip-barbell-bench-press, leverage-incline-chest-press, smith-machine-bench-press, standing-cable-chest-press, push-press, one-arm-kettlebell-military-press-to-the-side, one-arm-kettlebell-push-press, cross-over-with-bands, butterfly, dumbbell-scaption, one-arm-incline-lateral-raise, standing-low-pulley-deltoid-raise, standing-front-barbell-raise-over-head, tate-press, speed-band-overhead-triceps, cable-rope-overhead-triceps-extension.
Hlavné cviky vzorov (kľuky, bench press, tlaky s jednoručkami, tlaky nad hlavu, dipy) commonMistakes majú. Výnimka je dumbbell-floor-press (hlavný domáci tlak s jednoručkami), pre ktorý sa otvorený zdroj s chybami nenašiel.

## Medzery (čo sa s domácim vybavením nedá trénovať)
- Ťažký horizontálny tlak: jednoručky do ~10 až 11 kg sú na tlak na zemi ľahké; hlavnou záťažou ostávajú kľuky na podperách a ich progresie (nohy vyššie, deficit, pseudo planche, archer, jedna ruka). Vonkajšia záťaž (batoh, guma) je až v tieri future.
- Tlak nad hlavu: jednoručky sa rýchlo prerastú; doma ostáva reťaz pike kľukov až po stojku pri stene, čo pri 198 cm a 95 kg vyžaduje dlhú progresiu.
- Dipy: doma nie sú bradlá ani bezpečná náhrada (dipy na lavičke či stoličke zaťažujú zápästie v zaklonení a vo výbere nie sú). Triceps a spodný hrudník doma pokrývajú úzke kľuky na podperách a tricepsové cviky s jednoručkami.
- Rozpažovanie: doma len floor fly so skráteným rozsahom; plný rozsah vyžaduje lavičku, kladky alebo stroj.
