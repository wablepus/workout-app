// Embeds prototype output into docs/04 (examples) and writes docs/05 (sample weeks).
import fs from 'node:fs';
const ex = fs.readFileSync('data/build/prototype-examples.md', 'utf8').trim();
const wk = fs.readFileSync('data/build/prototype-weeks.md', 'utf8').trim();
const p4 = 'docs/04-algoritmus-generatora-a-progresie.md';
let d4 = fs.readFileSync(p4, 'utf8');
d4 = d4.replace(/<!-- PROTOTYPE-EXAMPLES -->[\s\S]*?<!-- \/PROTOTYPE-EXAMPLES -->|<!-- PROTOTYPE-EXAMPLES -->/, `<!-- PROTOTYPE-EXAMPLES -->\n${ex}\n<!-- /PROTOTYPE-EXAMPLES -->`);
fs.writeFileSync(p4, d4);
const head = `# Vzorové týždne pre východiskový profil

Stav: 2026-12-10. Vygeneroval ich prototyp [tools/generator-prototype.mjs](../tools/generator-prototype.mjs) nad databázou \`data/exercises.json\` podľa pravidiel v [04-algoritmus-generatora-a-progresie.md](04-algoritmus-generatora-a-progresie.md). Sú to návrhy, ktoré musí overiť človek.

Predpoklady:
- Profil: východiskový profil používateľa (pozri docs/06), aktívne obmedzenie zápästia, typ náklonu neznámy. Bez histórie, preto sa váhy nenavrhujú a cviky s vlastnou váhou začínajú na štandardnom stupni reťaze.
- Rotácia celé telo A/B (FB-A, FB-B) pre 2, 3 aj 4 tréningy (R04). Poradie sa posúva len odcvičeným tréningom, nie dňom v týždni.
- Každý tréning má 60 min. Doma: nakladacie jednoručky (pár do 10,5 kg, jedna do 18 kg), pevné podpery, karimatka. Posilňovňa: bežné vybavenie.
- Kombinácia doma a posilňovňa: vzory, ktoré sa doma nedajú (vertikálny ťah), sa prenesú do najbližšieho tréningu v posilňovni. Tabuľky ukazujú ustálený týždeň (s prenosom z predchádzajúceho týždňa).
- Korekčný blok a všeobecná rozcvička nie sú v čase započítané, ak nie sú uvedené.
- Objem je počítaný frakčne (hlavný sval 1,0, pomocný 0,5), izometrické cviky sa nezapočítavajú.

Zhrnutie zistení:
- Pri 2 tréningoch týždenne sa splní minimum 4 série na sval (R04) pri väčšine svalov, ale cieľ 10-20 nie. To zodpovedá minimálnej dávke; na cieľový objem treba 3 až 4 tréningy alebo dlhšie tréningy.
- Doma bez hrazdy zostáva latissimus pod cieľom (len pullover a príťahy). Kombinácia s posilňovňou alebo hrazda to rieši.
- Sedacie svaly vychádzajú vysoko, lebo sú pomocným svalom vo väčšine cvikov na nohy; počítanie 0,5 je model (R03), nie presné meranie. Hodnoty nad 20 sú označené "nad stropom 20": strop sa v MVP nevynucuje, týždenný plán ho bude kontrolovať v etape 2 (najprv ubrať série izolovaných cvikov na daný sval).
- Bird dog a mačka-krava sa doma neponúkajú, kým používateľ nepotvrdí kľak na štyroch v obmedzení zápästia. Pullover ostáva ako náhrada ťahu zhora (zmena úchopu).

`;
fs.writeFileSync('docs/05-vzorove-tyzdne.md', head + wk + '\n');
console.log('embedded');
