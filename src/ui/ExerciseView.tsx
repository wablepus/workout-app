// Exercise detail: step-by-step technique, common mistakes, muscles, images, wrist and pelvis notes, sources.
import { useApp } from '../app/context'
import { MUSCLE_SK, PATTERN_SK, TIER_SK, distinctAliases } from '../core/text'
import { wristNote } from '../core/generator'
import type { Exercise } from '../core/types'
import { ExerciseHero } from './ExerciseImage'
import { ExerciseHistory } from './ExerciseHistory'
import { Btn, Muted, Notice } from './kit'

/** `showName`: false when the screen title already is the exercise name (no repeat). `showHistory`: "Moje tréningy" under the notes. */
export function ExerciseView({ ex, onOpen, showName = true, showHistory }: { ex: Exercise; onOpen?: (id: string) => void; showName?: boolean; showHistory?: boolean }) {
  const { limitations, byId, prefs } = useApp()
  const wn = wristNote(ex, limitations)
  const aliases = distinctAliases([ex.nameSk, ex.nameEn], ex.aliases).slice(0, 3)
  const muscles = (m: string[]) => m.map((x) => MUSCLE_SK[x] ?? x).join(', ')
  const link = (id: string | null, label: string) => {
    const e = id ? byId.get(id) : null
    return e ? <Btn size="sm" variant="secondary" onClick={() => onOpen?.(e.id)}>{label}: {e.nameSk}</Btn> : null
  }
  return (
    <div className="space-y-3">
      <div>
        {showName && <div className="text-lg font-bold">{ex.nameSk}</div>}
        <div className="text-sm text-slate-500 dark:text-slate-400">{ex.nameEn}{aliases.length ? ` · ${aliases.join(', ')}` : ''}</div>
        <div className="mt-1 flex flex-wrap gap-1 text-xs">
          {[PATTERN_SK[ex.pattern] ?? ex.pattern, ex.mechanic === 'compound' ? 'viackĺbový' : 'izolovaný', TIER_SK[ex.tier], ex.unilateral ? 'jednostranný' : ''].filter(Boolean).map((t) => <span key={t} className="rounded-full bg-slate-200 px-2 py-0.5 dark:bg-slate-700">{t}</span>)}
        </div>
      </div>
      <ExerciseHero ex={ex} />
      {prefs[ex.id]?.note && <Notice><b>Moja poznámka:</b> {prefs[ex.id]!.note}</Notice>}
      {wn && <Notice tone="warn"><b>Zápästie:</b> {wn}{ex.wrist.palmsOnFloor ? ' Nikdy nie s dlaňami na rovnej podlahe.' : ''}</Notice>}
      {ex.pelvisNote && <Notice><b>Panva a trup:</b> {ex.pelvisNote}</Notice>}
      {showHistory && <ExerciseHistory exerciseId={ex.id} />}
      <div className="text-sm"><b>Hlavné svaly:</b> {muscles(ex.primaryMuscles) || '-'}<br /><b>Pomocné:</b> {muscles(ex.secondaryMuscles) || '-'}</div>
      <section><h3 className="mb-1 font-semibold">Technika</h3><ol className="list-decimal space-y-1 pl-5">{ex.technique.map((s, i) => <li key={i}>{s}</li>)}</ol></section>
      {ex.commonMistakes.length > 0 && <section><h3 className="mb-1 font-semibold">Časté chyby</h3><ul className="list-disc space-y-1 pl-5">{ex.commonMistakes.map((s, i) => <li key={i}>{s}</li>)}</ul></section>}
      {ex.safety.length > 0 && <section><h3 className="mb-1 font-semibold">Bezpečnosť</h3><ul className="list-disc space-y-1 pl-5">{ex.safety.map((s, i) => <li key={i}>{s}</li>)}</ul></section>}
      {(ex.progression.easier || ex.progression.harder) && <div className="flex flex-wrap gap-2">{link(ex.progression.easier, 'Ľahší')}{link(ex.progression.harder, 'Ťažší')}</div>}
      <Muted>Pri bolesti cvik ukonči a obráť sa na fyzioterapeuta alebo lekára. Popisy sú všeobecné a nenahrádzajú odborné vedenie.</Muted>
      <details className="text-sm">
        <summary className="min-h-12 cursor-pointer py-3 font-medium text-slate-600 dark:text-slate-300">Zdroje</summary>
        <ul className="mt-1 space-y-1">{ex.sources.map((s, i) => <li key={i}><a className="text-sky-700 underline dark:text-sky-300" href={s.url} target="_blank" rel="noreferrer">{s.title}</a>{s.licence ? ` (${s.licence})` : ''}</li>)}</ul>
        {ex.media.images.length > 0 && <Muted className="mt-1">Obrázky: free-exercise-db, pôvod nie je overený, len odkazy.</Muted>}
      </details>
    </div>
  )
}
