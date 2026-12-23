// Logged food: entries, meals, my meals, repeating, the day flag, own foods, the last amount and the precise undo of every write.
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setLang } from '../core/i18n'
import type { FoodRef, SavedMeal } from '../core/nutrition/types'
import { db, getSetting, setSetting } from './db'
import {
  addEntries, addSavedMealToMeal, deleteCustomFood, deleteEntry, deleteMeal, deleteSavedMeal, lastAmount, logSavedMeal, renameSavedMeal, repeatDay, repeatMeal,
  restoreCustomFood, restoreEntry, restoreMeal, restoreSavedMeal, saveCustomFood, saveMealAs, setDayIncomplete, undoLog, undoSaveMealAs, updateEntry, updateMeal,
} from './foodLogRepo'
import { answerLighterMode } from './targetRepo'

/** `saveMealAs` where only the saved meal matters. */
const saveAs = async (mealId: string, name: string): Promise<SavedMeal> => (await saveMealAs(mealId, name)).saved

beforeEach(async () => { await db.delete(); await db.open() })

const rice: FoodRef = { source: 'usda', id: 'ryza' }
const quick = (name: string, kcal: number | null, protein: number) => ({ kind: 'quick' as const, snapshot: { name, kcal, protein }, estimated: true })
const food = (grams: number, kcal: number | null = 130) => ({ kind: 'food' as const, ref: rice, amount: { grams }, snapshot: { name: 'Ryža', kcal, protein: 3 }, estimated: false })

describe('addEntries', () => {
  it('without a meal id creates the meal header and the entries share its id and date', async () => {
    const r = await addEntries({ date: '2026-12-20', time: '12:15', items: [food(200), quick('Polievka', 150, 5)] })
    expect(r.entryIds).toHaveLength(2)
    const meal = await db.meals.get(r.mealId)
    expect(meal).toMatchObject({ date: '2026-12-20', time: '12:15' })
    const rows = await db.foodEntries.toArray()
    expect(rows).toHaveLength(2)
    for (const e of rows) expect(e).toMatchObject({ mealId: r.mealId, date: '2026-12-20' })
    expect(rows.map((e) => e.id).sort()).toEqual([...r.entryIds].sort())
  })
  it('with a meal id adds to the existing meal and does not create another', async () => {
    const first = await addEntries({ date: '2026-12-20', time: '12:15', items: [food(200)] })
    const second = await addEntries({ date: '2026-12-20', time: '12:15', mealId: first.mealId, items: [quick('Jogurt', 90, 8)] })
    expect(second.mealId).toBe(first.mealId)
    expect(await db.meals.count()).toBe(1)
    expect(await db.foodEntries.where('mealId').equals(first.mealId).count()).toBe(2)
  })
  it('keeps an unknown energy as null (never 0) and copies the snapshot', async () => {
    const r = await addEntries({ date: '2026-12-20', time: '08:00', items: [food(100, null)] })
    const e = await db.foodEntries.get(r.entryIds[0])
    expect(e?.snapshot.kcal).toBeNull()
    expect(e).toMatchObject({ kind: 'food', ref: rice, amount: { grams: 100 }, estimated: false })
  })
  it('stores the saved meal link and servings on the new meal', async () => {
    const r = await addEntries({ date: '2026-12-20', time: '08:00', items: [food(100)], savedMealId: 's1', servings: 2 })
    expect(await db.meals.get(r.mealId)).toMatchObject({ savedMealId: 's1', servings: 2 })
  })
})

describe('updateEntry', () => {
  it('replaces the snapshot and the amount', async () => {
    const r = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200, 260)] })
    await updateEntry(r.entryIds[0], { amount: { grams: 100 }, snapshot: { name: 'Ryža', kcal: 130, protein: 1.5 } })
    expect(await db.foodEntries.get(r.entryIds[0])).toMatchObject({ amount: { grams: 100 }, snapshot: { kcal: 130, protein: 1.5 } })
  })
  it('without an amount in the patch keeps the old amount', async () => {
    const r = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200, 260)] })
    await updateEntry(r.entryIds[0], { snapshot: { name: 'Ryža', kcal: 300, protein: 6 } })
    expect(await db.foodEntries.get(r.entryIds[0])).toMatchObject({ amount: { grams: 200 }, snapshot: { kcal: 300 } })
  })
})

