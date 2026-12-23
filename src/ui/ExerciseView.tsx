// Exercise detail: step-by-step technique, common mistakes, muscles, images, wrist and pelvis notes, sources.
import { useApp } from '../app/context'
import { MUSCLE_SK, PATTERN_SK, TIER_SK, distinctAliases, exName } from '../core/text'
import { wristNote } from '../core/generator'
import { tr } from '../core/i18n'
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
    return e ? <Btn size="sm" variant="secondary" onClick={() => onOpen?.(e.id)}>{label}: {exName(e)}</Btn> : null
  }
  return (
    <div className="space-y-3">
      <div>
        {showName && <div className="text-lg font-bold">{exName(ex)}</div>}
        <div className="text-sm text-muted"><span lang={tr('en', 'sk')}>{tr(ex.nameEn, ex.nameSk)}</span>{aliases.length ? ` · ${aliases.join(', ')}` : ''}</div>
        <div className="mt-1 flex flex-wrap gap-1 text-xs">
          {[PATTERN_SK[ex.pattern] ?? ex.pattern, ex.mechanic === 'compound' ? tr('viackĺbový', 'compound') : tr('izolovaný', 'isolation'), TIER_SK[ex.tier], ex.unilateral ? tr('jednostranný', 'one side') : ''].filter(Boolean).map((t) => <span key={t} className="rounded-full bg-well px-2 py-0.5">{t}</span>)}
        </div>
      </div>
      <ExerciseHero ex={ex} />
      {prefs[ex.id]?.note && <Notice><b>{tr('Moja poznámka:', 'My note:')}</b> {prefs[ex.id]!.note}</Notice>}
      {wn && <Notice tone="warn"><b>{tr('Zápästie:', 'Wrist:')}</b> {wn}{ex.wrist.palmsOnFloor ? tr(' Nikdy nie s dlaňami na rovnej podlahe.', ' Never with your palms flat on the floor.') : ''}</Notice>}
      {ex.pelvisNote && <Notice><b>{tr('Panva a trup:', 'Pelvis and core:')}</b> {ex.pelvisNote}</Notice>}
      {showHistory && <ExerciseHistory exerciseId={ex.id} />}
      <div className="text-sm"><b>{tr('Hlavné svaly:', 'Main muscles:')}</b> {muscles(ex.primaryMuscles) || '-'}<br /><b>{tr('Pomocné:', 'Secondary:')}</b> {muscles(ex.secondaryMuscles) || '-'}</div>
      <section><h3 className="mb-1 font-semibold">{tr('Technika', 'Technique')}</h3><ol className="list-decimal space-y-1 pl-5">{ex.technique.map((s, i) => <li key={i}>{s}</li>)}</ol></section>
      {ex.commonMistakes.length > 0 && <section><h3 className="mb-1 font-semibold">{tr('Časté chyby', 'Common mistakes')}</h3><ul className="list-disc space-y-1 pl-5">{ex.commonMistakes.map((s, i) => <li key={i}>{s}</li>)}</ul></section>}
      {ex.safety.length > 0 && <section><h3 className="mb-1 font-semibold">{tr('Bezpečnosť', 'Safety')}</h3><ul className="list-disc space-y-1 pl-5">{ex.safety.map((s, i) => <li key={i}>{s}</li>)}</ul></section>}
      {(ex.progression.easier || ex.progression.harder) && <div className="flex flex-wrap gap-2">{link(ex.progression.easier, tr('Ľahší', 'Easier'))}{link(ex.progression.harder, tr('Ťažší', 'Harder'))}</div>}
      <Muted>{tr('Pri bolesti cvik ukonči a obráť sa na fyzioterapeuta alebo lekára. Popisy sú všeobecné a nenahrádzajú odborné vedenie.', 'If it hurts, stop the exercise and see a physiotherapist or a doctor. The descriptions are general and do not replace professional guidance.')}</Muted>
      <details className="text-sm">
        <summary className="min-h-12 cursor-pointer py-3 font-medium text-muted">{tr('Zdroje', 'Sources')}</summary>
        <ul className="mt-1 space-y-1">{ex.sources.map((s, i) => <li key={i}><a className="text-ink underline" href={s.url} target="_blank" rel="noreferrer">{s.title}</a>{s.licence ? ` (${s.licence})` : ''}</li>)}</ul>
        {ex.media.images.length > 0 && <Muted className="mt-1">{tr('Obrázky: free-exercise-db, pôvod nie je overený, len odkazy.', 'Pictures: free-exercise-db, origin not verified, links only.')}</Muted>}
      </details>
    </div>
  )
}
