// Database operations of the logged food (design doc 13, section 6.5): entries, meals, my meals (saved meals), repeating a day or a
// meal, the day flag, own foods and the last amount of a food. Every write that touches more than one table runs in one transaction.
import { scaleAmount, scaleSnapshot } from '../core/nutrition/foods'
import { hourOf } from '../core/nutrition/mealContext'
import type { CustomFood, FoodAmount, FoodEntry, FoodRef, FoodSnapshot, Meal, SavedMeal } from '../core/nutrition/types'
import { tr } from '../core/i18n'
import { addDays, norm, uid } from '../core/text'
import { db } from './db'

const nowIso = (): string => new Date().toISOString()
/** Entries created together get createdAt 1 ms apart, so their order (createdAt) is the order they were added in. */
const stamp = (now: string, k: number): string => new Date(Date.parse(now) + k).toISOString()
const without = <T extends object>(o: T, ...keys: (keyof T)[]): T => { const c = { ...o }; for (const k of keys) delete c[k]; return c }

/** An error the screens turn into a Slovak sentence (`errorText`): a row deleted meanwhile, or a name that is already taken. */
export class RepoError extends Error {
  readonly code: 'not_found' | 'duplicate_name'
  constructor(code: 'not_found' | 'duplicate_name', message: string) {
    super(message)
    this.code = code
    this.name = 'RepoError'
  }
}
const notFound = (what: string, id: string): RepoError => new RepoError('not_found', `${what} ${id} does not exist`)

export interface NewEntry { kind: 'quick' | 'food'; ref?: FoodRef; amount?: FoodAmount; snapshot: FoodSnapshot; estimated: boolean }

/**
 * What a logging write created, for "Späť" (`undoLog`): its entries, the meal headers it created and, for a saved meal,
 * the saved meal as it was before the write (its use counters go back).
 */
export interface LogUndo { entryIds: string[]; mealIds: string[]; savedBefore?: SavedMeal }

function entryRow(n: NewEntry, date: string, mealId: string, now: string, k = 0): FoodEntry {
  const row: FoodEntry = { id: uid(), date, mealId, kind: n.kind, snapshot: n.snapshot, estimated: n.estimated, createdAt: stamp(now, k), updatedAt: now }
  if (n.ref) row.ref = n.ref
  if (n.amount) row.amount = n.amount
  return row
}

/**
 * Adds entries to a meal; without `mealId` the meal header is created first, with the manual `label` when given
 * (an existing meal keeps its own date and name).
 */
export async function addEntries(i: { date: string; time: string; mealId?: string; items: NewEntry[]; savedMealId?: string; servings?: number; label?: string }): Promise<{ mealId: string; entryIds: string[] }> {
  return db.transaction('rw', db.meals, db.foodEntries, async () => {
    const now = nowIso()
    let meal = i.mealId ? await db.meals.get(i.mealId) : undefined
    if (i.mealId && !meal) throw notFound('Meal', i.mealId)
    if (!meal) {
      meal = { id: uid(), date: i.date, time: i.time, updatedAt: now }
      if (i.label) meal.label = i.label
      if (i.savedMealId) meal.savedMealId = i.savedMealId
      if (i.servings != null) meal.servings = i.servings
      await db.meals.put(meal)
    }
    const rows = i.items.map((n, k) => entryRow(n, meal.date, meal.id, now, k))
    await db.foodEntries.bulkPut(rows)
    return { mealId: meal.id, entryIds: rows.map((r) => r.id) }
  })
}

/** Changes the values (and the amount) of an entry. */
export async function updateEntry(id: string, patch: { amount?: FoodAmount; snapshot: FoodSnapshot }): Promise<void> {
  await db.transaction('rw', db.foodEntries, async () => {
    const e = await db.foodEntries.get(id)
    if (!e) return
    await db.foodEntries.put({ ...e, snapshot: patch.snapshot, ...(patch.amount ? { amount: patch.amount } : {}), updatedAt: nowIso() })
  })
}

