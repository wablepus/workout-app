// Reference prototype of the workout generator described in docs/04-algoritmus-generatora-a-progresie.md.
// Deterministic, no history (first use), wrist limitation active. Produces the examples and sample weeks as Markdown.
// Usage: node tools/generator-prototype.mjs > data/build/prototype-output.md
import fs from 'node:fs';

const DB = fs.existsSync('data/exercises.json')
  ? JSON.parse(fs.readFileSync('data/exercises.json', 'utf8')).exercises
  : fs.readdirSync('data/build/exercises').filter((f) => /^part-.*\.json$/.test(f)).flatMap((f) => JSON.parse(fs.readFileSync('data/build/exercises/' + f, 'utf8')));

// ---- rules (docs/04 section 1)
const PROFILES = {
  compound_main: { sets: 3, reps: [6, 12], rir: [1, 3], rest: 120 },
  compound_accessory: { sets: 3, reps: [8, 15], rir: [1, 2], rest: 90 },
  isolation: { sets: 3, reps: [10, 20], rir: [0, 2], rest: 90 },
  bodyweight_reps: { sets: 3, reps: [8, 30], rir: [0, 2], rest: 90 },
  isometric_hold: { sets: 3, hold: [20, 60], rest: 60 },
  mobility: { sets: 2, hold: [10, 30], rest: 15 },
  motor_control: { sets: 2, reps: [8, 15], rir: null, rest: 45 },
};
const T = { workSec: 40, transitionSec: 60, holdWorkSec: 40 };
const IMPLICIT = ['bodyweight', 'elevated_surface', 'wall', 'towel'];
const LOCATIONS = {
  home: { name: 'Doma', kind: 'home', tokens: ['dumbbells', 'pushup_handles', 'mat'], maxDumbbellKg: 11 },
  gym: { name: 'Posilňovňa', kind: 'gym', tokens: 'dumbbells barbell ez_bar rack bench_flat bench_adjustable preacher_bench pullup_bar dip_bars kettlebell cable lat_pulldown leg_press leg_extension leg_curl_machine hack_squat smith_machine chest_press_machine pec_deck shoulder_press_machine row_machine calf_machine hip_abduction_machine hip_adduction_machine back_extension_bench assisted_pullup_machine mat pushup_handles exercise_ball medicine_ball foam_roller ab_wheel trap_bar bands'.split(' ') },
};
const ANTAGONIST = [['horizontal_push', 'horizontal_pull'], ['vertical_push', 'vertical_pull'], ['elbow_flexion', 'elbow_extension'], ['knee_extension', 'knee_flexion'], ['chest_fly', 'rear_delt_fly'], ['vertical_push', 'horizontal_pull'], ['horizontal_push', 'vertical_pull']];
const LOWER = new Set(['squat', 'lunge', 'hinge', 'hip_thrust', 'knee_flexion', 'knee_extension', 'calf_raise', 'hip_abduction', 'hip_adduction']);
const CORE = new Set(['core_flexion', 'core_anti_extension', 'core_rotation', 'core_lateral', 'back_extension']);

// ---- templates (docs/04 section 3)
const S = (patterns, role, priority, extra = {}) => ({ patterns, role, priority, ...extra });
const TEMPLATES = {
  'FB-A': [S(['squat', 'lunge'], 'main', 1), S(['horizontal_push'], 'main', 1), S(['horizontal_pull'], 'main', 1), S(['hinge', 'hip_thrust'], 'accessory', 2), S(['lateral_raise', 'vertical_push'], 'accessory', 2), S(['elbow_flexion'], 'isolation', 3), S(['elbow_extension'], 'isolation', 3), S(['core_anti_extension', 'core_flexion'], 'core', 3)],
  'FB-B': [S(['hinge'], 'main', 1), S(['vertical_push'], 'main', 1), S(['vertical_pull'], 'main', 1, { fallback: ['pullover', 'horizontal_pull'] }), S(['lunge'], 'accessory', 2), S(['rear_delt_fly'], 'isolation', 2), S(['calf_raise'], 'isolation', 3), S(['knee_flexion'], 'isolation', 3), S(['core_lateral', 'core_rotation'], 'core', 3)],
  'UP-A': [S(['horizontal_push'], 'main', 1), S(['horizontal_pull'], 'main', 1), S(['vertical_push'], 'accessory', 1), S(['vertical_pull'], 'accessory', 2, { fallback: ['pullover', 'horizontal_pull'] }), S(['lateral_raise', 'rear_delt_fly'], 'isolation', 2), S(['elbow_flexion'], 'isolation', 3), S(['elbow_extension'], 'isolation', 3)],
  'LO-A': [S(['squat'], 'main', 1), S(['hinge'], 'main', 1), S(['lunge'], 'accessory', 2), S(['hip_thrust'], 'accessory', 2), S(['knee_flexion'], 'isolation', 2), S(['knee_extension'], 'isolation', 3), S(['calf_raise'], 'isolation', 3), S(['core_anti_extension', 'core_flexion'], 'core', 3)],
};

