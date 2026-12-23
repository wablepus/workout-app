import { describe, expect, it } from 'vitest'
import type { Exercise } from '../core/types'
import type { FoodItem } from '../core/nutrition/foods'
import { withEnglishSources, withEnglishTexts } from './index'
import { withEnglishFood } from './foods'

const ex = {
  id: 'row', nameSk: 'Veslovanie', nameEn: 'Row',
  technique: ['Krok 1', 'Krok 2'], commonMistakes: ['Chyba'], safety: ['Pozor'], pelvisNote: 'Panva', wrist: { palmsOnFloor: false, handlesOk: true, forearmsOk: true, fistsOk: true, note: 'Zápästie' },
  restrictions: [{ limitation: 'wrist_extension_load', effect: 'modify', substituteId: null, note: 'Opora o predlaktie' }, { limitation: 'pelvic_tilt', effect: 'modify', substituteId: null, note: 'Spevni stred' }],
} as unknown as Exercise

describe('English texts of an exercise', () => {
  it('replace the Slovak ones field by field and leave the rest of the exercise alone', () => {
    const en = withEnglishTexts(ex, { technique: ['Step 1', 'Step 2'], commonMistakes: ['Mistake'], safety: ['Careful'], pelvisNote: 'Pelvis', wristNote: 'Wrist', restrictionNotes: ['Support on the forearm', 'Brace the core'] })
    expect(en.technique).toEqual(['Step 1', 'Step 2'])
    expect(en.commonMistakes).toEqual(['Mistake'])
    expect(en.safety).toEqual(['Careful'])
    expect(en.pelvisNote).toBe('Pelvis')
    expect(en.wrist).toEqual({ ...ex.wrist, note: 'Wrist' })
    expect(en.restrictions.map((r) => r.note)).toEqual(['Support on the forearm', 'Brace the core'])
    expect(en.restrictions[0].limitation).toBe('wrist_extension_load')
    expect(en.id).toBe('row')
  })
  it('a missing translation keeps the Slovak text, so nothing is ever blank', () => {
    expect(withEnglishTexts(ex, undefined)).toBe(ex)
    const partial = withEnglishTexts(ex, { technique: ['Step 1', 'Step 2'], restrictionNotes: ['Support on the forearm'] })
    expect(partial.commonMistakes).toEqual(['Chyba'])
    expect(partial.pelvisNote).toBe('Panva')
    expect(partial.wrist.note).toBe('Zápästie')
    expect(partial.restrictions.map((r) => r.note)).toEqual(['Support on the forearm', 'Spevni stred'])
  })
})

describe('English name and portions of a built-in food', () => {
  const rice: FoodItem = { ref: { source: 'usda', id: 'ryza' }, name: 'Ryža biela, varená', aliases: ['ryza varena'], state: 'cooked', unit: 'g', per100: { kcal: 130, protein: 2.7, carbs: 27.8, fat: 0.3, fiber: 0.4 }, portions: [{ label: '240 ml', grams: 158 }, { label: '1 porcia', grams: 200 }] }
  it('take the English name and labels and keep the Slovak name findable', () => {
    const en = withEnglishFood(rice, { name: 'White rice, cooked', portions: ['240 ml', '1 serving'] })
    expect(en.name).toBe('White rice, cooked')
    expect(en.portions).toEqual([{ label: '240 ml', grams: 158 }, { label: '1 serving', grams: 200 }])
    expect(en.aliases).toEqual(['ryza varena', 'Ryža biela, varená'])
    expect(en.per100).toEqual(rice.per100)
  })
  it('a food or a label without a translation stays as it is', () => {
    expect(withEnglishFood(rice, undefined)).toBe(rice)
    expect(withEnglishFood(rice, { name: 'White rice, cooked', portions: ['240 ml'] }).portions[1].label).toBe('1 porcia')
  })
})

describe('English notes of the sources of an exercise', () => {
  const sourced = { ...ex, sources: [
    { what: 'technique', title: 'ACE Exercise Library: Chest Press (jednoručky, lavička)', url: 'https://example.org/a', licence: 'citované parafrázou' },
    { what: 'exercise', title: 'NASM Exercise Library: Pull-Up', url: 'https://example.org/b' },
  ] } as unknown as Exercise
  const dict = { titles: { 'ACE Exercise Library: Chest Press (jednoručky, lavička)': 'ACE Exercise Library: Chest Press (dumbbells, bench)' }, licences: { 'citované parafrázou': 'cited by paraphrase' } }
  it('replace the Slovak notes of a title and of a licence, and keep the link and everything else', () => {
    const en = withEnglishSources(sourced, dict)
    expect(en.sources[0]).toEqual({ what: 'technique', title: 'ACE Exercise Library: Chest Press (dumbbells, bench)', url: 'https://example.org/a', licence: 'cited by paraphrase' })
  })
  it('a title that is English already, and a source without a licence, stay as they are', () => {
    const en = withEnglishSources(sourced, dict)
    expect(en.sources[1]).toEqual({ what: 'exercise', title: 'NASM Exercise Library: Pull-Up', url: 'https://example.org/b' })
    expect(withEnglishSources(sourced, undefined)).toBe(sourced)
  })
})
