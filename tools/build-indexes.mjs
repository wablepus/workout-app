// Builds compact searchable indexes of the raw source datasets.
// Usage: node tools/build-indexes.mjs <free-exercise-db dir> <usda sr legacy csv dir>
import fs from 'node:fs';
import path from 'node:path';
import { readCsv } from './csv.mjs';
const [exDir, usdaDir] = process.argv.slice(2);
// --- exercises
const ex = JSON.parse(fs.readFileSync(path.join(exDir, 'exercises.json'), 'utf8'));
const exLines = ['id\tname\tequipment\tcategory\tlevel\tforce\tmechanic\tprimaryMuscles\tsecondaryMuscles'];
for (const e of ex) exLines.push([e.id, e.name, e.equipment, e.category, e.level, e.force, e.mechanic, e.primaryMuscles.join(','), e.secondaryMuscles.join(',')].join('\t'));
fs.writeFileSync(path.join(exDir, 'index.tsv'), exLines.join('\n') + '\n');
console.log('exercise index rows', ex.length);
// --- usda
const food = readCsv(path.join(usdaDir, 'food.csv'));
const cats = Object.fromEntries(readCsv(path.join(usdaDir, 'food_category.csv')).map(c => [c.id, c.description]));
const want = { '1008': 'kcal', '1003': 'protein', '1005': 'carbs', '1004': 'fat', '1079': 'fiber', '2000': 'sugars' };
const nut = {};
const fnPath = path.join(usdaDir, 'food_nutrient.csv');
for (const r of readCsv(fnPath)) { if (want[r.nutrient_id]) { (nut[r.fdc_id] ||= {})[want[r.nutrient_id]] = r.amount; } }
const lines = ['fdc_id\tcategory\tdescription\tkcal\tprotein\tcarbs\tfat\tfiber\tsugars'];
for (const f of food) { const n = nut[f.fdc_id] || {}; lines.push([f.fdc_id, cats[f.food_category_id] || '', f.description, n.kcal ?? '', n.protein ?? '', n.carbs ?? '', n.fat ?? '', n.fiber ?? '', n.sugars ?? ''].join('\t')); }
fs.writeFileSync(path.join(usdaDir, '..', 'index.tsv'), lines.join('\n') + '\n');
console.log('usda index rows', food.length);
