// Built-in food data (USDA and Open Food Facts). Loaded lazily, so it stays out of the main bundle, and converted once.
import { fromBuiltIn, type BuiltInFood, type FoodItem } from '../core/nutrition/foods'

let cache: Promise<FoodItem[]> | null = null

/** All built-in foods in one list; the two source files are never merged, only converted one by one. */
export function loadFoods(): Promise<FoodItem[]> {
  cache ??= Promise.all([import('@data/foods.usda.json'), import('@data/foods.off.json')])
    .then(([u, o]) => [
      ...(u.default as unknown as { foods: BuiltInFood[] }).foods.map((f) => fromBuiltIn(f, 'usda')),
      ...(o.default as unknown as { foods: BuiltInFood[] }).foods.map((f) => fromBuiltIn(f, 'off')),
    ])
    .catch((e) => { cache = null; throw e }) // a failed load (offline) can be retried
  return cache
}