// ---- filter (docs/04 section 2)
function available(loc, wristActive = true) {
  const tokens = new Set([...loc.tokens, ...IMPLICIT]);
  const out = [];
  for (const ex of DB) {
    const sets = [ex.equipment?.required || [], ...(ex.equipment?.alternatives || [])];
    if (!sets.some((s) => s.every((t) => tokens.has(t)))) continue;
    if (['stretch_mobility', 'neck', 'other'].includes(ex.pattern)) continue;
    const r = (ex.restrictions || []).find((x) => x.limitation === 'wrist_extension_load');
    if (wristActive && ['bird-dog', 'cat-cow'].includes(ex.id)) continue; // quadruped kneeling only after confirmation (assumption: not confirmed)
    if (wristActive && (ex.wrist?.palmsOnFloor || r)) {
      const usable = (ex.wrist?.handlesOk && tokens.has('pushup_handles')) || ex.wrist?.forearmsOk;
      const techniqueOnly = !ex.wrist?.palmsOnFloor && r?.effect === 'modify'; // grip change (pullover)
      if (r?.effect === 'modify' && (usable || techniqueOnly)) { out.push({ ...ex, _note: ex.wrist?.note || r.note }); continue; }
      continue; // category A
    }
    out.push(ex);
  }
  return out;
}

// ---- pick (docs/04 section 4)
function pick(slot, pool, loc, chosen) {
  const tryPatterns = (patterns) => pool.filter((ex) => patterns.includes(ex.pattern) && !chosen.has(ex.id));
  let cands = tryPatterns(slot.patterns); let moved = null;
  const SK = { vertical_pull: 'ťah zhora', pullover: 'pullover', horizontal_pull: 'ťah vodorovne' };
  const lab = (ps) => ps.map((p) => SK[p] ?? p).join(' / ');
  if (!cands.length && slot.fallback) { cands = tryPatterns(slot.fallback); moved = `${lab(slot.patterns)}: tu sa nedá urobiť, zaradená náhrada (${lab(slot.fallback)}), presunie sa do posilňovne`; }
  if (!cands.length) return { moved: `${slot.patterns.join('/')}: na tomto mieste nie je dostupný cvik`, slot };
  const score = (ex) => {
    let s = 0;
    if (slot.role === 'main') s += ex.mechanic === 'compound' ? 2 : -2;
    if (slot.role === 'main' && ex.repProfile === 'compound_main') s += 1;
    if (slot.role === 'isolation') s += ex.mechanic === 'isolation' ? 2 : 0;
    if (slot.role === 'core') s += ex.repProfile === 'isometric_hold' ? 1 : 0;
    if (loc.kind === 'home') { if (ex.tier === 'home') s += 1; if (ex.unilateral || String(ex.loadType).startsWith('bodyweight')) s += 1; // no history: start in the middle of a progression chain at a standard level; history then moves along the chain
      if (slot.role === 'main' && ex.progression?.easier && ex.progression?.harder) s += 1;
      if (slot.role === 'main' && ex.difficulty === 'beginner') s += 1;
      if (ex.loadType === 'external' && ex.repProfile === 'compound_main' && !ex.unilateral) s -= 2; }  // light dumbbells cannot load bilateral main lifts (R05)
    if (loc.kind === 'gym' && slot.role === 'main' && ex.tier === 'gym') s += 1;
    if (loc.kind === 'gym' && slot.role !== 'core' && ex.loadType === 'external') s += 2;  // in the gym external load beats bodyweight
    if (ex.difficulty === 'expert') s -= 2;
    return s;
  };
  cands.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
  return { ex: cands[0], slot, moved, alternatives: cands.slice(1, 4).map((e) => e.nameSk) };
}