describe('deleting entries', () => {
  it('deleting the last entry removes the meal header, and restoreEntry brings both back', async () => {
    const r = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200)] })
    const del = await deleteEntry(r.entryIds[0])
    expect(del.mealRemoved).toBe(true)
    expect(await db.meals.count()).toBe(0)
    expect(await db.foodEntries.count()).toBe(0)
    await restoreEntry(del.entry, del.meal)
    expect(await db.meals.get(r.mealId)).toEqual(del.meal)
    expect(await db.foodEntries.get(r.entryIds[0])).toEqual(del.entry)
  })
  it('a meal with two entries keeps its header when one entry is deleted', async () => {
    const r = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200), quick('Polievka', 150, 5)] })
    const del = await deleteEntry(r.entryIds[0])
    expect(del.mealRemoved).toBe(false)
    expect(await db.meals.count()).toBe(1)
    await restoreEntry(del.entry, del.meal)
    expect(await db.meals.count()).toBe(1)
    expect(await db.foodEntries.count()).toBe(2)
  })
})

describe('updateMeal', () => {
  it('a new date moves the entries too', async () => {
    const r = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200), quick('Polievka', 150, 5)] })
    await updateMeal(r.mealId, { date: '2026-12-19' })
    expect((await db.meals.get(r.mealId))?.date).toBe('2026-12-19')
    expect((await db.foodEntries.toArray()).map((e) => e.date)).toEqual(['2026-12-19', '2026-12-19'])
  })
  it('changes the time and sets or removes the manual name', async () => {
    const r = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200)] })
    await updateMeal(r.mealId, { time: '13:05', label: 'Obed u mamy' })
    expect(await db.meals.get(r.mealId)).toMatchObject({ time: '13:05', label: 'Obed u mamy' })
    await updateMeal(r.mealId, { label: null })
    expect((await db.meals.get(r.mealId))?.label).toBeUndefined()
    expect((await db.meals.get(r.mealId))?.time).toBe('13:05')
  })
})

describe('deleteMeal and restoreMeal', () => {
  it('deletes the header and all entries and restores them', async () => {
    const r = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200), quick('Polievka', 150, 5)] })
    const del = await deleteMeal(r.mealId)
    expect(del.entries).toHaveLength(2)
    expect(await db.meals.count()).toBe(0)
    expect(await db.foodEntries.count()).toBe(0)
    await restoreMeal(del.meal, del.entries)
    expect(await db.meals.get(r.mealId)).toEqual(del.meal)
    expect(await db.foodEntries.count()).toBe(2)
  })
})

const savedMeal = (over: Partial<SavedMeal> = {}): SavedMeal => ({
  id: 'sm1', name: 'Kura s ryžou', useCount: 0, lastUsedAt: null, hours: Array.from({ length: 24 }, () => 0), updatedAt: '2026-12-01T00:00:00.000Z',
  items: [
    { ref: rice, amount: { grams: 200, portionLabel: '1 šálka', portionCount: 1 }, snapshot: { name: 'Ryža', kcal: 400, protein: 30.5, carbs: 80, fat: 2 } },
    { snapshot: { name: 'Omáčka', kcal: null, protein: 1 } },
  ],
  ...over,
})

describe('logSavedMeal', () => {
  it('multiplies the values by the servings, counts the use and keeps an unknown energy null', async () => {
    await db.savedMeals.put(savedMeal())
    const { mealId } = await logSavedMeal('sm1', '2026-12-20', '12:15', 2)
    expect(await db.meals.get(mealId)).toMatchObject({ date: '2026-12-20', time: '12:15', savedMealId: 'sm1', servings: 2 })
    const rows = (await db.foodEntries.where('mealId').equals(mealId).toArray()).sort((a, b) => a.snapshot.name.localeCompare(b.snapshot.name, 'sk'))
    expect(rows).toHaveLength(2)
    const rice2 = rows.find((r) => r.snapshot.name === 'Ryža')
    expect(rice2?.snapshot).toMatchObject({ kcal: 800, protein: 61, carbs: 160, fat: 4 })
    expect(rice2?.amount).toEqual({ grams: 400, portionLabel: '1 šálka', portionCount: 2 })
    expect(rice2?.date).toBe('2026-12-20')
    expect(rows.find((r) => r.snapshot.name === 'Omáčka')?.snapshot).toMatchObject({ kcal: null, protein: 2 })
    const s = await db.savedMeals.get('sm1')
    expect(s?.useCount).toBe(1)
    expect(s?.hours[12]).toBe(1)
    expect(s?.hours.reduce((a, b) => a + b, 0)).toBe(1)
    expect(s?.lastUsedAt).toBeTruthy()
  })
  it('one serving copies the values unchanged', async () => {
    await db.savedMeals.put(savedMeal())
    const { mealId } = await logSavedMeal('sm1', '2026-12-20', '07:30')
    const e = (await db.foodEntries.where('mealId').equals(mealId).toArray()).find((r) => r.snapshot.name === 'Ryža')
    expect(e?.snapshot).toMatchObject({ kcal: 400, protein: 30.5 })
    expect((await db.savedMeals.get('sm1'))?.hours[7]).toBe(1)
  })
  it('a later change of the saved meal does not change the logged entries', async () => {
    await db.savedMeals.put(savedMeal())
    const { mealId } = await logSavedMeal('sm1', '2026-12-20', '12:15')
    await db.savedMeals.put(savedMeal({ items: [{ snapshot: { name: 'Iné', kcal: 1, protein: 1 } }] }))
    expect((await db.foodEntries.where('mealId').equals(mealId).toArray()).map((e) => e.snapshot.name).sort()).toEqual(['Omáčka', 'Ryža'])
  })
})