/** Deletes an entry; the meal header goes with its last entry. Rejects for an unknown id. The result is what `restoreEntry` needs for "Späť". */
export async function deleteEntry(id: string): Promise<{ entry: FoodEntry; meal: Meal; mealRemoved: boolean }> {
  return db.transaction('rw', db.meals, db.foodEntries, async () => {
    const entry = await db.foodEntries.get(id)
    if (!entry) throw notFound('Entry', id)
    const meal = await db.meals.get(entry.mealId)
    if (!meal) throw notFound('Meal', entry.mealId)
    await db.foodEntries.delete(id)
    const mealRemoved = (await db.foodEntries.where('mealId').equals(meal.id).count()) === 0
    if (mealRemoved) await db.meals.delete(meal.id)
    return { entry, meal, mealRemoved }
  })
}

/** Undo of `deleteEntry`: puts the entry back and the meal header when it is gone. */
export async function restoreEntry(entry: FoodEntry, meal: Meal): Promise<void> {
  await db.transaction('rw', db.meals, db.foodEntries, async () => {
    if (!(await db.meals.get(meal.id))) await db.meals.put(meal)
    await db.foodEntries.put(entry)
  })
}

/** Changes the time, the manual name (`null` removes it) or the day of a meal; a new day moves its entries too. */
export async function updateMeal(id: string, patch: { time?: string; label?: string | null; date?: string }): Promise<void> {
  await db.transaction('rw', db.meals, db.foodEntries, async () => {
    const m = await db.meals.get(id)
    if (!m) return
    const now = nowIso()
    let next: Meal = { ...m, updatedAt: now }
    if (patch.time != null) next.time = patch.time
    if (patch.label === null) next = without(next, 'label')
    else if (patch.label !== undefined) next.label = patch.label
    if (patch.date != null) {
      next.date = patch.date
      const entries = await db.foodEntries.where('mealId').equals(id).toArray()
      await db.foodEntries.bulkPut(entries.map((e) => ({ ...e, date: patch.date as string, updatedAt: now })))
    }
    await db.meals.put(next)
  })
}

/** Deletes a meal with all its entries. Rejects for an unknown id. The result is what `restoreMeal` needs for "Späť". */
export async function deleteMeal(id: string): Promise<{ meal: Meal; entries: FoodEntry[] }> {
  return db.transaction('rw', db.meals, db.foodEntries, async () => {
    const meal = await db.meals.get(id)
    if (!meal) throw notFound('Meal', id)
    const entries = await db.foodEntries.where('mealId').equals(id).toArray()
    await db.foodEntries.bulkDelete(entries.map((e) => e.id))
    await db.meals.delete(id)
    return { meal, entries }
  })
}

export async function restoreMeal(meal: Meal, entries: FoodEntry[]): Promise<void> {
  await db.transaction('rw', db.meals, db.foodEntries, async () => {
    await db.meals.put(meal)
    await db.foodEntries.bulkPut(entries)
  })
}

/** The items of a saved meal as new entries: values times the servings (one serving copies them unchanged). */
const savedItems = (saved: SavedMeal, servings: number): NewEntry[] => saved.items.map((it) => ({
  kind: it.ref ? 'food' : 'quick', ref: it.ref, estimated: !it.ref,
  amount: servings === 1 ? it.amount : scaleAmount(it.amount, servings), snapshot: servings === 1 ? it.snapshot : scaleSnapshot(it.snapshot, servings),
}))

/** The saved meal after one more use at a time "HH:MM": the use count, the last use and the hour of the use. */
function usedAt(saved: SavedMeal, time: string, now: string): SavedMeal {
  const hours = Array.from({ length: 24 }, (_, h) => saved.hours[h] ?? 0)
  hours[hourOf(time)]++
  return { ...saved, useCount: saved.useCount + 1, lastUsedAt: now, hours, updatedAt: now }
}

/**
 * Logs a saved meal as its own meal (with the manual `label` when given): the items are copied (values times servings) so the
 * history does not change with the saved meal. `undo` is what `undoLog` needs for "Späť".
 */
