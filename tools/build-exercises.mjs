// Assembles data/exercises.json from data/build/exercises/part-*.json and validates it.
// Usage: node tools/build-exercises.mjs      (from the project root)
// Exit code 1 when blocking errors are found; warnings are printed but do not block.
import fs from 'node:fs';
import path from 'node:path';

const dir = 'data/build/exercises';
const MUSCLES = new Set(['abdominals', 'abductors', 'adductors', 'biceps', 'calves', 'chest', 'forearms', 'glutes', 'hamstrings', 'lats', 'lower back', 'middle back', 'neck', 'quadriceps', 'shoulders', 'traps', 'triceps']);
const TOKENS = new Set('bodyweight mat dumbbells pushup_handles elevated_surface wall backpack towel barbell ez_bar trap_bar rack bench_flat bench_adjustable preacher_bench pullup_bar dip_bars kettlebell bands suspension cable lat_pulldown leg_press leg_extension leg_curl_machine hack_squat smith_machine chest_press_machine pec_deck shoulder_press_machine row_machine calf_machine hip_abduction_machine hip_adduction_machine back_extension_bench assisted_pullup_machine ab_wheel exercise_ball medicine_ball foam_roller jump_rope'.split(' '));
const PATTERNS = new Set('squat lunge hinge hip_thrust knee_flexion knee_extension calf_raise hip_abduction hip_adduction horizontal_push vertical_push dip chest_fly horizontal_pull vertical_pull pullover rear_delt_fly lateral_raise front_raise shrug upright_row elbow_flexion elbow_extension wrist_forearm carry core_flexion core_anti_extension core_rotation core_lateral back_extension neck stretch_mobility other'.split(' '));
const REP_PROFILES = new Set(['compound_main', 'compound_accessory', 'isolation', 'bodyweight_reps', 'isometric_hold', 'mobility', 'motor_control']);
const LIMITS = new Set(['wrist_extension_load', 'pelvic_tilt_anterior', 'pelvic_tilt_posterior']);
const DASH = /[\u2013\u2014]/;