describe('saveMealAs', () => {
  it('overwrites a saved meal with the same normalized name and keeps its id, use count and hours', async () => {
    const a = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200)] })
    const first = await saveAs(a.mealId, 'Obed')
    expect(first).toMatchObject({ name: 'Obed', useCount: 0, lastUsedAt: null })
    expect(first.items).toHaveLength(1)
    expect(first.hours).toHaveLength(24)
    await db.savedMeals.put({ ...first, useCount: 5, hours: first.hours.map((_, h) => (h === 12 ? 5 : 0)) })
    const b = await addEntries({ date: '2026-12-21', time: '12:00', items: [food(100), quick('Jogurt', 90, 8)] })
    const second = await saveAs(b.mealId, ' obed ')
    expect(await db.savedMeals.count()).toBe(1)
    expect(second.id).toBe(first.id)
    expect(second.useCount).toBe(5)
    expect(second.hours[12]).toBe(5)
    expect(second.items).toHaveLength(2)
    expect(second.items[0]).toEqual({ ref: rice, amount: { grams: 100 }, snapshot: { name: 'Ryža', kcal: 130, protein: 3 } })
  })
  it('a different name makes another saved meal', async () => {
    const a = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200)] })
    await saveAs(a.mealId, 'Obed')
    await saveAs(a.mealId, 'Večera')
    expect(await db.savedMeals.count()).toBe(2)
  })
})

describe('saved meals', () => {
  it('rename and delete', async () => {
    await db.savedMeals.put(savedMeal())
    await renameSavedMeal('sm1', '  Nový názov ')
    expect((await db.savedMeals.get('sm1'))?.name).toBe('Nový názov')
    await deleteSavedMeal('sm1')
    expect(await db.savedMeals.count()).toBe(0)
  })
})

describe('repeating', () => {
  it('repeatDay copies every meal with new ids and the same times, the source day stays', async () => {
    await addEntries({ date: '2026-12-19', time: '08:00', items: [quick('Ovsená kaša', 400, 20), food(100)] })
    await addEntries({ date: '2026-12-19', time: '19:00', items: [quick('Večera', 700, 40)] })
    await addEntries({ date: '2026-12-18', time: '12:00', items: [quick('Iný deň', 100, 1)] })
    const { mealIds: ids } = await repeatDay('2026-12-19', '2026-12-20')
    expect(ids).toHaveLength(2)
    const meals = await db.meals.where('date').equals('2026-12-20').toArray()
    expect(meals.map((m) => m.time).sort()).toEqual(['08:00', '19:00'])
    expect(meals.map((m) => m.id).sort()).toEqual([...ids].sort())
    const copied = await db.foodEntries.where('date').equals('2026-12-20').toArray()
    expect(copied).toHaveLength(3)
    for (const e of copied) expect(ids).toContain(e.mealId)
    const src = await db.foodEntries.where('date').equals('2026-12-19').toArray()
    expect(src).toHaveLength(3)
    expect(new Set([...src, ...copied].map((e) => e.id)).size).toBe(6)
    expect(await db.meals.where('date').equals('2026-12-19').count()).toBe(2)
    expect(copied.find((e) => e.snapshot.name === 'Večera')?.snapshot).toEqual({ name: 'Večera', kcal: 700, protein: 40 })
  })
  it('repeatDay of an empty day creates nothing', async () => {
    expect(await repeatDay('2026-12-19', '2026-12-20')).toEqual({ mealIds: [], undo: { entryIds: [], mealIds: [] } })
  })
  it('repeatMeal copies one meal to a day and a time', async () => {
    const r = await addEntries({ date: '2026-12-19', time: '12:00', items: [food(200), quick('Polievka', null, 5)] })
    const { mealId } = await repeatMeal(r.mealId, '2026-12-20', '13:30')
    expect(mealId).not.toBe(r.mealId)
    expect(await db.meals.get(mealId)).toMatchObject({ date: '2026-12-20', time: '13:30' })
    const rows = await db.foodEntries.where('mealId').equals(mealId).toArray()
    expect(rows).toHaveLength(2)
    expect(rows.find((e) => e.snapshot.name === 'Polievka')?.snapshot.kcal).toBeNull()
    expect(await db.foodEntries.where('mealId').equals(r.mealId).count()).toBe(2)
  })
})

