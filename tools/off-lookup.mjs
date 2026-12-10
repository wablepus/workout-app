// Polite Open Food Facts lookup helper (ODbL data). Caches product JSON in sources/off-cache/.
// Usage:
//   node tools/off-lookup.mjs search <terms...> [--cc sk|cz|world]   (rate limited: sleeps 13 s before each search)
//   node tools/off-lookup.mjs product <barcode> [<barcode> ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const cache = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sources', 'off-cache');
const UA = 'fitness-pwa-research/0.1 (personal offline food list builder)';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const FIELDS = 'code,product_name,product_name_sk,product_name_cs,generic_name_sk,brands,countries_tags,quantity,serving_size,serving_quantity,nutriments,nutrition_data_per,completeness,states_tags';
const n = (p, k) => p.nutriments?.[k + '_100g'];
function line(p) {
  return [p.code, (p.product_name_sk || p.product_name || p.product_name_cs || '').replace(/\s+/g, ' '), p.brands || '', (p.countries_tags || []).join(','), p.quantity || '', p.serving_size || '',
    `kcal=${n(p, 'energy-kcal') ?? ''}`, `P=${n(p, 'proteins') ?? ''}`, `C=${n(p, 'carbohydrates') ?? ''}`, `sug=${n(p, 'sugars') ?? ''}`, `F=${n(p, 'fat') ?? ''}`, `fib=${n(p, 'fiber') ?? ''}`, `per=${p.nutrition_data_per || ''}`].join(' | ');
}
const args = process.argv.slice(2); const mode = args.shift();
if (mode === 'search') {
  let cc = 'sk'; const i = args.indexOf('--cc'); if (i >= 0) { cc = args[i + 1]; args.splice(i, 2); }
  const country = { sk: 'en:slovakia', cz: 'en:czech-republic' }[cc];
  await sleep(7000);
  const q = args.join(' ') + (country ? ` countries:"${country}"` : '');
  const urls = [
    `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=15&fields=${FIELDS}`,
    `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(args.join(' '))}&search_simple=1&action=process&json=1&page_size=15&sort_by=unique_scans_n&fields=${FIELDS}`,
  ];
  let j = null;
  for (const url of urls) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } }).catch(() => null);
    if (res && res.ok) { j = await res.json(); if (j.hits || j.products) break; j = null; }
    await sleep(6000);
  }
  if (!j) { console.log('SEARCH UNAVAILABLE (HTTP error on both endpoints) - retry later or try other terms'); process.exit(2); }
  const list = (j.hits || j.products).map(p => ({ ...p, brands: Array.isArray(p.brands) ? p.brands.join(',') : p.brands }));
  console.log(`# ${j.count} product(s) for "${args.join(' ')}" (country filter: ${country || 'none'}; showing ${list.length})`);
  for (const p of list) console.log(line(p));
} else if (mode === 'product') {
  for (const code of args) {
    const f = path.join(cache, `${code}.json`); let j;
    if (fs.existsSync(f)) j = JSON.parse(fs.readFileSync(f, 'utf8'));
    else { await sleep(800); const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`, { headers: { 'User-Agent': UA } }); if (!res.ok) { console.log(code, 'HTTP', res.status); continue; } j = await res.json(); if (j.status === 1) fs.writeFileSync(f, JSON.stringify(j)); }
    if (j.status !== 1) { console.log(code, 'NOT FOUND'); continue; }
    console.log(line(j.product)); console.log(`  url: https://world.openfoodfacts.org/product/${code}`);
  }
} else { console.log('usage: search <terms...> [--cc sk|cz|world] | product <barcode...>'); process.exit(1); }
