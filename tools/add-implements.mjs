// Adds "implements" (how many dumbbells/kettlebells the exercise uses: 1 or 2; null = none) to part files.
// Rule: no dumbbell/kettlebell token -> null; unilateral or one-implement wording -> 1; otherwise 2.
// Overrides (checked by hand) win. Also fixes tier of exercises doable with home equipment.
import fs from 'node:fs';
const dir = 'data/build/exercises/';
const ONE = /goblet|one[- ]arm|single[- ]arm|one[- ]leg|single[- ]leg|one[- ]legged|suitcase|halo|pullover|jednou ruk|jednoruč\w* (veslovanie|tlak|upaž)|s jednoručkou|jednou jednoručkou|pred hrudníkom|koncentrovan|kettlebell/i;
const OVERRIDE = JSON.parse(fs.existsSync(dir + 'implements-overrides.json') ? fs.readFileSync(dir + 'implements-overrides.json', 'utf8') : '{}');
const TIER_FIX = { 'kettlebell-halo': 'home', 'mrtvy-tah-s-kettlebellom': 'home' };
const out = [];
for (const f of fs.readdirSync(dir).filter((x) => /^part-.*\.json$/.test(x))) {
  const a = JSON.parse(fs.readFileSync(dir + f, 'utf8'));
  for (const e of a) {
    const sets = [e.equipment?.required || [], ...(e.equipment?.alternatives || [])];
    const uses = sets.some((s) => s.includes('dumbbells') || s.includes('kettlebell'));
    let v = null;
    if (uses) v = e.unilateral || ONE.test(`${e.nameEn} ${e.nameSk} ${e.id}`) ? 1 : 2;
    if (e.id in OVERRIDE) v = OVERRIDE[e.id];
    e.implements = v;
    if (TIER_FIX[e.id]) e.tier = TIER_FIX[e.id];
    if (uses) out.push(`${v} | ${e.id} | ${e.nameSk}`);
  }
  fs.writeFileSync(dir + f, JSON.stringify(a, null, 1));
}
console.log(out.sort().join('\n'));
