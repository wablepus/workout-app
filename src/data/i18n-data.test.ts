// The English data files must cover the Slovak data exactly: a missing or shifted text would show Slovak, or the wrong
// sentence, in the English interface. These tests compare the two files record by record.
import { describe, expect, it } from 'vitest'
import exercisesJson from '../../data/exercises.json'
import exercisesEnJson from '../../data/i18n/exercises.en.json'
import foodsEnJson from '../../data/i18n/foods.en.json'
import sourcesEnJson from '../../data/i18n/sources.en.json'
import offJson from '../../data/foods.off.json'
import usdaJson from '../../data/foods.usda.json'
import { portionLabel, type BuiltInFood } from '../core/nutrition/foods'
import type { Exercise } from '../core/types'
import type { FoodEn } from './foods'
import type { ExerciseEn } from './index'

const SLOVAK = /[áäčďéíĺľňóôŕšťúýž]/i
const DASH = /[\u2013\u2014]/
const exercises = (exercisesJson as unknown as { exercises: Exercise[] }).exercises
const exercisesEn = exercisesEnJson as unknown as Record<string, ExerciseEn>
const foods = [
  ...(usdaJson as unknown as { foods: BuiltInFood[] }).foods.map((f) => ({ key: `usda:${f.id}`, food: f })),
  ...(offJson as unknown as { foods: BuiltInFood[] }).foods.map((f) => ({ key: `off:${f.id}`, food: f })),
]
const foodsEn = foodsEnJson as unknown as Record<string, FoodEn>
/** The numbers of a label, whatever the decimal sign: a number is a fact of the data and must be the same in both languages. */
const numbers = (t: string): string => (t.match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => x.replace(',', '.')).sort().join(' ')

describe('the English texts of the exercises', () => {
  it('exist for every exercise and for nothing else', () => {
    expect(Object.keys(exercisesEn).sort()).toEqual(exercises.map((e) => e.id).sort())
  })
  it('have a text wherever the Slovak data has one, list by list and note by note', () => {
    const wrong: string[] = []
    for (const e of exercises) {
      const en = exercisesEn[e.id]
      if (!en) continue
      if (en.technique?.length !== e.technique.length) wrong.push(`${e.id}: technique`)
      if (en.commonMistakes?.length !== e.commonMistakes.length) wrong.push(`${e.id}: commonMistakes`)
      if (en.safety?.length !== e.safety.length) wrong.push(`${e.id}: safety`)
      if (en.restrictionNotes?.length !== e.restrictions.length) wrong.push(`${e.id}: restrictionNotes`)
      if ((en.pelvisNote == null) !== (e.pelvisNote == null)) wrong.push(`${e.id}: pelvisNote`)
      if ((en.wristNote == null) !== (e.wrist.note == null)) wrong.push(`${e.id}: wristNote`)
    }
    expect(wrong).toEqual([])
  })
  it('hold no empty text, no Slovak letter and no en dash or em dash', () => {
    const wrong: string[] = []
    for (const [id, en] of Object.entries(exercisesEn)) {
      const texts = [...(en.technique ?? []), ...(en.commonMistakes ?? []), ...(en.safety ?? []), ...(en.restrictionNotes ?? []), ...(en.pelvisNote != null ? [en.pelvisNote] : []), ...(en.wristNote != null ? [en.wristNote] : [])]
      for (const t of texts) if (!t.trim() || SLOVAK.test(t) || DASH.test(t)) wrong.push(`${id}: ${t.slice(0, 50)}`)
    }
    expect(wrong).toEqual([])
  })
})

describe('the English names of the built-in foods', () => {
  it('exist for every food and for nothing else', () => {
    expect(Object.keys(foodsEn).sort()).toEqual(foods.map((f) => f.key).sort())
  })
  it('have a label for every portion, with the same numbers as the Slovak label', () => {
    const wrong: string[] = []
    for (const { key, food } of foods) {
      const en = foodsEn[key]
      if (!en) continue
      if ((en.portions ?? []).length !== food.portions.length) { wrong.push(`${key}: ${en.portions?.length ?? 0} labels for ${food.portions.length} portions`); continue }
      food.portions.forEach((p, i) => {
        const sk = portionLabel(p.labelSk)
        if (numbers(sk) !== numbers(en.portions![i])) wrong.push(`${key}: "${sk}" -> "${en.portions![i]}"`)
      })
    }
    expect(wrong).toEqual([])
  })
  it('hold no empty name, and no en dash or em dash', () => {
    const wrong = Object.entries(foodsEn).filter(([, en]) => !en.name.trim() || DASH.test(en.name) || (en.portions ?? []).some((p) => !p.trim() || DASH.test(p))).map(([key]) => key)
    expect(wrong).toEqual([])
  })
  it('keep the forms of one food under one base name, so the cooked and the raw form stay together', () => {
    // two Slovak names that differ only in the last comma part must translate to names that differ only in the last comma part
    const base = (name: string): string => (name.includes(',') ? name.slice(0, name.lastIndexOf(',')).trim() : name)
    const groups = new Map<string, string[]>()
    for (const { key, food } of foods) if (food.nameSk.includes(',')) groups.set(base(food.nameSk), [...(groups.get(base(food.nameSk)) ?? []), key])
    const wrong: string[] = []
    for (const [sk, keys] of groups) {
      if (keys.length < 2) continue
      const bases = new Set(keys.map((k) => foodsEn[k]?.name).filter((n): n is string => !!n).map(base))
      if (bases.size > 1) wrong.push(`${sk}: ${[...bases].join(' | ')}`)
    }
    expect(wrong).toEqual([])
  })
})

describe('the English notes of the sources', () => {
  const dict = sourcesEnJson as unknown as { titles: Record<string, string>; licences: Record<string, string> }
  it('cover every title and licence that has Slovak words in it', () => {
    const missing = new Set<string>()
    for (const e of exercises) for (const s of e.sources) {
      if (SLOVAK.test(s.title) && !dict.titles[s.title]) missing.add(s.title)
      if (s.licence && SLOVAK.test(s.licence) && !dict.licences[s.licence]) missing.add(s.licence)
    }
    expect([...missing]).toEqual([])
  })
  it('hold no Slovak letter and no en dash or em dash, and translate only texts the data has', () => {
    const wrong = [...Object.values(dict.titles), ...Object.values(dict.licences)].filter((t) => !t.trim() || SLOVAK.test(t) || DASH.test(t))
    expect(wrong).toEqual([])
    const titles = new Set(exercises.flatMap((e) => e.sources.map((s) => s.title)))
    const licences = new Set(exercises.flatMap((e) => e.sources.map((s) => s.licence)))
    expect(Object.keys(dict.titles).filter((t) => !titles.has(t))).toEqual([])
    expect(Object.keys(dict.licences).filter((t) => !licences.has(t))).toEqual([])
  })
})