const errors = []; const warnings = [];
const all = [];
for (const f of fs.readdirSync(dir).filter((x) => /^part-.*\.json$/.test(x)).sort()) {
  let arr;
  try { arr = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { errors.push(`${f}: JSON parse error ${e.message}`); continue; }
  for (const e of arr) all.push({ ...e, _part: f });
}
const ids = new Map();
for (const e of all) { if (ids.has(e.id)) errors.push(`duplicate id ${e.id} (${ids.get(e.id)._part} and ${e._part})`); else ids.set(e.id, e); }
const sourceIds = new Map();
for (const e of all) if (e.sourceId) { if (sourceIds.has(e.sourceId)) warnings.push(`sourceId ${e.sourceId} used by ${sourceIds.get(e.sourceId)} and ${e.id}`); else sourceIds.set(e.sourceId, e.id); }

for (const e of all) {
  const at = `${e.id}:`;
  for (const k of ['id', 'nameSk', 'nameEn', 'pattern', 'tier', 'mechanic', 'force', 'repProfile']) if (!e[k]) errors.push(`${at} missing ${k}`);
  if (e.pattern && !PATTERNS.has(e.pattern)) errors.push(`${at} unknown pattern ${e.pattern}`);
  if (e.repProfile && !REP_PROFILES.has(e.repProfile)) errors.push(`${at} unknown repProfile ${e.repProfile}`);
  for (const m of [...(e.primaryMuscles || []), ...(e.secondaryMuscles || [])]) if (!MUSCLES.has(m)) errors.push(`${at} unknown muscle ${m}`);
  if (!(e.primaryMuscles || []).length && e.pattern !== 'stretch_mobility') warnings.push(`${at} no primary muscle`);
  const tokSets = [e.equipment?.required || [], ...((e.equipment?.alternatives) || [])];
  for (const set of tokSets) for (const t of set) if (!TOKENS.has(t)) errors.push(`${at} unknown equipment token ${t}`);
  for (const k of ['easier', 'harder']) { const r = e.progression?.[k]; if (r && !ids.has(r)) warnings.push(`${at} progression.${k} -> unknown id ${r} (set to null)`); }
  for (const r of e.restrictions || []) {
    if (!LIMITS.has(r.limitation)) errors.push(`${at} unknown limitation ${r.limitation}`);
    if (r.substituteId && !ids.has(r.substituteId)) warnings.push(`${at} substituteId -> unknown id ${r.substituteId} (set to null)`);
  }
  if (e.wrist?.palmsOnFloor && !(e.restrictions || []).some((r) => r.limitation === 'wrist_extension_load')) errors.push(`${at} palmsOnFloor without wrist_extension_load restriction`);
  if (e.wrist?.palmsOnFloor && (e.restrictions || []).some((r) => r.limitation === 'wrist_extension_load' && r.effect === 'modify') && !(e.wrist.handlesOk || e.wrist.forearmsOk || e.wrist.fistsOk)) errors.push(`${at} wrist restriction "modify" but no handles/forearms/fists variant`);
  if (![null, 1, 2].includes(e.implements ?? null)) errors.push(`${at} implements must be 1, 2 or null`);
  if ((e.restrictions || []).some((r) => r.limitation === 'wrist_extension_load' && r.effect === 'modify') && !e.wrist?.palmsOnFloor && !(e.wrist?.handlesOk || e.wrist?.forearmsOk) && !(e.wrist?.note || '').trim()) errors.push(`${at} wrist modify (technique change) without a note`);
  if (!(e.technique || []).length) errors.push(`${at} no technique steps`);
  if (!(e.sources || []).length) errors.push(`${at} no sources`);
  if (!e.sourceId && !(e.sources || []).some((s) => /^https?:/.test(s.url || '') && !/free-exercise-db/.test(s.url))) errors.push(`${at} authored exercise without an external cited source`);
  if ((e.commonMistakes || []).length && !(e.sources || []).some((s) => s.what === 'mistakes' || s.what === 'exercise')) warnings.push(`${at} commonMistakes without a mistakes source`);
  if (DASH.test(JSON.stringify(e))) warnings.push(`${at} contains en/em dash (auto-replaced)`);
}

// cleanup + derived fields
const out = all.map(({ _part, ...e }) => {
  const c = JSON.parse(JSON.stringify(e).replace(/[\u2013\u2014]/g, '-'));
  for (const k of ['easier', 'harder']) if (c.progression && c.progression[k] && !ids.has(c.progression[k])) c.progression[k] = null;
  for (const r of c.restrictions || []) if (r.substituteId && !ids.has(r.substituteId)) r.substituteId = null;
  return c;
});
// substitutes: same pattern and overlapping primary muscle (computed, not hand written)
for (const e of out) e.substitutes = out.filter((o) => o.id !== e.id && o.pattern === e.pattern && (o.primaryMuscles || []).some((m) => (e.primaryMuscles || []).includes(m))).map((o) => o.id);

const stats = { total: out.length, byTier: {}, byPattern: {}, authored: out.filter((e) => !e.sourceId).length, withMistakes: out.filter((e) => (e.commonMistakes || []).length).length, wristRestricted: out.filter((e) => (e.restrictions || []).some((r) => r.limitation === 'wrist_extension_load')).length, corrective: out.filter((e) => (e.corrective || []).length).length };
for (const e of out) { stats.byTier[e.tier] = (stats.byTier[e.tier] || 0) + 1; stats.byPattern[e.pattern] = (stats.byPattern[e.pattern] || 0) + 1; }

fs.writeFileSync('data/exercises.json', JSON.stringify({
  meta: { generated: new Date().toISOString().slice(0, 10), count: out.length,
    sources: 'Base records: free-exercise-db (github.com/yuhonas/free-exercise-db), Unlicense / public domain dedication. Slovak translations, classification (patterns, wrist, restrictions, progressions) and authored exercises: own work with cited references per record.',
    images: 'Image URLs point to raw.githubusercontent.com/yuhonas/free-exercise-db (not bundled).', note: 'Draft for human review. General information, not medical advice.' },
  exercises: out }, null, 1));
fs.writeFileSync('data/build/exercises-report.json', JSON.stringify({ stats, errors, warnings }, null, 1));
console.log(JSON.stringify(stats, null, 1));
console.log(`errors: ${errors.length}, warnings: ${warnings.length}`);
errors.slice(0, 40).forEach((x) => console.log('E ' + x));
warnings.slice(0, 40).forEach((x) => console.log('W ' + x));
process.exitCode = errors.length ? 1 : 0;
