// Built-in food data (USDA and Open Food Facts). Loaded lazily, so it stays out of the main bundle, and converted once.
// The names and portion labels are Slovak in the data; their English versions are a separate file that is loaded only when the
// interface is in English (data/i18n/foods.en.json, keyed by "source:id").
import { getLang } from '../core/i18n'
import { fromBuiltIn, type BuiltInFood, type FoodItem } from '../core/nutrition/foods'

/** The English name of a built-in food and the labels of its portions, in the order of the portions. */
export interface FoodEn { name: string; portions?: string[] }

/** The food with its English name and labels; the Slovak name stays among the aliases, so a Slovak query still finds it. */
export function withEnglishFood(item: FoodItem, en: FoodEn | undefined): FoodItem {
  if (!en) return item
  return { ...item, name: en.name, aliases: [...item.aliases, item.name], portions: item.portions.map((p, i) => ({ ...p, label: en.portions?.[i] ?? p.label })) }
}

let cache: Promise<FoodItem[]> | null = null

/** All built-in foods in one list; the two source files are never merged, only converted one by one. */
export function loadFoods(): Promise<FoodItem[]> {
  cache ??= Promise.all([import('@data/foods.usda.json'), import('@data/foods.off.json'), getLang() === 'en' ? import('@data/i18n/foods.en.json') : null])
    .then(([u, o, en]) => {
      const texts = (en?.default ?? {}) as unknown as Record<string, FoodEn>
      const conv = (f: BuiltInFood, source: 'usda' | 'off') => withEnglishFood(fromBuiltIn(f, source), texts[`${source}:${f.id}`])
      return [
        ...(u.default as unknown as { foods: BuiltInFood[] }).foods.map((f) => conv(f, 'usda')),
        ...(o.default as unknown as { foods: BuiltInFood[] }).foods.map((f) => conv(f, 'off')),
      ]
    })
    .catch((e) => { cache = null; throw e }) // a failed load (offline) can be retried
  return cache
}