export async function logSavedMeal(savedMealId: string, date: string, time: string, servings = 1, label?: string): Promise<{ mealId: string; undo: LogUndo }> {
  if (!(servings > 0)) throw new Error('servings must be greater than 0')
  return db.transaction('rw', db.meals, db.foodEntries, db.savedMeals, async () => {
    const saved = await db.savedMeals.get(savedMealId)
    if (!saved) throw notFound('Saved meal', savedMealId)
    const now = nowIso()
    const meal: Meal = { id: uid(), date, time, savedMealId, servings, updatedAt: now }
    if (label) meal.label = label
    const rows = savedItems(saved, servings).map((n, k) => entryRow(n, date, meal.id, now, k))
    await db.meals.put(meal)
    await db.foodEntries.bulkPut(rows)
    await db.savedMeals.put(usedAt(saved, time, now))
    return { mealId: meal.id, undo: { entryIds: rows.map((r) => r.id), mealIds: [meal.id], savedBefore: saved } }
  })
}

/**
 * Adds a saved meal INTO an existing meal (the add sheet already holds a meal): the same copies and counters as `logSavedMeal`,
 * the meal's own date and time. The meal header does not change (it holds other items too, so it is not a copy of the saved meal).
 */
export async function addSavedMealToMeal(savedMealId: string, mealId: string, servings = 1): Promise<{ mealId: string; undo: LogUndo }> {
  if (!(servings > 0)) throw new Error('servings must be greater than 0')
  return db.transaction('rw', db.meals, db.foodEntries, db.savedMeals, async () => {
    const saved = await db.savedMeals.get(savedMealId)
    if (!saved) throw notFound('Saved meal', savedMealId)
    const meal = await db.meals.get(mealId)
    if (!meal) throw notFound('Meal', mealId)
    const now = nowIso()
    const rows = savedItems(saved, servings).map((n, k) => entryRow(n, meal.date, meal.id, now, k))
    await db.foodEntries.bulkPut(rows)
    await db.savedMeals.put(usedAt(saved, meal.time, now))
    return { mealId, undo: { entryIds: rows.map((r) => r.id), mealIds: [], savedBefore: saved } }
  })
}

/**
 * Undo of a logging write (`LogUndo`): deletes only the entries it created (an item added meanwhile stays) and a meal header that is
 * left without entries. A meal the write created that keeps other entries loses its saved meal link, because the copied items that
 * made it a copy are gone. A saved meal gets its use counters back (a rename made meanwhile stays, a deleted one is not brought back).
 * Entries already gone are skipped. Returns the ids of the meal headers it removed.
 */
export async function undoLog(u: LogUndo): Promise<string[]> {
  return db.transaction('rw', db.meals, db.foodEntries, db.savedMeals, async () => {
    const now = nowIso()
    const entries = (await db.foodEntries.bulkGet(u.entryIds)).filter((e): e is FoodEntry => !!e)
    await db.foodEntries.bulkDelete(entries.map((e) => e.id))
    const removed: string[] = []
    for (const mealId of new Set([...entries.map((e) => e.mealId), ...u.mealIds])) {
      const meal = await db.meals.get(mealId)
      if (!meal) continue
      if ((await db.foodEntries.where('mealId').equals(mealId).count()) === 0) {
        await db.meals.delete(mealId)
        removed.push(mealId)
      } else if (u.mealIds.includes(mealId) && (meal.savedMealId != null || meal.servings != null)) {
        await db.meals.put({ ...without(meal, 'savedMealId', 'servings'), updatedAt: now })
      }
    }
    const before = u.savedBefore
    const saved = before ? await db.savedMeals.get(before.id) : undefined
    if (before && saved) await db.savedMeals.put({ ...saved, useCount: before.useCount, lastUsedAt: before.lastUsedAt, hours: before.hours, updatedAt: now })
    return removed
  })
}

/** What `saveMealAs` changed, for "Späť": the saved meal it overwrote (null = it made a new one) and the previous link of the meal. */
export interface SaveMealAsUndo { savedId: string; overwritten: SavedMeal | null; meal: Pick<Meal, 'id' | 'savedMealId' | 'servings'> }

