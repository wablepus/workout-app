// Consistency review of data/exercises.json (beyond build-time validation).
import fs from 'node:fs';
const ex = JSON.parse(fs.readFileSync('data/exercises.json', 'utf8')).exercises;
const byId = Object.fromEntries(ex.map((e) => [e.id, e]));
const HOME = new Set(['dumbbells', 'pushup_handles', 'mat', 'bodyweight', 'elevated_surface', 'wall', 'towel']);
const issues = [];
const sets = (e) => [e.equipment.required || [], ...(e.equipment.alternatives || [])];
for (const e of ex) {
  const homeOk = sets(e).some((s) => s.every((t) => HOME.has(t)));
  if (e.tier === 'home' && !homeOk) issues.push(['tier', e.id, `tier home, but needs ${JSON.stringify(e.equipment.required)}`]);
  if (e.tier !== 'home' && homeOk && e.tier !== 'gym') issues.push(['tier', e.id, `tier ${e.tier}, but doable at home`]);
  if (e.wrist?.palmsOnFloor && e.wrist.handlesOk && !sets(e).some((s) => s.includes('pushup_handles'))) issues.push(['wrist', e.id, 'handlesOk but no equipment set with pushup_handles']);
  const txt = (e.technique || []).join(' ').toLowerCase();
  if (!e.wrist?.palmsOnFloor && /dlan[ee]? na (zem|podlah)|opri(te)? sa dlaňami|na dlaniach/.test(txt) && !/predlakt|podper/.test(txt)) issues.push(['wrist?', e.id, 'technique mentions palms on floor but palmsOnFloor=false']);
  for (const k of ['easier', 'harder']) {
    const t = e.progression?.[k]; if (!t) continue;
    if (t === e.id) issues.push(['chain', e.id, `${k} points to itself`]);
    const back = byId[t]?.progression?.[k === 'harder' ? 'easier' : 'harder'];
    if (back && back !== e.id) issues.push(['chain-asym', e.id, `${k}=${t}, but ${t}.${k === 'harder' ? 'easier' : 'harder'}=${back}`]);
    if (byId[t] && byId[t].pattern !== e.pattern) issues.push(['chain-pattern', e.id, `${k}=${t} has pattern ${byId[t].pattern} vs ${e.pattern}`]);
  }
  // cycle check on harder
  let cur = e, seen = new Set();
  while (cur?.progression?.harder) { if (seen.has(cur.id)) { issues.push(['cycle', e.id, 'harder chain loops']); break; } seen.add(cur.id); cur = byId[cur.progression.harder]; }
  if ((e.technique || []).length < 3) issues.push(['technique', e.id, `${(e.technique || []).length} steps`]);
  if (!e.primaryMuscles?.length && e.pattern !== 'stretch_mobility') issues.push(['muscles', e.id, 'no primary muscle']);
}
// home coverage of training patterns
const cov = {}; for (const e of ex) if (sets(e).some((s) => s.every((t) => HOME.has(t)))) { cov[e.pattern] = (cov[e.pattern] || 0) + 1; }
const groups = {}; for (const [k, , m] of issues) groups[k] = (groups[k] || 0) + 1;
console.log('issues by type', groups);
for (const i of issues) console.log(i.join(' | '));
console.log('\nhome-doable per pattern:', Object.entries(cov).sort().map(([p, n]) => `${p}=${n}`).join(', '));
