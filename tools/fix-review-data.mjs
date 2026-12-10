// Jednorazové opravy dát po code review (2026-12-10). Mení len part-*.json; data/exercises.json zostaví build-exercises.mjs.
import fs from 'node:fs'
const dir = 'data/build/exercises/'
const log = []
const SRC = { what: 'technique', title: 'free-exercise-db: inštrukcie datasetu, skrátene preložené do slovenčiny (pôvod textov nie je overený, pravdepodobne bodybuilding.com)', url: 'https://github.com/yuhonas/free-exercise-db', licence: 'Unlicense deklarovaná, pôvod textov neistý' }
for (const f of fs.readdirSync(dir).filter((x) => /^part-.*\.json$/.test(x))) {
  const a = JSON.parse(fs.readFileSync(dir + f, 'utf8'))
  for (const e of a) {
    // 1) kľuky: jednoručky nie sú podpery (R08); podpery sú alternatíva, aby po vyriešení obmedzenia išli aj bez nich (F-25)
    const before = JSON.stringify(e.equipment)
    e.equipment.alternatives = e.equipment.alternatives.filter((s) => !(e.pattern === 'horizontal_push' && s.includes('dumbbells') && s.includes('bodyweight') && !s.includes('bench_flat')))
    if (['pushups', 'push-up-wide', 'push-ups-close-triceps-position', 'push-ups-with-feet-elevated', 'incline-push-up'].includes(e.id) && e.equipment.required.includes('pushup_handles')) {
      const req = e.equipment.required
      e.equipment.required = req.filter((t) => t !== 'pushup_handles')
      e.equipment.alternatives = [req, ...e.equipment.alternatives]
    }
    if (JSON.stringify(e.equipment) !== before) log.push(`${e.id}: equipment ${before} -> ${JSON.stringify(e.equipment)}`)
    if (e.id === 'push-up-on-handles-neutral-grip-deficit') e.technique = e.technique.map((t) => t.replace(/\s*\(alebo jednoručky\)/, ''))
    // 2) cviky na kontrolu pohybu: nie do zlyhania
    if (['bird-dog', 'dead-bug'].includes(e.id)) { log.push(`${e.id}: repProfile ${e.repProfile} -> motor_control`); e.repProfile = 'motor_control' }
    // 3) osobné údaje v textoch
    const fix = (s) => s.replace(/pri výške \d{3} cm/g, 'pri vysokej postave')
    for (const k of ['technique', 'commonMistakes', 'safety']) e[k] = (e[k] || []).map(fix)
    if (e.pelvisNote) e.pelvisNote = fix(e.pelvisNote)
    if (e.wrist?.note) e.wrist.note = fix(e.wrist.note)
    // 4) poctivý zdroj techniky pri cvikoch z datasetu bez vlastného zdroja techniky
    if (e.sourceId && !e.sources.some((s) => s.what === 'technique')) e.sources = [SRC, ...e.sources]
    if (e.id === 'one-arm-kettlebell-row') { e.nameEn = 'One-Arm Bent-Over Row (no support)'; e.aliases = [...new Set([...(e.aliases || []), 'One-Arm Kettlebell Row'])] }
  }
  fs.writeFileSync(dir + f, JSON.stringify(a, null, 1))
}
console.log(log.join('\n'))
