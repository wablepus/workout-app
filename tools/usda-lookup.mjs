// Lookup helper over the local USDA SR Legacy copy (public domain data).
// Usage:
//   node tools/usda-lookup.mjs search <term> [<term> ...]     -> rows whose description contains ALL terms (case-insensitive)
//   node tools/usda-lookup.mjs id <fdcId> [<fdcId> ...]       -> per-100 g values + household portions with gram weights
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCsv } from './csv.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sources', 'usda-sr-legacy');
const csvDir = path.join(root, 'FoodData_Central_sr_legacy_food_csv_2018-04');
const [mode, ...args] = process.argv.slice(2);
const rows = fs.readFileSync(path.join(root, 'index.tsv'), 'utf8').trim().split('\n').slice(1).map(l => l.split('\t'));
if (mode === 'search') {
  const terms = args.map(a => a.toLowerCase());
  const hits = rows.filter(r => terms.every(t => r[2].toLowerCase().includes(t)));
  console.log('fdc_id\tcategory\tdescription\tkcal\tprotein\tcarbs\tfat\tfiber\tsugars');
  for (const r of hits.slice(0, 80)) console.log(r.join('\t'));
  console.log(`# ${hits.length} hit(s)` + (hits.length > 80 ? ' (showing first 80, add more terms)' : ''));
} else if (mode === 'id') {
  const units = Object.fromEntries(readCsv(path.join(csvDir, 'measure_unit.csv')).map(u => [u.id, u.name]));
  const portions = readCsv(path.join(csvDir, 'food_portion.csv'));
  for (const id of args) {
    const r = rows.find(x => x[0] === id);
    if (!r) { console.log(`${id}: NOT FOUND`); continue; }
    console.log(`fdc_id=${r[0]} | ${r[2]} | category=${r[1]}`);
    console.log(`  per 100 g: kcal=${r[3]} protein=${r[4]} carbs=${r[5]} fat=${r[6]} fiber=${r[7] || 'n/a'} sugars=${r[8] || 'n/a'}`);
    const ps = portions.filter(p => p.fdc_id === id);
    for (const p of ps) console.log(`  portion: ${p.amount} ${units[p.measure_unit_id] && units[p.measure_unit_id] !== 'undetermined' ? units[p.measure_unit_id] + ' ' : ''}${p.modifier} = ${p.gram_weight} g`);
    if (!ps.length) console.log('  portion: (none in USDA)');
    console.log(`  url: https://fdc.nal.usda.gov/food-details/${r[0]}/nutrients`);
  }
} else { console.log('usage: search <terms...> | id <fdcId...>'); process.exit(1); }