describe('setDayIncomplete', () => {
  it('creates and changes the row of the day', async () => {
    await setDayIncomplete('2026-12-20', true)
    expect(await db.nutritionDays.get('2026-12-20')).toMatchObject({ date: '2026-12-20', incomplete: true })
    await setDayIncomplete('2026-12-20', false)
    expect((await db.nutritionDays.get('2026-12-20'))?.incomplete).toBe(false)
    expect(await db.nutritionDays.count()).toBe(1)
  })
})

describe('custom foods', () => {
  const f = { nameSk: 'Môj jogurt', per100g: { kcal: 60, protein: 10, carbs: 4, fat: 0.4 }, portions: [{ labelSk: '1 pohár', grams: 150 }] }
  it('creates a food with an id, origin custom and no favorite', async () => {
    const c = await saveCustomFood(f)
    expect(c).toMatchObject({ nameSk: 'Môj jogurt', origin: 'custom', favorite: false })
    expect(c.id).toBeTruthy()
    expect(await db.customFoods.get(c.id)).toEqual(c)
  })
  it('saving with an existing id updates it and keeps the favorite flag', async () => {
    const c = await saveCustomFood(f)
    await db.customFoods.put({ ...c, favorite: true })
    const u = await saveCustomFood({ ...f, id: c.id, nameSk: 'Jogurt 2' })
    expect(u).toMatchObject({ id: c.id, nameSk: 'Jogurt 2', favorite: true })
    expect(await db.customFoods.count()).toBe(1)
  })
  it('deleting a food leaves the entries that used it untouched', async () => {
    const c = await saveCustomFood(f)
    const r = await addEntries({ date: '2026-12-20', time: '12:00', items: [{ kind: 'food', ref: { source: 'custom', id: c.id }, amount: { grams: 150 }, snapshot: { name: c.nameSk, kcal: 90, protein: 15 }, estimated: false }] })
    await deleteCustomFood(c.id)
    expect(await db.customFoods.count()).toBe(0)
    expect((await db.foodEntries.get(r.entryIds[0]))?.snapshot.name).toBe('Môj jogurt')
  })
})

describe('lastAmount', () => {
  const within = { today: '2026-12-20', days: 365 }
  it('is the amount of the newest entry of that food', async () => {
    await addEntries({ date: '2026-12-18', time: '12:00', items: [food(100)] })
    await addEntries({ date: '2026-12-20', time: '12:00', items: [food(250)] })
    await addEntries({ date: '2026-12-19', time: '12:00', items: [food(150)] })
    expect(await lastAmount(rice, within)).toEqual({ grams: 250 })
  })
  it('is null for a food that was never logged and ignores other foods and quick estimates', async () => {
    await addEntries({ date: '2026-12-20', time: '12:00', items: [quick('Obed', 500, 30), { ...food(100), ref: { source: 'usda', id: 'iné' } }] })
    expect(await lastAmount(rice, within)).toBeNull()
  })
  it('looks back at most the given days (365 before today included), through the date index', async () => {
    await addEntries({ date: '2025-12-19', time: '12:00', items: [food(80)] })
    expect(await lastAmount(rice, within)).toBeNull()
    await addEntries({ date: '2025-12-20', time: '12:00', items: [food(90)] })
    expect(await lastAmount(rice, within)).toEqual({ grams: 90 })
  })
})