// ---- prescription (docs/04 section 5)
function prescribe(ex) {
  const p = PROFILES[ex.repProfile] || PROFILES.compound_accessory;
  if (p.hold) return { sets: p.sets, hold: p.hold, rest: p.rest, rir: null };
  const rir = p.rir === null ? null : p.reps[1] > 15 ? [0, 1] : p.rir;
  return { sets: p.sets, reps: [...p.reps], rir, rest: p.rest };
}

// ---- time (docs/04 section 6)
const workOf = (it) => (it.rx.hold ? T.holdWorkSec : T.workSec);
function estimate(w) {
  let t = w.warmupGeneral ? 300 : 0;
  for (const b of w.blocks) {
    const work = b.items.reduce((s, it) => s + workOf(it), 0);
    const rest = Math.max(...b.items.map((it) => it.rx.rest));
    const sets = Math.max(...b.items.map((it) => it.rx.sets));
    t += sets * (work + rest) - rest + T.transitionSec * b.items.length + (b.warmupSets || 0) * (T.workSec + 60);
  }
  return t;
}
const isUpper = (it) => !LOWER.has(it.ex.pattern) && !CORE.has(it.ex.pattern);
function canPair(a, b) {
  if (a.ex.primaryMuscles.some((m) => b.ex.primaryMuscles.includes(m))) return false;
  if (a.ex.repProfile === 'compound_main' && b.ex.repProfile === 'compound_main' && [a, b].every((x) => (x.ex.equipment.required || []).includes('barbell'))) return false;
  if (ANTAGONIST.some(([x, y]) => (a.ex.pattern === x && b.ex.pattern === y) || (a.ex.pattern === y && b.ex.pattern === x))) return 'antagonisti';
  if (isUpper(a) !== isUpper(b) && a.slot.priority > 1 && b.slot.priority > 1) return 'horná + dolná časť / brucho';
  return false;
}
function supersetPass(w, onlyNonMain) {
  const singles = w.blocks.filter((b) => b.items.length === 1);
  const used = new Set();
  const out = [];
  for (const b of w.blocks) {
    if (used.has(b) || b.items.length > 1) { if (!used.has(b)) out.push(b); continue; }
    const it = b.items[0];
    if (onlyNonMain && it.slot.priority === 1) { out.push(b); continue; }
    const partner = singles.find((o) => o !== b && !used.has(o) && !(onlyNonMain && o.items[0].slot.priority === 1) && canPair(it, o.items[0]));
    if (partner) { used.add(b); used.add(partner); out.push({ items: [it, partner.items[0]], warmupSets: b.warmupSets, why: canPair(it, partner.items[0]) }); }
    else out.push(b);
  }
  w.blocks = out.filter((b) => b.items.length > 1 || !used.has(b));
  return w;
}
const dropOne = (prio, budgetMin) => (x) => {   // remove lowest-priority blocks one at a time from the end until it fits
  for (let i = x.blocks.length - 1; i >= 0 && estimate(x) > budgetMin * 60; i--) {
    if (x.blocks[i].items.every((it) => it.slot.priority === prio)) { (x.removed ||= []).push(x.blocks[i]); x.blocks.splice(i, 1); }
  }
  return x;
};
function fit(w, budgetMin) {
  const steps = [
    ['bez všeobecnej rozcvičky', (x) => { x.warmupGeneral = false; return x; }],
    ['superserie doplnkových cvikov', (x) => supersetPass(x, true)],
    ['2 série pri prioritách 2-3', (x) => { x.blocks.forEach((b) => b.items.forEach((it) => { if (it.slot.priority > 1) it.rx.sets = 2; })); return x; }],
    ['vynechané sloty priority 3', dropOne(3, budgetMin)],
    ['2 série aj pri hlavných cvikoch', (x) => { x.blocks.forEach((b) => b.items.forEach((it) => { it.rx.sets = 2; })); return x; }],
    ['vynechané sloty priority 2', dropOne(2, budgetMin)],
    ['prestávky max 90 s', (x) => { x.blocks.forEach((b) => b.items.forEach((it) => { it.rx.rest = Math.min(it.rx.rest, 90); })); return x; }],
    ['superserie aj hlavných cvikov', (x) => supersetPass(x, false)],
  ];
  if (budgetMin == null) return w;
  for (const [label, step] of steps) { if (estimate(w) <= budgetMin * 60) break; w = step(w); w.applied.push(label); }
  // refill: put removed blocks back (with 1 set less, min 2) while they still fit
  for (const b of (w.removed || []).reverse()) {
    b.items.forEach((it) => { it.rx.sets = Math.max(2, Math.min(it.rx.sets, 2)); });
    w.blocks.push(b);
    if (estimate(w) > budgetMin * 60) { w.blocks.pop(); w.dropped.push(...b.items.map((it) => it.ex.nameSk)); }
  }
  if (estimate(w) > budgetMin * 60) w.warning = 'Ani po skrátení sa tréning nezmestí do času.';
  return w;
}

