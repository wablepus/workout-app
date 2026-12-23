// Suggested items for the add sheet: my meals, foods and named quick estimates, ordered by how often, when and how recently they were used;
// and what of them still fits the rest of the day (R07).
import { locale } from '../i18n'
import { daysBetween, norm, todayStr } from '../text'
import { refKey } from './foods'
import type { Remaining } from './intake'
import { hourOf } from './mealContext'
import type { FoodAmount, FoodEntry, FoodRef, FoodSnapshot, Meal, NutritionRules, SavedMeal, SuggestRules } from './types'

export type Suggestion =
  | { kind: 'saved'; key: string; meal: SavedMeal; score: number }
  | { kind: 'food'; key: string; ref: FoodRef; snapshot: FoodSnapshot; amount: FoodAmount; uses: number; score: number }
  | { kind: 'quick'; key: string; snapshot: FoodSnapshot; uses: number; score: number }

/** Distance of two hours around the clock (23 and 0 are 1 apart). */
const hourDistance = (a: number, b: number): number => { const d = Math.abs(a - b); return Math.min(d, 24 - d) }

/** `hours`: how many uses fall on each hour; `lastDays`: days since the last use (null = never used). */
function score(uses: number, hours: number[], lastDays: number | null, hour: number, rules: SuggestRules): number {
  if (uses <= 0) return 0
  const total = hours.reduce((s, x) => s + x, 0)
  const inWindow = hours.reduce((s, x, h) => s + (hourDistance(h, hour) <= rules.hourWindow ? x : 0), 0)
  const share = total > 0 ? inWindow / total : 0
  const bonus = lastDays == null ? 0 : [...rules.recency].sort((a, b) => a.days - b.days).find((r) => lastDays <= r.days)?.bonus ?? 0
  return Math.log2(1 + uses) + rules.hourWeight * share + bonus
}

interface Group { snapshot: FoodSnapshot; ref?: FoodRef; amount?: FoodAmount; uses: number; hours: number[]; newest: string; lastDays: number }

export function suggestForNow(i: { savedMeals: SavedMeal[]; entries: FoodEntry[]; meals: Meal[]; hour: number; today: string; rules: SuggestRules }): Suggestion[] {
  const out: Suggestion[] = i.savedMeals.map((m) => ({
    kind: 'saved', key: `saved:${m.id}`, meal: m,
    score: score(m.useCount, m.hours, m.lastUsedAt ? daysBetween(todayStr(new Date(m.lastUsedAt)), i.today) : null, i.hour, i.rules),
  }))

  const savedIds = new Set(i.savedMeals.map((m) => m.id))
  const mealById = new Map(i.meals.map((m) => [m.id, m]))
  const groups = new Map<string, Group & { kind: 'food' | 'quick' }>()
  for (const e of i.entries) {
    const meal = mealById.get(e.mealId)
    if (meal?.savedMealId && savedIds.has(meal.savedMealId)) continue // represented by the saved meal (a deleted one no longer represents it)
    const lastDays = daysBetween(e.date, i.today)
    if (lastDays > i.rules.recentDays) continue
    let key: string
    if (e.kind === 'food' && e.ref) key = `food:${refKey(e.ref)}`
    else if (e.kind === 'quick' && norm(e.snapshot.name)) key = `quick:${norm(e.snapshot.name)}`
    else continue
    const order = `${e.date} ${meal?.time ?? ''} ${e.createdAt}`
    let g = groups.get(key)
    if (!g) { g = { kind: e.kind, snapshot: e.snapshot, ref: e.ref, amount: e.amount, uses: 0, hours: Array.from({ length: 24 }, () => 0), newest: '', lastDays }; groups.set(key, g) }
    g.uses++
    if (meal) g.hours[hourOf(meal.time)]++
    g.lastDays = Math.min(g.lastDays, lastDays)
    if (order >= g.newest) { g.newest = order; g.snapshot = e.snapshot; g.ref = e.ref; g.amount = e.amount }
  }
  for (const [key, g] of groups) {
    const s = score(g.uses, g.hours, g.lastDays, i.hour, i.rules)
    if (g.kind === 'food' && g.ref) out.push({ kind: 'food', key, ref: g.ref, snapshot: g.snapshot, amount: g.amount ?? {}, uses: g.uses, score: s })
    else out.push({ kind: 'quick', key, snapshot: g.snapshot, uses: g.uses, score: s })
  }

  const name = (s: Suggestion): string => (s.kind === 'saved' ? s.meal.name : s.snapshot.name)
  out.sort((a, b) => b.score - a.score || Number(b.kind === 'saved') - Number(a.kind === 'saved') || name(a).localeCompare(name(b), locale()))
  return out.slice(0, i.rules.limit)
}

/** Energy and protein of a suggestion: a saved meal is the sum of its items (one serving); energy is null when any item has none. */
function valuesOf(s: Suggestion): { kcal: number | null; protein: number; uses: number } {
  if (s.kind !== 'saved') return { kcal: s.snapshot.kcal, protein: s.snapshot.protein, uses: s.uses }
  const known = s.meal.items.every((it) => it.snapshot.kcal != null)
  return { kcal: known ? s.meal.items.reduce((a, it) => a + (it.snapshot.kcal ?? 0), 0) : null, protein: s.meal.items.reduce((a, it) => a + it.snapshot.protein, 0), uses: s.meal.useCount }
}

/**
 * "What still fits" (R07, docs/02 section 8): the suggestions (the output of suggestForNow without its limit) scored by the
 * protein they cover of what remains, minus the energy they overshoot, plus a small bonus for frequent items. Items without a known
 * energy, or overshooting the remaining energy by more than overshootPct, are left out. Nothing when the energy of the day is
 * unknown or nothing remains. The returned items carry the new score.
 */
export function whatFits(i: { candidates: Suggestion[]; remaining: Remaining; rules: NutritionRules['fits'] }): Suggestion[] {
  const dB = i.remaining.protein, dE = i.remaining.kcal
  if (dE == null || dE <= 0 || dB <= 0) return []
  const out: Suggestion[] = []
  for (const s of i.candidates) {
    const v = valuesOf(s)
    if (v.kcal == null || (v.kcal - dE) * 100 > i.rules.overshootPct * dE) continue
    const score = Math.min(v.protein, dB) / dB - Math.max(0, v.kcal - dE) / dE + i.rules.frequentBonus * Math.min(1, v.uses / i.rules.frequentUses)
    out.push({ ...s, score })
  }
  return out.sort((a, b) => b.score - a.score).slice(0, i.rules.max)
}
