// Builds the food database from the mapping files. Nutrient values are NEVER typed by hand:
//  - USDA entries: values are read from the local SR Legacy CSV by fdcId
//  - Open Food Facts entries: values are read from the cached product JSON by barcode (fetched if missing)
// Usage: node tools/build-foods.mjs            (run from the project root)
// Output: data/foods.usda.json (public domain data), data/foods.off.json (ODbL data), data/build/foods-report.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCsv } from './csv.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mapDir = path.join(root, 'data', 'build', 'food-map');
const usdaDir = path.join(root, 'sources', 'usda-sr-legacy', 'FoodData_Central_sr_legacy_food_csv_2018-04');
const offCache = path.join(root, 'sources', 'off-cache');
const UA = 'fitness-pwa-research/0.1 (personal offline food list builder)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (v, d = 2) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 10 ** d) / 10 ** d);

// ---------- load mappings
const files = fs.readdirSync(mapDir).filter((f) => f.endsWith('.json')).sort();
const groupFiles = files.filter((f) => !f.startsWith('off-'));
const offFiles = files.filter((f) => f.startsWith('off-'));
const problems = [];
const load = (f) => { try { return JSON.parse(fs.readFileSync(path.join(mapDir, f), 'utf8')); } catch (e) { problems.push({ file: f, problem: 'JSON parse error: ' + e.message }); return []; } };
const entries = new Map(); // id -> entry
const order = [];
for (const f of groupFiles) for (const e of load(f)) {
  if (!e.id) { problems.push({ file: f, problem: 'entry without id', nameSk: e.nameSk }); continue; }
  if (entries.has(e.id)) { problems.push({ id: e.id, problem: `duplicate id (also in ${entries.get(e.id)._file})`, file: f }); continue; }
  entries.set(e.id, { ...e, _file: f }); order.push(e.id);
}
for (const f of offFiles) for (const e of load(f)) {
  if (!e.id) continue;
  const prev = entries.get(e.id);
  if (!prev) { problems.push({ id: e.id, problem: 'OFF entry has no matching group entry (kept)', file: f }); order.push(e.id); }
  entries.set(e.id, { ...(prev || {}), ...e, _file: f });
}

// ---------- USDA values
const usdaIds = new Set([...entries.values()].filter((e) => e.source === 'usda_sr_legacy' && e.fdcId).map((e) => String(e.fdcId)));
const want = { 1008: 'kcal', 1003: 'protein', 1005: 'carbs', 1004: 'fat', 1079: 'fiber', 2000: 'sugars' };
const usdaFood = {}; const usdaNut = {}; const usdaPortions = {};
if (usdaIds.size) {
  for (const f of readCsv(path.join(usdaDir, 'food.csv'))) if (usdaIds.has(f.fdc_id)) usdaFood[f.fdc_id] = f.description;
  for (const r of readCsv(path.join(usdaDir, 'food_nutrient.csv'))) if (usdaIds.has(r.fdc_id) && want[r.nutrient_id]) (usdaNut[r.fdc_id] ||= {})[want[r.nutrient_id]] = r.amount;
  for (const p of readCsv(path.join(usdaDir, 'food_portion.csv'))) if (usdaIds.has(p.fdc_id)) (usdaPortions[p.fdc_id] ||= []).push(Number(p.gram_weight));
}