describe('fix round 1', () => {
  const names = async (mealId: string) => (await db.foodEntries.where('mealId').equals(mealId).toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((e) => e.snapshot.name)
  const three = () => savedMeal({ items: [
    { snapshot: { name: 'A', kcal: 100, protein: 12.34 } },
    { ref: rice, amount: { grams: 200, portionLabel: '1 šálka', portionCount: 1 }, snapshot: { name: 'B', kcal: 400, protein: 30, carbs: 80 } },
    { snapshot: { name: 'C', kcal: null, protein: 2 } },
  ] })

  it('saveMealAs of a meal logged with servings 2 stores the values of one serving, and logging again gives the originals', async () => {
    await db.savedMeals.put(three())
    const { mealId } = await logSavedMeal('sm1', '2026-12-20', '12:00', 2)
    const saved = await saveAs(mealId, 'Kura s ryžou')
    expect(saved.id).toBe('sm1')
    expect(saved.items.slice(1).map((i) => i.snapshot)).toEqual(three().items.slice(1).map((i) => i.snapshot))
    expect(saved.items[1].amount).toEqual({ grams: 200, portionLabel: '1 šálka', portionCount: 1 })
    const again = await logSavedMeal('sm1', '2026-12-21', '12:00')
    const b = (await db.foodEntries.where('mealId').equals(again.mealId).toArray()).find((e) => e.snapshot.name === 'B')
    expect(b?.snapshot).toMatchObject({ kcal: 400, protein: 30, carbs: 80 })
  })
  it('logSavedMeal with one serving copies the items unchanged', async () => {
    await db.savedMeals.put(three())
    const { mealId } = await logSavedMeal('sm1', '2026-12-20', '12:00', 1)
    expect((await db.foodEntries.where('mealId').equals(mealId).toArray()).find((e) => e.snapshot.name === 'A')?.snapshot.protein).toBe(12.34)
  })
  it('logSavedMeal rejects servings of zero or less', async () => {
    await db.savedMeals.put(three())
    await expect(logSavedMeal('sm1', '2026-12-20', '12:00', 0)).rejects.toThrow()
    await expect(logSavedMeal('sm1', '2026-12-20', '12:00', -1)).rejects.toThrow()
  })
  it('the order of the items is kept by logSavedMeal, saveMealAs, repeatMeal and repeatDay', async () => {
    await db.savedMeals.put(three())
    const { mealId } = await logSavedMeal('sm1', '2026-12-20', '12:00')
    expect(await names(mealId)).toEqual(['A', 'B', 'C'])
    const s = await saveAs(mealId, 'Nové')
    expect(s.items.map((i) => i.snapshot.name)).toEqual(['A', 'B', 'C'])
    const r = await repeatMeal(mealId, '2026-12-21', '12:00')
    expect(await names(r.mealId)).toEqual(['A', 'B', 'C'])
    const { mealIds: [d] } = await repeatDay('2026-12-21', '2026-12-22')
    expect(await names(d)).toEqual(['A', 'B', 'C'])
  })
  it('repeatMeal keeps the label and the saved meal link', async () => {
    const r = await addEntries({ date: '2026-12-19', time: '12:00', items: [food(100)], savedMealId: 's1' })
    await updateMeal(r.mealId, { label: 'U mamy' })
    const c = await repeatMeal(r.mealId, '2026-12-20', '12:00')
    expect(await db.meals.get(c.mealId)).toMatchObject({ label: 'U mamy', savedMealId: 's1' })
  })
  it('saveMealAs links the source meal to the saved meal (servings 1 when it had none)', async () => {
    const r = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(100)] })
    const s = await saveAs(r.mealId, 'Obed')
    expect(await db.meals.get(r.mealId)).toMatchObject({ savedMealId: s.id, servings: 1 })
  })
  it('renameSavedMeal throws when another saved meal has the name; renaming to its own name works', async () => {
    await db.savedMeals.bulkPut([savedMeal(), savedMeal({ id: 'sm2', name: 'Obed' })])
    await expect(renameSavedMeal('sm2', ' kura S RYZOU ')).rejects.toThrow('Jedlo s týmto názvom už máš.')
    await renameSavedMeal('sm2', 'OBED')
    expect((await db.savedMeals.get('sm2'))?.name).toBe('OBED')
  })
  it('empty names are rejected', async () => {
    await db.savedMeals.put(savedMeal())
    const r = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(100)] })
    await expect(saveAs(r.mealId, '   ')).rejects.toThrow()
    await expect(renameSavedMeal('sm1', '  ')).rejects.toThrow()
  })
  it('repeatDay onto the same day throws', async () => {
    await expect(repeatDay('2026-12-20', '2026-12-20')).rejects.toThrow()
  })
  it('deleting an unknown entry or meal rejects', async () => {
    await expect(deleteEntry('nope')).rejects.toThrow()
    await expect(deleteMeal('nope')).rejects.toThrow()
  })
  it('lastAmount picks the newest date and, within one date, the newest createdAt', async () => {
    await addEntries({ date: '2026-12-20', time: '08:00', items: [food(100)] })
    const late = await addEntries({ date: '2026-12-20', time: '19:00', items: [food(300)] })
    await addEntries({ date: '2026-12-19', time: '19:00', items: [food(999)] })
    await db.foodEntries.update(late.entryIds[0], { createdAt: '2099-01-01T00:00:00.000Z' })
    expect(await lastAmount(rice, { today: '2026-12-20', days: 365 })).toEqual({ grams: 300 })
  })
})

