import fs from 'node:fs';
const p = process.argv[2];
const ex = JSON.parse(fs.readFileSync(p, 'utf8'));
const count = (k) => { const m = {}; for (const e of ex) { const v = Array.isArray(e[k]) ? e[k] : [e[k]]; for (const x of v) m[x] = (m[x] || 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]); };
console.log('total', ex.length);
for (const k of ['equipment', 'category', 'level', 'force', 'mechanic', 'primaryMuscles']) console.log(k, JSON.stringify(count(k)));
const sm = new Set(); ex.forEach(e => e.secondaryMuscles.forEach(m => sm.add(m))); console.log('secondaryMuscles', [...sm].join(','));
console.log('keys', Object.keys(ex[0]).join(','));
const strength = ex.filter(e => ['strength','powerlifting','plyometrics','stretching','olympic weightlifting','strongman','cardio'].includes(e.category));
const eqcat = {}; for (const e of ex) { const k = e.equipment + ' | ' + e.category; eqcat[k] = (eqcat[k]||0)+1; }
console.log(Object.entries(eqcat).sort((a,b)=>b[1]-a[1]).map(x=>x.join(': ')).join('\n'));