function generate({ location, template, budgetMin, warmupGeneral = true, carry = [] }) {
  const loc = LOCATIONS[location];
  const tmpl = [...TEMPLATES[template]];
  if (loc.kind === 'gym') for (const pat of carry) if (!tmpl.some((sl) => sl.patterns.includes(pat))) tmpl.splice(3, 0, S([pat], 'main', 1, { carried: true }));
  const pool = available(loc);
  const chosen = new Set(); const blocks = []; const moved = []; let w0movedPatterns = null;
  const seenGroup = new Set();
  for (const slot of tmpl) {
    const r = pick(slot, pool, loc, chosen);
    if (!r.ex) { moved.push(r.moved); continue; }
    if (r.moved) { moved.push(r.moved); (w0movedPatterns ||= []).push(...slot.patterns); }
    chosen.add(r.ex.id);
    const rx = prescribe(r.ex);
    const group = r.ex.primaryMuscles[0];
    const warmupSets = r.ex.repProfile === 'compound_main' && r.ex.loadType === 'external' && !seenGroup.has(group) ? (loc.kind === 'home' ? 1 : 2) : 0;
    seenGroup.add(group);
    blocks.push({ items: [{ ex: r.ex, slot, rx, alternatives: r.alternatives }], warmupSets });
  }
  const w = fit({ location, template, budgetMin, warmupGeneral, blocks, moved, applied: [], dropped: [], movedPatterns: w0movedPatterns || [], carried: tmpl.filter((x) => x.carried).flatMap((x) => x.patterns) }, budgetMin);
  w.estimateMin = Math.round(estimate(w) / 60);
  return w;
}

// ---- weekly volume (fractional counting, docs/04 1.2)
function volume(workouts) {
  const v = {};
  for (const w of workouts) for (const b of w.blocks) for (const it of b.items) {
    if (it.rx.hold || it.ex.repProfile === 'motor_control') continue;
    for (const m of it.ex.primaryMuscles) v[m] = (v[m] || 0) + it.rx.sets;
    for (const m of it.ex.secondaryMuscles || []) v[m] = (v[m] || 0) + 0.5 * it.rx.sets;
  }
  return v;
}

// ---- markdown
const fmtRx = (rx) => rx.hold ? `${rx.sets} × výdrž ${rx.hold[0]}-${rx.hold[1]} s` : `${rx.sets} × ${rx.reps[0]}-${rx.reps[1]}${rx.rir ? `, RIR ${rx.rir[0]}-${rx.rir[1]}` : ', kontrolovane, bez RIR'}`;
function md(w, title) {
  const L = [`#### ${title}`, '', `Miesto: ${LOCATIONS[w.location].name} · šablóna ${w.template} · čas ${w.budgetMin ?? 'bez obmedzenia'} min · **odhad ${w.estimateMin} min**${w.warmupGeneral ? ' (vrátane 5 min všeobecnej rozcvičky)' : ''}`, '', '| # | Cvik | Predpis | Prestávka | Poznámka |', '|---|---|---|---|---|'];
  let n = 0;
  for (const b of w.blocks) {
    const tag = b.items.length > 1 ? `superséria (${b.why})` : '';
    b.items.forEach((it, i) => {
      n++;
      const notes = [tag && i === 0 ? tag : (tag ? '↳ s predchádzajúcim' : ''), b.warmupSets && i === 0 ? `${b.warmupSets} rozcvičková séria` : '', it.ex._note ? `zápästie: ${it.ex._note}` : '', it.ex.pelvisNote ? `panva: ${it.ex.pelvisNote}` : ''].filter(Boolean).join('; ');
      L.push(`| ${n} | ${it.ex.nameSk} (${it.ex.nameEn}) | ${fmtRx(it.rx)} | ${b.items.length > 1 && i === 0 ? '-' : it.rx.rest + ' s'} | ${notes.replace(/\|/g, '/')} |`);
    });
  }
  L.push('');
  if (w.applied.length) L.push(`Skrátenie: ${w.applied.join(', ')}.`);
  if (w.dropped.length) L.push(`Vynechané kvôli času: ${w.dropped.join(', ')}.`);
  if (w.moved.length) L.push(`Upozornenie: ${w.moved.join('; ')}.`);
  if (w.carried?.length) L.push(`Prenesené z domáceho tréningu (doma sa nedá): ${w.carried.map((p) => ({ vertical_pull: 'ťah zhora' })[p] ?? p).join(', ')}.`);
  if (w.warning) L.push(`**${w.warning}**`);
  L.push('Váha: pri prvom použití ju aplikácia nenavrhuje; používateľ zvolí takú, s ktorou zvládne horný okraj rozsahu s cieľovým RIR.', '');
  return L.join('\n');
}