describe('undo of the settings and meal sheet writes (N2 task 6)', () => {
  it('undoSaveMealAs deletes a new saved meal and gives the meal its previous link back', async () => {
    const a = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200), quick('Jogurt', 90, 8)] })
    const { saved, undo } = await saveMealAs(a.mealId, 'Obed')
    expect(undo).toEqual({ savedId: saved.id, overwritten: null, meal: { id: a.mealId, savedMealId: undefined, servings: undefined } })
    expect((await db.meals.get(a.mealId))?.savedMealId).toBe(saved.id)
    await undoSaveMealAs(undo)
    expect(await db.savedMeals.count()).toBe(0)
    const m = await db.meals.get(a.mealId)
    expect(m?.savedMealId).toBeUndefined()
    expect(m?.servings).toBeUndefined()
  })
  it('undoSaveMealAs of an overwrite brings the old items back and keeps the meal link it had', async () => {
    const a = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200)] })
    const first = await saveAs(a.mealId, 'Obed')
    const b = await addEntries({ date: '2026-12-21', time: '12:00', items: [food(100), quick('Jogurt', 90, 8)] })
    const { undo } = await saveMealAs(b.mealId, 'obed')
    expect((await db.savedMeals.get(first.id))?.items).toHaveLength(2)
    await undoSaveMealAs(undo)
    expect(await db.savedMeals.get(first.id)).toEqual(first)
    expect((await db.meals.get(b.mealId))?.savedMealId).toBeUndefined()
    expect((await db.meals.get(a.mealId))?.savedMealId).toBe(first.id)
  })
  it('a meal deleted before the undo is not created again', async () => {
    const a = await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200)] })
    const { undo } = await saveMealAs(a.mealId, 'Obed')
    await deleteMeal(a.mealId)
    await undoSaveMealAs(undo)
    expect(await db.meals.count()).toBe(0)
    expect(await db.savedMeals.count()).toBe(0)
  })
  it('restoreSavedMeal and restoreCustomFood put the deleted rows back unchanged', async () => {
    const s = savedMeal()
    await db.savedMeals.put(s)
    await deleteSavedMeal(s.id)
    await restoreSavedMeal(s)
    expect(await db.savedMeals.get(s.id)).toEqual(s)
    const c = await saveCustomFood({ nameSk: 'Môj jogurt', per100g: { kcal: 60, protein: 10, carbs: 4, fat: 0.4 }, portions: [] })
    await saveCustomFood({ ...c, nameSk: 'Iný názov' })
    await restoreCustomFood(c)
    expect(await db.customFoods.get(c.id)).toEqual(c)
    await deleteCustomFood(c.id)
    await restoreCustomFood(c)
    expect(await db.customFoods.count()).toBe(1)
  })
  it('answerLighterMode sets the mode and remembers the offer, the logged data stays', async () => {
    await addEntries({ date: '2026-12-20', time: '12:00', items: [food(200)] })
    await answerLighterMode('weight_only')
    expect(await getSetting('nutritionMode')).toBe('weight_only')
    expect(await getSetting('lighterModeOfferedAt')).toBeTruthy()
    expect(await db.foodEntries.count()).toBe(1)
    await setSetting('lighterModeOfferedAt', null)
    await answerLighterMode('full')
    expect(await getSetting('nutritionMode')).toBe('full')
    expect(await getSetting('lighterModeOfferedAt')).toBeTruthy()
  })
})

