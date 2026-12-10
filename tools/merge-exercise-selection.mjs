// Merges the three curator outputs into one selection: verifies ids, dedupes (home > future > gym), merges missing lists.
import fs from 'node:fs';
const cur = JSON.parse(fs.readFileSync('docs/build-notes/curators.json', 'utf8'));
const ex = JSON.parse(fs.readFileSync('sources/free-exercise-db/exercises.json', 'utf8'));
const byId = Object.fromEntries(ex.map((e) => [e.id, e]));
const rank = { home: 0, future: 1, gym: 2 };
const sel = new Map(); const bad = []; const dupes = [];
for (const c of cur) for (const s of c.selected) {
  if (!byId[s.id]) { bad.push(s.id); continue; }
  const prev = sel.get(s.id);
  if (prev) { dupes.push(`${s.id}: ${prev.tier} vs ${s.tier}`); if (rank[s.tier] >= rank[prev.tier]) continue; }
  sel.set(s.id, { ...s, name: byId[s.id].name });
}
const selected = [...sel.values()].sort((a, b) => rank[a.tier] - rank[b.tier] || a.pattern.localeCompare(b.pattern) || a.name.localeCompare(b.name));
const toAuthor = []; const seen = new Set();
for (const c of cur) for (const m of c.missing) { const k = m.nameEn.toLowerCase(); if (!seen.has(k)) { seen.add(k); toAuthor.push(m); } }
const gaps = cur.flatMap((c) => c.gaps.map((g) => `[${c.selected[0].tier}] ${g}`));
fs.writeFileSync('docs/build-notes/exercise-selection.json', JSON.stringify({ selected, toAuthor, gaps }, null, 1));
const cov = {}; for (const s of selected) { cov[s.pattern] ||= { home: 0, future: 0, gym: 0 }; cov[s.pattern][s.tier]++; }
console.log('selected', selected.length, 'bad ids', bad, 'dupes', dupes.length, dupes.join('; '));
console.log('toAuthor', toAuthor.length, toAuthor.map((m) => `${m.tier}:${m.nameEn}`).join(' | '));
console.log(Object.entries(cov).map(([p, c]) => `${p.padEnd(20)} home=${c.home} future=${c.future} gym=${c.gym}`).join('\n'));