/**
 * Saves a meal as "my meal"; a saved meal with the same normalized name is overwritten (keeps its id, use count and hours).
 * A saved meal holds ONE serving: a meal logged with servings above 1 is divided back. The source meal is linked to the saved meal.
 * Returns the saved meal and what `undoSaveMealAs` needs.
 */
export async function saveMealAs(mealId: string, name: string): Promise<{ saved: SavedMeal; undo: SaveMealAsUndo }> {
  const clean = name.trim()
  if (!clean) throw new Error('A saved meal needs a name')
  return db.transaction('rw', db.meals, db.foodEntries, db.savedMeals, async () => {
    const meal = await db.meals.get(mealId)
    if (!meal) throw notFound('Meal', mealId)
    const k = meal.servings && meal.servings > 1 ? 1 / meal.servings : 1
    const entries = (await db.foodEntries.where('mealId').equals(mealId).toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    const items = entries.map((e) => { const it: SavedMeal['items'][number] = { snapshot: k === 1 ? e.snapshot : scaleSnapshot(e.snapshot, k) }; if (e.ref) it.ref = e.ref; const a = k === 1 ? e.amount : scaleAmount(e.amount, k); if (a) it.amount = a; return it })
    const existing = (await db.savedMeals.toArray()).find((s) => norm(s.name) === norm(clean))
    const row: SavedMeal = existing
      ? { ...existing, name: clean, items, updatedAt: nowIso() }
      : { id: uid(), name: clean, items, useCount: 0, lastUsedAt: null, hours: Array.from({ length: 24 }, () => 0), updatedAt: nowIso() }
    await db.savedMeals.put(row)
    await db.meals.put({ ...meal, savedMealId: row.id, servings: meal.servings ?? 1, updatedAt: nowIso() })
    return { saved: row, undo: { savedId: row.id, overwritten: existing ?? null, meal: { id: meal.id, savedMealId: meal.savedMealId, servings: meal.servings } } }
  })
}

/** Undo of `saveMealAs`: an overwritten saved meal gets its items back (a new one is deleted) and the meal its previous link. */
export async function undoSaveMealAs(u: SaveMealAsUndo): Promise<void> {
  await db.transaction('rw', db.meals, db.savedMeals, async () => {
    if (u.overwritten) await db.savedMeals.put(u.overwritten)
    else await db.savedMeals.delete(u.savedId)
    const m = await db.meals.get(u.meal.id)
    if (!m) return
    const next = without(m, 'savedMealId', 'servings')
    if (u.meal.savedMealId) next.savedMealId = u.meal.savedMealId
    if (u.meal.servings != null) next.servings = u.meal.servings
    await db.meals.put({ ...next, updatedAt: nowIso() })
  })
}

/** Renames a saved meal; throws the message shown to the person when another saved meal already has that name. */
export async function renameSavedMeal(id: string, name: string): Promise<void> {
  const clean = name.trim()
  if (!clean) throw new Error('A saved meal needs a name')
  await db.transaction('rw', db.savedMeals, async () => {
    const s = await db.savedMeals.get(id)
    if ((await db.savedMeals.toArray()).some((o) => o.id !== id && norm(o.name) === norm(clean))) throw new RepoError('duplicate_name', tr('Jedlo s týmto názvom už máš.', 'You already have a meal with this name.'))
    if (s) await db.savedMeals.put({ ...s, name: clean, updatedAt: nowIso() })
  })
}

export const deleteSavedMeal = (id: string): Promise<void> => db.savedMeals.delete(id)

/** Undo of `deleteSavedMeal` (the row as it was before the delete). */
export const restoreSavedMeal = async (s: SavedMeal): Promise<void> => { await db.savedMeals.put(s) }

/** Copies meals (same time, label and saved meal link, new ids) with their entries to another day; returns what it created. */
async function copyMeals(meals: Meal[], to: string, time?: string): Promise<LogUndo> {
  const now = nowIso()
  const newMeals: Meal[] = [], rows: FoodEntry[] = []
  let k = 0
  for (const m of meals) {
    const copy: Meal = { ...m, id: uid(), date: to, time: time ?? m.time, updatedAt: now }
    newMeals.push(copy)
    for (const e of (await db.foodEntries.where('mealId').equals(m.id).toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) rows.push({ ...e, id: uid(), mealId: copy.id, date: to, createdAt: stamp(now, k++), updatedAt: now })
  }
  await db.meals.bulkPut(newMeals)
  await db.foodEntries.bulkPut(rows)
  return { entryIds: rows.map((r) => r.id), mealIds: newMeals.map((m) => m.id) }
}

/** Repeats a whole day on another day; returns the new meal ids and what `undoLog` needs for "Späť". */
export async function repeatDay(from: string, to: string): Promise<{ mealIds: string[]; undo: LogUndo }> {
  if (from === to) throw new Error('Cannot repeat a day onto itself')
  return db.transaction('rw', db.meals, db.foodEntries, async () => {
    const undo = await copyMeals((await db.meals.where('date').equals(from).toArray()).sort((a, b) => a.time.localeCompare(b.time)), to)
    return { mealIds: undo.mealIds, undo }
  })
}

/** Logs a meal of another day again (a copy at a day and a time); `undo` is what `undoLog` needs for "Späť". */
export async function repeatMeal(mealId: string, date: string, time: string): Promise<{ mealId: string; undo: LogUndo }> {
  return db.transaction('rw', db.meals, db.foodEntries, async () => {
    const m = await db.meals.get(mealId)
    if (!m) throw notFound('Meal', mealId)
    const undo = await copyMeals([m], date, time)
    return { mealId: undo.mealIds[0], undo }
  })
}

/** Marks a day as logged only roughly (it stays out of the averages). */
export async function setDayIncomplete(date: string, incomplete: boolean): Promise<void> {
  await db.transaction('rw', db.nutritionDays, async () => {
    const d = await db.nutritionDays.get(date)
    await db.nutritionDays.put({ ...d, date, incomplete, updatedAt: nowIso() })
  })
}

/** Creates a food of the person, or updates the one with the given id (its favorite flag and origin stay). */
export async function saveCustomFood(f: Omit<CustomFood, 'id' | 'updatedAt' | 'favorite' | 'origin'> & { id?: string }): Promise<CustomFood> {
  return db.transaction('rw', db.customFoods, async () => {
    const existing = f.id ? await db.customFoods.get(f.id) : undefined
    const row: CustomFood = { ...f, id: existing?.id ?? f.id ?? uid(), origin: existing?.origin ?? 'custom', favorite: existing?.favorite ?? false, updatedAt: nowIso() }
    await db.customFoods.put(row)
    return row
  })
}

/** Entries that used the food keep their own values, so only the food itself goes. */
export const deleteCustomFood = (id: string): Promise<void> => db.customFoods.delete(id)

/** Undo of `deleteCustomFood` or of an edit: puts the row back as it was. */
export const restoreCustomFood = async (f: CustomFood): Promise<void> => { await db.customFoods.put(f) }

/**
 * The amount of the newest entry of a food in the last `days` days up to `today` (the next entry starts from it), or null. Read
 * through the `date` index, so an old history is never scanned whole.
 */
export async function lastAmount(ref: FoodRef, within: { today: string; days: number }): Promise<FoodAmount | null> {
  const found: { entry: FoodEntry | null } = { entry: null }
  // newest date first; stops at the first entry of an older date than the match (within one date the newest createdAt wins)
  await db.foodEntries.where('date').between(addDays(within.today, -within.days), within.today, true, true).reverse().until((e) => found.entry != null && e.date !== found.entry.date).each((e) => {
    if (e.ref?.source === ref.source && e.ref.id === ref.id && e.amount && (!found.entry || e.createdAt > found.entry.createdAt)) found.entry = e
  })
  return found.entry?.amount ?? null
}
