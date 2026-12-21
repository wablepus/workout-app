// Foods as the app sees them: built-in records (USDA, Open Food Facts) and the person's own foods in one shape, search and snapshots.
import { fmtNum, matchesWords, norm } from '../text'
import type { CustomFood, FoodAmount, FoodRef, FoodSnapshot } from './types'

export type FoodState = 'raw' | 'cooked' | 'prepared' | 'as_sold' | 'dry'
export interface FoodItem {
  ref: FoodRef
  name: string
  aliases: string[]
  category?: string
  state?: FoodState
  unit: 'g' | 'ml'
  /** values per 100 g (or 100 ml); carbs without fibre; null = unknown */
  per100: { kcal: number; protein: number; carbs: number | null; fat: number; fiber: number | null }
  portions: { label: string; grams: number }[]
}

/** Shape of one record of data/foods.usda.json and data/foods.off.json (only the fields the app reads). */
export interface BuiltInFood {
  id: string
  nameSk: string
  category: string
  state: FoodState
  aliasesSk: string[]
  per100: 'g' | 'ml'
  per100g: { kcal: number; protein: number; carbs: number | null; fat: number; fiber: number | null }
  portions: { labelSk: string; grams: number }[]
}

/** USDA carbs include fibre (subtracted when the fibre is known); Open Food Facts carbs (EU label) already exclude it. */
export function fromBuiltIn(raw: BuiltInFood, source: 'usda' | 'off'): FoodItem {
  const { carbs, fiber } = raw.per100g
  const net = source === 'usda' && carbs != null && fiber != null ? Math.max(0, carbs - fiber) : carbs
  return {
    ref: { source, id: raw.id },
    name: raw.nameSk,
    aliases: raw.aliasesSk,
    category: raw.category,
    state: raw.state,
    unit: raw.per100,
    per100: { kcal: raw.per100g.kcal, protein: raw.per100g.protein, carbs: net, fat: raw.per100g.fat, fiber },
    portions: raw.portions.map((p) => ({ label: p.labelSk, grams: p.grams })),
  }
}

export function fromCustom(c: CustomFood): FoodItem {
  const p = c.per100g
  return {
    ref: { source: 'custom', id: c.id },
    name: c.nameSk,
    aliases: [],
    unit: 'g',
    per100: { kcal: p.kcal, protein: p.protein, carbs: p.carbs, fat: p.fat, fiber: p.fiber ?? null },
    portions: c.portions.map((x) => ({ label: x.labelSk, grams: x.grams })),
  }
}

export const STATE_LABEL: Record<FoodState, string | null> = { raw: 'surové', cooked: 'tepelne upravené', dry: 'v suchom stave', prepared: 'hotové jedlo', as_sold: null }

export const refKey = (r: FoodRef): string => `${r.source}:${r.id}`

/** The name of a quick estimate logged without a name. */
export const QUICK_NAME = 'Rýchly odhad'

const WORD_START = /[^a-z0-9]+/

/** 0 = the name starts with the first query word, 1 = a word of the name does, 2 = match in the name only, 3 = match only with the aliases; null = no match. */
function rank(item: FoodItem, query: string): number | null {
  const first = norm(query).split(/\s+/).filter(Boolean)[0]
  const name = norm(item.name)
  if (matchesWords(item.name, query)) {
    if (name.startsWith(first)) return 0
    if (name.split(WORD_START).some((w) => w.startsWith(first))) return 1
    return 2
  }
  return matchesWords([item.name, ...item.aliases].join(' '), query) ? 3 : null
}

/** Foods whose name (or alias) contains every word of the query, best matches first; an empty query finds nothing. */
export function searchFoods(items: FoodItem[], query: string, limit = 30): FoodItem[] {
  if (!norm(query)) return []
  const hits: { item: FoodItem; rank: number }[] = []
  for (const item of items) {
    const r = rank(item, query)
    if (r != null) hits.push({ item, rank: r })
  }
  hits.sort((a, b) => a.rank - b.rank
    || Number(b.item.ref.source === 'custom') - Number(a.item.ref.source === 'custom')
    || a.item.name.length - b.item.name.length
    || a.item.name.localeCompare(b.item.name, 'sk'))
  return hits.slice(0, limit).map((h) => h.item)
}

const r1 = (n: number): number => Math.round(n * 10) / 10

