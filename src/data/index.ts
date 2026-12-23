// Static app data (JSON in the repository). Loaded lazily and cached by Workbox (offline).
// The texts of the exercises are Slovak in data/exercises.json; their English versions are a separate file that is loaded only when
// the interface is in English (data/i18n/exercises.en.json, keyed by the id of the exercise).
import { getLang } from '../core/i18n'
import type { Exercise, Rules } from '../core/types'

/** The English texts of one exercise. `restrictionNotes` follows the order of `restrictions`. */
export interface ExerciseEn { technique?: string[]; commonMistakes?: string[]; safety?: string[]; pelvisNote?: string | null; wristNote?: string | null; restrictionNotes?: string[] }

/** The exercise with its English texts; a text without a translation keeps its Slovak version, so nothing is ever blank. */
export function withEnglishTexts(x: Exercise, en: ExerciseEn | undefined): Exercise {
  if (!en) return x
  return {
    ...x,
    technique: en.technique ?? x.technique,
    commonMistakes: en.commonMistakes ?? x.commonMistakes,
    safety: en.safety ?? x.safety,
    pelvisNote: en.pelvisNote !== undefined ? en.pelvisNote : x.pelvisNote,
    wrist: { ...x.wrist, note: en.wristNote !== undefined ? en.wristNote : x.wrist.note },
    restrictions: x.restrictions.map((r, i) => ({ ...r, note: en.restrictionNotes?.[i] ?? r.note })),
  }
}

/** The English versions of the Slovak notes in the titles and licences of the sources (data/i18n/sources.en.json), keyed by the Slovak text. */
export interface SourcesEn { titles: Record<string, string>; licences: Record<string, string> }

/** The exercise with English notes on its sources. The titles of the cited works are English already; only the notes around them change. */
export function withEnglishSources(x: Exercise, en: SourcesEn | undefined): Exercise {
  if (!en) return x
  return { ...x, sources: x.sources.map((s) => ({ ...s, title: en.titles[s.title] ?? s.title, ...(s.licence != null ? { licence: en.licences[s.licence] ?? s.licence } : {}) })) }
}

let cache: Promise<{ exercises: Exercise[]; rules: Rules; byId: Map<string, Exercise> }> | null = null

export function loadStatic() {
  const english = getLang() === 'en'
  cache ??= Promise.all([import('@data/exercises.json'), import('@data/rules.json'), english ? import('@data/i18n/exercises.en.json') : null, english ? import('@data/i18n/sources.en.json') : null]).then(([e, r, en, src]) => {
    const texts = (en?.default ?? {}) as unknown as Record<string, ExerciseEn>
    const sources = src?.default as unknown as SourcesEn | undefined
    const exercises = (e.default as unknown as { exercises: Exercise[] }).exercises.map((x) => withEnglishSources(withEnglishTexts(x, texts[x.id]), sources))
    return { exercises, rules: r.default as unknown as Rules, byId: new Map(exercises.map((x) => [x.id, x])) }
  })
  return cache
}