// ---- focus template for manual generation "upper" and "legs"
const out = [];
out.push('### Príklad 1: doma, nakladacie jednoručky (pár do 10,5 kg, jedna do 18 kg), podpery na kľuky, karimatka, horná časť, 30 minút', '', md(generate({ location: 'home', template: 'UP-A', budgetMin: 30 }), 'Výstup'));
out.push('### Príklad 2: posilňovňa, nohy, 60 minút', '', md(generate({ location: 'gym', template: 'LO-A', budgetMin: 60 }), 'Výstup'));
out.push('### Príklad 3: doma, celé telo B, 45 minút (ukážka presunu vzoru)', '', md(generate({ location: 'home', template: 'FB-B', budgetMin: 45 }), 'Výstup'));

const WEEKS = {
  'iba doma': { 2: ['home', 'home'], 3: ['home', 'home', 'home'], 4: ['home', 'home', 'home', 'home'] },
  'doma + posilňovňa': { 2: ['gym', 'home'], 3: ['gym', 'home', 'gym'], 4: ['gym', 'home', 'gym', 'home'] },
};
const weekOut = [];
for (const [label, byCount] of Object.entries(WEEKS)) for (const n of [2, 3, 4]) {
  const rot = ['FB-A', 'FB-B'];
  let carry = []; let ws = [];
  for (let pass = 0; pass < 2; pass++) {          // pass 2 = steady state (carry-over from the previous week)
    ws = [];
    byCount[n].forEach((loc, i) => {
      const w = generate({ location: loc, template: rot[i % 2], budgetMin: 60, carry: loc === 'gym' ? carry : [] });
      if (loc === 'gym') carry = carry.filter((c) => !w.carried.includes(c));
      carry = [...new Set([...carry, ...w.movedPatterns])];
      ws.push(w);
    });
  }
  weekOut.push(`### ${n} tréningy týždenne, ${label}`, '');
  ws.forEach((w, i) => weekOut.push(md(w, `Tréning ${i + 1}: ${w.template}, ${LOCATIONS[w.location].name}, ${w.budgetMin} min`)));
  const v = volume(ws);
  const muscles = ['chest', 'shoulders', 'triceps', 'lats', 'middle back', 'biceps', 'quadriceps', 'glutes', 'hamstrings', 'calves', 'abdominals'];
  weekOut.push('Týždenný objem (frakčné série; cieľ 10-20, minimum 4, strop 20; kontrolné cviky a výdrže sa nepočítajú):', '', '| Sval | Série | Stav |', '|---|---|---|');
  for (const m of muscles) { const s = Math.round((v[m] || 0) * 10) / 10; weekOut.push(`| ${m} | ${String(s).replace('.', ',')} | ${s > 20 ? 'nad stropom 20' : s >= 10 ? 'v cieli' : s >= 4 ? 'nad minimom, pod cieľom' : 'pod minimom'} |`); }
  weekOut.push('');
}
const exampleBlock = out.join('\n');
const weekBlock = weekOut.join('\n');
fs.writeFileSync('data/build/prototype-examples.md', exampleBlock);
fs.writeFileSync('data/build/prototype-weeks.md', weekBlock);
console.log(`exercises in DB: ${DB.length}; home pool ${available(LOCATIONS.home).length}; gym pool ${available(LOCATIONS.gym).length}`);