// ---------- OFF values
async function offProduct(code) {
  const f = path.join(offCache, `${code}.json`);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  await sleep(800);
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=code,product_name,product_name_sk,product_name_cs,brands,countries_tags,quantity,serving_size,serving_quantity,nutriments,nutrition_data_per`, { headers: { 'User-Agent': UA } }).catch(() => null);
  if (!res || !res.ok) return null;
  const j = await res.json();
  if (j.status === 1) fs.writeFileSync(f, JSON.stringify(j));
  return j;
}

// ---------- build
const usdaOut = []; const offOut = []; const notFound = []; const stillNeedsOff = []; const flags = [];
const atwater = (n) => 4 * (n.protein || 0) + 4 * (n.carbs || 0) + 9 * (n.fat || 0);
function checkValues(e, n) {
  for (const k of ['kcal', 'protein', 'carbs', 'fat']) if (n[k] === null) flags.push({ id: e.id, flag: `missing ${k}` });
  if (n.kcal !== null && n.kcal > 20) {
    const est = atwater(n); const dev = (est - n.kcal) / n.kcal;
    if (Math.abs(dev) > 0.2) flags.push({ id: e.id, flag: `energy check: listed ${n.kcal} kcal vs ${Math.round(est)} from macros (${Math.round(dev * 100)} %) - alcohol, fibre or polyols may explain it, otherwise review` });
  }
  if (n.kcal !== null && (n.kcal < 0 || n.kcal > 905)) flags.push({ id: e.id, flag: `kcal out of range: ${n.kcal}` });
  for (const k of ['protein', 'carbs', 'fat']) if (n[k] !== null && (n[k] < 0 || n[k] > 100.5)) flags.push({ id: e.id, flag: `${k} out of range: ${n[k]}` });
  if (n.sugars !== null && n.carbs !== null && n.sugars > n.carbs + 0.6) flags.push({ id: e.id, flag: `sugars ${n.sugars} > carbs ${n.carbs}` });
}
const base = (e) => ({ id: e.id, nameSk: e.nameSk, nameEn: e.nameEn || null, category: e.group, subcategory: e.subcategory || null, state: e.state || null, aliasesSk: e.aliasesSk || [] });

for (const id of order) {
  const e = entries.get(id);
  if (e.source === 'usda_sr_legacy') {
    const key = String(e.fdcId);
    if (!usdaFood[key]) { problems.push({ id, problem: `fdcId ${e.fdcId} not in SR Legacy` }); continue; }
    if (e.usdaDescription && e.usdaDescription.trim() !== usdaFood[key].trim()) flags.push({ id, flag: `usdaDescription differs from dataset: "${e.usdaDescription}" vs "${usdaFood[key]}"` });
    const u = usdaNut[key] || {};
    const n = { kcal: round(u.kcal, 0), protein: round(u.protein), carbs: round(u.carbs), sugars: round(u.sugars), fat: round(u.fat), fiber: round(u.fiber) };
    checkValues(e, n);
    const portions = [];
    for (const p of e.portions || []) {
      if (!(usdaPortions[key] || []).some((g) => Math.abs(g - Number(p.grams)) < 0.051)) { flags.push({ id, flag: `portion "${p.labelSk}" ${p.grams} g is not a USDA portion of this record - dropped` }); continue; }
      portions.push({ labelSk: p.labelSk, grams: Number(p.grams), source: `USDA: ${p.usdaPortion || ''}`.trim() });
    }
    usdaOut.push({ ...base(e), per100: 'g', per100g: n, portions, matchQuality: e.matchQuality || null, matchNote: e.matchNote || '',
      source: { type: 'usda_sr_legacy', fdcId: Number(e.fdcId), description: usdaFood[key], url: `https://fdc.nal.usda.gov/food-details/${e.fdcId}/nutrients` } });
  } else if (e.source === 'open_food_facts') {
    if (!e.barcode) { problems.push({ id, problem: 'open_food_facts entry without barcode' }); continue; }
    const j = await offProduct(e.barcode);
    if (!j || j.status !== 1) { problems.push({ id, problem: `barcode ${e.barcode} not retrievable from Open Food Facts` }); continue; }
    const nm = j.product.nutriments || {};
    const n = { kcal: round(nm['energy-kcal_100g'], 0), protein: round(nm.proteins_100g), carbs: round(nm.carbohydrates_100g), sugars: round(nm.sugars_100g), fat: round(nm.fat_100g), fiber: round(nm.fiber_100g) };
    if (n.kcal === null && nm['energy-kj_100g'] != null) { flags.push({ id, flag: 'kcal missing in OFF, converted from kJ (1 kcal = 4.184 kJ)' }); n.kcal = round(Number(nm['energy-kj_100g']) / 4.184, 0); }
    checkValues(e, n);
    const portions = (e.portions || []).filter((p) => Number(p.grams) > 0).map((p) => ({ labelSk: p.labelSk, grams: Number(p.grams), source: `Open Food Facts: ${p.offField || 'product data'}` }));
    const brand = Array.isArray(j.product.brands) ? j.product.brands.join(', ') : (j.product.brands || e.offBrand || null);
    const per100 = /\d\s*(ml|l)\b/i.test(String(j.product.quantity || '')) || j.product.nutrition_data_per === '100ml' ? 'ml' : 'g'
    if (per100 === 'ml') flags.push({ id, flag: 'values per 100 ml (drink)' })
    offOut.push({ ...base(e), per100, per100g: n, portions, matchQuality: 'product', matchNote: e.matchNote || '',
      source: { type: 'open_food_facts', barcode: String(e.barcode), productName: j.product.product_name_sk || j.product.product_name || e.offProductName || null, brand, countries: j.product.countries_tags || [], alternates: e.alternates || [], url: `https://world.openfoodfacts.org/product/${e.barcode}` } });
  } else if (e.source === 'not_found') notFound.push({ id, nameSk: e.nameSk, group: e.group, note: e.note || e.matchNote || '' });
  else if (e.source === 'needs_off') stillNeedsOff.push({ id, nameSk: e.nameSk, group: e.group, offSearch: e.offSearch || null });
  else problems.push({ id, problem: `unknown source "${e.source}"` });
}