/** The values of an amount copied into the entry, so a later change of the food does not change past days. Unknown values are left out. */
export function snapshotOf(item: FoodItem, grams: number): FoodSnapshot {
  const f = grams / 100
  const s: FoodSnapshot = { name: item.name, kcal: Math.round(item.per100.kcal * f), protein: r1(item.per100.protein * f) }
  if (item.per100.carbs != null) s.carbs = r1(item.per100.carbs * f)
  s.fat = r1(item.per100.fat * f)
  if (item.per100.fiber != null) s.fiber = r1(item.per100.fiber * f)
  return s
}

const AMOUNT_IN_LABEL = /\d+(?:[.,]\d+)?\s*(g|ml)\b/

/** A portion label that already says its amount ("1 balenie (250 g)", "pohár 250 ml"); such a label is not followed by the grams again. */
export const labelHasAmount = (label: string): boolean => AMOUNT_IN_LABEL.test(label)

/** The text of a portion choice: "1 ks (120 g)", or the label alone when it already says its amount ("1 balenie (250 g)"). */
export const portionText = (p: { label: string; grams: number }, unit: 'g' | 'ml'): string =>
  labelHasAmount(p.label) ? p.label : `${p.label} (${fmtNum(p.grams)} ${unit})`

/**
 * "250 g", "330 ml", "1 ks (120 g)", "2 × 1 ks (240 g)"; a label that says its amount: "1 balenie (250 g)" and
 * "2 × 1 balenie (250 g), spolu 500 g". Empty text when there is no amount.
 */
export function amountText(a: FoodAmount | undefined, unit: 'g' | 'ml'): string {
  if (a?.grams == null) return ''
  const total = `${fmtNum(a.grams)} ${unit}`
  if (!a.portionLabel || !a.portionCount) return total
  const one = a.portionCount === 1
  if (labelHasAmount(a.portionLabel)) return one ? a.portionLabel : `${fmtNum(a.portionCount)} × ${a.portionLabel}, spolu ${total}`
  return one ? `${a.portionLabel} (${total})` : `${fmtNum(a.portionCount)} × ${a.portionLabel} (${total})`
}

/**
 * A food rebuilt from the values an entry carries (per 100 g = value / grams × 100), so its amount can be changed when the food itself
 * is gone (a deleted own food) or cannot be loaded (offline). The portion of the entry is kept. Null without grams or a known energy.
 */
export function itemFromEntry(e: { ref?: FoodRef; amount?: FoodAmount; snapshot: FoodSnapshot }): FoodItem | null {
  const a = e.amount
  const g = a?.grams
  const s = e.snapshot
  if (!e.ref || g == null || !(g > 0) || s.kcal == null) return null
  // not rounded: the same amount gives back exactly the values of the entry
  const per = (v: number): number => (v * 100) / g
  return {
    ref: e.ref,
    name: s.name,
    aliases: [],
    unit: a?.unit ?? 'g',
    per100: { kcal: per(s.kcal), protein: per(s.protein), carbs: s.carbs != null ? per(s.carbs) : null, fat: per(s.fat ?? 0), fiber: s.fiber != null ? per(s.fiber) : null },
    portions: a?.portionLabel && a.portionCount ? [{ label: a.portionLabel, grams: r1(g / a.portionCount) }] : [],
  }
}

/** A snapshot times a factor (servings): kcal rounded to whole numbers, the rest to one decimal; an unknown energy stays null. */
export function scaleSnapshot(s: FoodSnapshot, factor: number): FoodSnapshot {
  const out: FoodSnapshot = { name: s.name, kcal: s.kcal == null ? null : Math.round(s.kcal * factor), protein: r1(s.protein * factor) }
  if (s.carbs != null) out.carbs = r1(s.carbs * factor)
  if (s.fat != null) out.fat = r1(s.fat * factor)
  if (s.fiber != null) out.fiber = r1(s.fiber * factor)
  return out
}

/** An amount times a factor (servings); grams and the portion count are multiplied, the label stays. */
export function scaleAmount(a: FoodAmount | undefined, factor: number): FoodAmount | undefined {
  if (!a) return a
  const out: FoodAmount = { ...a }
  if (a.grams != null) out.grams = r1(a.grams * factor)
  if (a.portionCount != null) out.portionCount = r1(a.portionCount * factor)
  return out
}