describe('precise undo of logging (N2 fix round)', () => {
  const entriesOf = async (mealId: string) => (await db.foodEntries.where('mealId').equals(mealId).toArray()).map((e) => e.snapshot.name).sort()

  it('logSavedMeal returns its entries and the saved meal before the write; undoLog removes the meal and restores the counters', async () => {
    const before = savedMeal({ useCount: 3, lastUsedAt: '2026-12-01T08:00:00.000Z', hours: Array.from({ length: 24 }, (_, h) => (h === 8 ? 3 : 0)) })
    await db.savedMeals.put(before)
    const res = await logSavedMeal('sm1', '2026-12-20', '12:15', 2)
    expect(res.undo.entryIds).toHaveLength(2)
    expect(res.undo.mealIds).toEqual([res.mealId])
    expect(res.undo.savedBefore).toEqual(before)
    expect((await db.savedMeals.get('sm1'))?.useCount).toBe(4)
    const removed = await undoLog(res.undo)
    expect(removed).toEqual([res.mealId])
    expect(await db.meals.count()).toBe(0)
    expect(await db.foodEntries.count()).toBe(0)
    const after = await db.savedMeals.get('sm1')
    expect(after).toMatchObject({ useCount: 3, lastUsedAt: '2026-12-01T08:00:00.000Z', hours: before.hours })
  })
  it('an item added to the logged meal inside the undo window stays, and the meal loses the saved meal link', async () => {
    await db.savedMeals.put(savedMeal())
    const res = await logSavedMeal('sm1', '2026-12-20', '12:15')
    await addEntries({ date: '2026-12-20', time: '12:15', mealId: res.mealId, items: [quick('Jogurt', 90, 8)] })
    expect(await undoLog(res.undo)).toEqual([])
    expect(await entriesOf(res.mealId)).toEqual(['Jogurt'])
    const meal = await db.meals.get(res.mealId)
    expect(meal).toBeDefined()
    expect(meal?.savedMealId).toBeUndefined()
    expect(meal?.servings).toBeUndefined()
  })
  it('the undo keeps a rename made meanwhile and does not bring back a saved meal deleted meanwhile', async () => {
    await db.savedMeals.put(savedMeal())
    const res = await logSavedMeal('sm1', '2026-12-20', '12:15')
    await renameSavedMeal('sm1', 'Premenované')
    await undoLog(res.undo)
    expect(await db.savedMeals.get('sm1')).toMatchObject({ name: 'Premenované', useCount: 0, lastUsedAt: null })
    const again = await logSavedMeal('sm1', '2026-12-21', '12:15')
    await deleteSavedMeal('sm1')
    await undoLog(again.undo)
    expect(await db.savedMeals.get('sm1')).toBeUndefined()
  })
  it('undoLog of entries already deleted does nothing and does not throw', async () => {
    await db.savedMeals.put(savedMeal())
    const res = await logSavedMeal('sm1', '2026-12-20', '12:15')
    await deleteMeal(res.mealId)
    await expect(undoLog(res.undo)).resolves.toEqual([])
  })
  it('repeatMeal: the undo removes only the copied entries; a copy with an added item stays without the link', async () => {
    const src = await addEntries({ date: '2026-12-19', time: '12:00', items: [food(200), quick('Polievka', 150, 5)], savedMealId: 's1', servings: 1 })
    const a = await repeatMeal(src.mealId, '2026-12-20', '13:00')
    expect(a.undo).toMatchObject({ mealIds: [a.mealId] })
    expect(a.undo.entryIds).toHaveLength(2)
    expect(await undoLog(a.undo)).toEqual([a.mealId])
    expect(await db.meals.get(a.mealId)).toBeUndefined()
    const b = await repeatMeal(src.mealId, '2026-12-20', '13:00')
    await addEntries({ date: '2026-12-20', time: '13:00', mealId: b.mealId, items: [quick('Jablko', 50, 0)] })
    await undoLog(b.undo)
    expect(await entriesOf(b.mealId)).toEqual(['Jablko'])
    expect((await db.meals.get(b.mealId))?.savedMealId).toBeUndefined()
    expect(await entriesOf(src.mealId)).toEqual(['Polievka', 'Ryža']) // the source stays
  })
  it('repeatDay: the undo removes the copies and keeps an item added to one of them', async () => {
    await addEntries({ date: '2026-12-19', time: '08:00', items: [quick('Kaša', 400, 20)] })
    await addEntries({ date: '2026-12-19', time: '19:00', items: [quick('Večera', 700, 40)] })
    const res = await repeatDay('2026-12-19', '2026-12-20')
    expect(res.undo.mealIds).toEqual(res.mealIds)
    expect(res.undo.entryIds).toHaveLength(2)
    const evening = (await db.meals.where('date').equals('2026-12-20').toArray()).find((m) => m.time === '19:00')
    await addEntries({ date: '2026-12-20', time: '19:00', mealId: evening?.id, items: [quick('Čaj', 0, 0)] })
    await undoLog(res.undo)
    expect((await db.meals.where('date').equals('2026-12-20').toArray()).map((m) => m.time)).toEqual(['19:00'])
    expect((await db.foodEntries.where('date').equals('2026-12-20').toArray()).map((e) => e.snapshot.name)).toEqual(['Čaj'])
    expect(await db.foodEntries.where('date').equals('2026-12-19').count()).toBe(2)
  })
})