// duplicates of the same underlying record
const byRec = {};
for (const f of usdaOut) (byRec['fdc:' + f.source.fdcId] ||= []).push(f.id);
for (const f of offOut) (byRec['ean:' + f.source.barcode] ||= []).push(f.id);
for (const [k, ids] of Object.entries(byRec)) if (ids.length > 1) flags.push({ id: ids.join(', '), flag: `several entries use the same record ${k}` });

const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(root, 'data', 'foods.usda.json'), JSON.stringify({
  meta: { generated: today, unit: 'values per 100 g of edible portion', carbsDefinition: 'carbohydrate by difference (USDA nutrient 1005), INCLUDES dietary fibre; available carbs = carbs - fiber', source: 'U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, SR Legacy (April 2018 release). fdc.nal.usda.gov', licence: 'Public domain (CC0 1.0); citation requested by USDA', note: 'Slovak names and the mapping of Slovak foods to USDA records are our own work. Values copied from the dataset by fdcId, not edited.' },
  foods: usdaOut }, null, 1));
fs.writeFileSync(path.join(root, 'data', 'foods.off.json'), JSON.stringify({
  meta: { generated: today, unit: 'values per 100 g or 100 ml as declared for the product (see per100 field)', carbsDefinition: 'EU label carbohydrate, EXCLUDES dietary fibre', source: 'Open Food Facts, openfoodfacts.org', licence: 'Open Database License (ODbL) 1.0 for the database, Database Contents License (DbCL) 1.0 for contents', note: 'Each entry is one real product chosen as a representative of the food. Values copied from the product record by barcode, not edited. Crowd-sourced data: may contain errors.' },
  foods: offOut }, null, 1));
const groups = {};
for (const f of [...usdaOut, ...offOut]) groups[f.category] = (groups[f.category] || 0) + 1;
const report = { generated: today, counts: { usda: usdaOut.length, openFoodFacts: offOut.length, total: usdaOut.length + offOut.length, notFound: notFound.length, stillNeedsOff: stillNeedsOff.length, byCategory: groups }, problems, flags, notFound, stillNeedsOff };
fs.writeFileSync(path.join(root, 'data', 'build', 'foods-report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.counts, null, 1));
console.log(`problems: ${problems.length}, flags: ${flags.length}`);
