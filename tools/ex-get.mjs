// Prints full free-exercise-db records for the given ids (one JSON object per line block).
// Usage: node tools/ex-get.mjs <id> [<id> ...]      |  node tools/ex-get.mjs --find <keyword> [<keyword> ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sources', 'free-exercise-db', 'exercises.json');
const ex = JSON.parse(fs.readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
if (args[0] === '--find') {
  const terms = args.slice(1).map((t) => t.toLowerCase());
  for (const e of ex) if (terms.every((t) => (e.name + ' ' + e.id).toLowerCase().includes(t))) console.log([e.id, e.name, e.equipment, e.category, e.level, e.primaryMuscles.join(',')].join('\t'));
} else {
  for (const id of args) { const e = ex.find((x) => x.id === id); console.log(e ? JSON.stringify(e, null, 1) : `${id}: NOT FOUND`); }
}