describe('addSavedMealToMeal', () => {
  it('adds the items times the servings into the meal, with the meal date, and counts the use at the meal time', async () => {
    await db.savedMeals.put(savedMeal())
    const m = await addEntries({ date: '2026-12-19', time: '19:40', items: [quick('Polievka', 150, 5)] })
    const res = await addSavedMealToMeal('sm1', m.mealId, 2)
    expect(res.mealId).toBe(m.mealId)
    expect(await db.meals.count()).toBe(1)
    const rows = await db.foodEntries.where('mealId').equals(m.mealId).toArray()
    expect(rows).toHaveLength(3)
    for (const e of rows) expect(e.date).toBe('2026-12-19')
    expect(rows.find((e) => e.snapshot.name === 'Ryža')?.snapshot).toMatchObject({ kcal: 800, protein: 61 })
    expect(rows.find((e) => e.snapshot.name === 'Ryža')?.amount).toEqual({ grams: 400, portionLabel: '1 šálka', portionCount: 2 })
    expect(rows.find((e) => e.snapshot.name === 'Omáčka')?.snapshot.kcal).toBeNull()
    const s = await db.savedMeals.get('sm1')
    expect(s?.useCount).toBe(1)
    expect(s?.hours[19]).toBe(1)
    expect(s?.lastUsedAt).toBeTruthy()
    // the meal holds other items too: its header does not become a copy of the saved meal
    expect((await db.meals.get(m.mealId))?.savedMealId).toBeUndefined()
    expect(res.undo).toMatchObject({ mealIds: [], savedBefore: savedMeal() })
    expect(res.undo.entryIds).toHaveLength(2)
  })
  it('undoLog removes only the added items and restores the counters', async () => {
    await db.savedMeals.put(savedMeal())
    const m = await addEntries({ date: '2026-12-20', time: '12:00', items: [quick('Polievka', 150, 5)] })
    const res = await addSavedMealToMeal('sm1', m.mealId)
    expect(await undoLog(res.undo)).toEqual([])
    expect(await entriesOf(m.mealId)).toEqual(['Polievka'])
    expect(await db.savedMeals.get('sm1')).toMatchObject({ useCount: 0, lastUsedAt: null })
  })
  it('the meal header goes when the undo leaves it empty (its own items were deleted meanwhile)', async () => {
    await db.savedMeals.put(savedMeal())
    const m = await addEntries({ date: '2026-12-20', time: '12:00', items: [quick('Polievka', 150, 5)] })
    const res = await addSavedMealToMeal('sm1', m.mealId)
    await deleteEntry(m.entryIds[0])
    expect(await undoLog(res.undo)).toEqual([m.mealId])
    expect(await db.meals.count()).toBe(0)
  })
  it('rejects an unknown saved meal or meal with the code not_found, and servings of zero', async () => {
    await db.savedMeals.put(savedMeal())
    const m = await addEntries({ date: '2026-12-20', time: '12:00', items: [quick('Polievka', 150, 5)] })
    await expect(addSavedMealToMeal('nope', m.mealId)).rejects.toMatchObject({ code: 'not_found' })
    await expect(addSavedMealToMeal('sm1', 'nope')).rejects.toMatchObject({ code: 'not_found' })
    await expect(addSavedMealToMeal('sm1', m.mealId, 0)).rejects.toThrow()
    expect((await db.savedMeals.get('sm1'))?.useCount).toBe(0)
  })
  const entriesOf = async (mealId: string) => (await db.foodEntries.where('mealId').equals(mealId).toArray()).map((e) => e.snapshot.name).sort()
})

describe('codes of the repository errors and meal labels', () => {
  it('unknown rows reject with the code not_found, a taken name with duplicate_name', async () => {
    await expect(deleteEntry('nope')).rejects.toMatchObject({ code: 'not_found' })
    await expect(deleteMeal('nope')).rejects.toMatchObject({ code: 'not_found' })
    await expect(addEntries({ date: '2026-12-20', time: '12:00', mealId: 'nope', items: [quick('x', 1, 1)] })).rejects.toMatchObject({ code: 'not_found' })
    await expect(logSavedMeal('nope', '2026-12-20', '12:00')).rejects.toMatchObject({ code: 'not_found' })
    await expect(repeatMeal('nope', '2026-12-20', '12:00')).rejects.toMatchObject({ code: 'not_found' })
    await expect(saveAs('nope', 'Obed')).rejects.toMatchObject({ code: 'not_found' })
    await db.savedMeals.bulkPut([savedMeal(), savedMeal({ id: 'sm2', name: 'Obed' })])
    await expect(renameSavedMeal('sm2', 'Kura s ryžou')).rejects.toMatchObject({ code: 'duplicate_name', message: 'Jedlo s týmto názvom už máš.' })
  })
  it('a new meal can start with a manual label (addEntries and logSavedMeal)', async () => {
    const a = await addEntries({ date: '2026-12-20', time: '18:40', items: [quick('Tvaroh', 150, 20)], label: 'Po tréningu' })
    expect((await db.meals.get(a.mealId))?.label).toBe('Po tréningu')
    // an existing meal keeps its own name
    await addEntries({ date: '2026-12-20', time: '18:40', mealId: a.mealId, items: [quick('Banán', 90, 1)], label: 'Iné' })
    expect((await db.meals.get(a.mealId))?.label).toBe('Po tréningu')
    await db.savedMeals.put(savedMeal())
    const b = await logSavedMeal('sm1', '2026-12-20', '18:45', 1, 'Po tréningu')
    expect((await db.meals.get(b.mealId))?.label).toBe('Po tréningu')
    const c = await logSavedMeal('sm1', '2026-12-20', '18:45')
    expect((await db.meals.get(c.mealId))?.label).toBeUndefined()
  })
})

describe('messages in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  it('a name that is already taken', async () => {
    const meal = (id: string, name: string) => ({ id, name, items: [], useCount: 0, lastUsedAt: null, hours: Array.from({ length: 24 }, () => 0), updatedAt: '' })
    await db.savedMeals.bulkPut([meal('en1', 'Chicken'), meal('en2', 'Rice')])
    await expect(renameSavedMeal('en2', 'chicken')).rejects.toThrow('You already have a meal with this name.')
  })
})
