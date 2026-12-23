// Daily targets (the target valid on a day) and the settings the screens write as actions (safety answers, seen intro cards and hints).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setLang } from '../core/i18n'
import { latestTarget } from '../core/nutrition/targets'
import type { NutritionTarget } from '../core/nutrition/types'
import { todayStr } from '../core/text'
import { db, getSetting, setSetting } from './db'
import { listTargets, markHintSeen, markIntroSeen, saveSafetyAnswers, saveTarget, undoTarget } from './targetRepo'

type TargetInput = Parameters<typeof saveTarget>[0]
const input = (kcal: number, over: Partial<TargetInput> = {}): TargetInput => ({
  goal: 'gain', ratePctPerWeek: 0.3, proteinGPerKg: 2, kcal, proteinG: 190, fatG: 97, carbsG: 467, fiberG: 25,
  basis: { bmr: 2063, tdee: 3197, factor: 1.1, activityLevel: 'default', weightKg: 95 }, reason: 'initial', ...over,
})
/** The target valid on a day as the screens read it: the latest one of all targets (`listTargets`), on or before the day. */
const targetOn = async (date = todayStr()): Promise<NutritionTarget | null> => latestTarget(await listTargets(), date)

beforeEach(async () => { await db.delete(); await db.open() })

describe('nutrition targets', () => {
  it('two targets of the same day (after a merge import): the newest updatedAt wins', async () => {
    const a = await saveTarget(input(3500), '2026-12-20')
    await db.nutritionTargets.put({ ...a, id: 'other', kcal: 3600, updatedAt: '2099-01-01T00:00:00.000Z' })
    expect((await targetOn('2026-12-21'))?.kcal).toBe(3600)
    expect((await listTargets()).map((t) => t.kcal)).toEqual([3500, 3600])
    await db.nutritionTargets.put({ ...a, id: 'other', kcal: 3600, updatedAt: '2000-01-01T00:00:00.000Z' })
    expect((await targetOn('2026-12-21'))?.kcal).toBe(3500)
  })
  it('latestTarget ignores targets that start later', () => {
    const t = (validFrom: string, kcal: number) => ({ ...input(kcal), id: validFrom, validFrom, createdAt: '', updatedAt: '' }) as NutritionTarget
    expect(latestTarget([t('2026-12-25', 3000), t('2026-12-10', 3500)], '2026-12-20')?.kcal).toBe(3500)
    expect(latestTarget([t('2026-12-25', 3000)], '2026-12-20')).toBeNull()
  })
  it('the target of a day is the last target that started on or before the day', async () => {
    const a = await saveTarget(input(3500), '2026-12-01')
    const b = await saveTarget(input(3700), '2026-12-15')
    expect(await targetOn('2026-11-30')).toBeNull()
    expect((await targetOn('2026-12-14'))?.id).toBe(a.id)
    expect((await targetOn('2026-12-15'))?.id).toBe(b.id)
    expect((await targetOn('2027-02-01'))?.id).toBe(b.id)
  })
  it('the target of today, before and after the first target', async () => {
    expect(await targetOn()).toBeNull()
    await saveTarget(input(3500))
    expect((await targetOn())?.kcal).toBe(3500)
  })
  it('listTargets is ascending by validFrom', async () => {
    await saveTarget(input(3700), '2026-12-15')
    await saveTarget(input(3500), '2026-12-01')
    expect((await listTargets()).map((t) => t.validFrom)).toEqual(['2026-12-01', '2026-12-15'])
  })
  it('a second target for the same day replaces the first one (same id and createdAt, new numbers)', async () => {
    const first = await saveTarget(input(3500), '2026-12-20')
    const second = await saveTarget(input(3650, { reason: 'manual' }), '2026-12-20')
    const rows = await listTargets()
    expect(rows).toHaveLength(1)
    expect(second.id).toBe(first.id)
    expect(second.createdAt).toBe(first.createdAt)
    expect(rows[0]).toMatchObject({ id: first.id, kcal: 3650, reason: 'manual', validFrom: '2026-12-20' })
  })
  it('the stored target has the given numbers and timestamps', async () => {
    const t: NutritionTarget = await saveTarget(input(3500), '2026-12-20')
    expect(t).toMatchObject({ validFrom: '2026-12-20', kcal: 3500, goal: 'gain', proteinG: 190 })
    expect(t.createdAt).toBeTruthy()
    expect(t.updatedAt).toBeTruthy()
    expect(await db.nutritionTargets.get(t.id)).toEqual(t)
  })
})

describe('settings of the nutrition module', () => {
  it('start with the defaults', async () => {
    expect(await getSetting('nutritionEnabled')).toBe(true)
    expect(await getSetting('hideCalories')).toBe(false)
    expect(await getSetting('hideWeight')).toBe(false)
    expect(await getSetting('nutritionSafety')).toBeNull()
    expect(await getSetting('nutritionIntroSeen')).toEqual([])
    expect(await getSetting('nutritionPromoDismissed')).toBe(false)
    expect(await getSetting('nutritionFirstStepsHidden')).toBe(false)
  })
  it('safety answers are stored with a time of the answer', async () => {
    await saveSafetyAnswers({ pregnancy: true, edHistory: false })
    const a = await getSetting('nutritionSafety')
    expect(a).toMatchObject({ pregnancy: true, edHistory: false })
    expect(a?.answeredAt).toBeTruthy()
  })
  it('an eating disorder history hides the calories', async () => {
    await saveSafetyAnswers({ pregnancy: false, edHistory: true })
    expect(await getSetting('hideCalories')).toBe(true)
  })
  it('answers without an eating disorder history do not change the calories setting', async () => {
    await saveSafetyAnswers({ pregnancy: false, edHistory: false })
    expect(await getSetting('hideCalories')).toBe(false)
    await setSetting('hideCalories', true) // the person hid the calories on their own
    await saveSafetyAnswers({ pregnancy: false, edHistory: false })
    expect(await getSetting('hideCalories')).toBe(true)
  })
  it('the offer to hide the weight applies only with an eating disorder history', async () => {
    await saveSafetyAnswers({ pregnancy: false, edHistory: false }, { hideWeight: true })
    expect(await getSetting('hideWeight')).toBe(false)
    await saveSafetyAnswers({ pregnancy: false, edHistory: true }, { hideWeight: true })
    expect(await getSetting('hideWeight')).toBe(true)
  })
  it('markIntroSeen keeps the union of the ids', async () => {
    await markIntroSeen(['goal'])
    await markIntroSeen(['weight', 'goal'])
    expect(await getSetting('nutritionIntroSeen')).toEqual(['goal', 'weight'])
  })
})

describe('settings added in N2', () => {
  it('start with the defaults', async () => {
    expect(await getSetting('nutritionMode')).toBe('full')
    expect(await getSetting('lighterModeOfferedAt')).toBeNull()
    expect(await getSetting('nutritionHintsSeen')).toEqual([])
  })
  it('markHintSeen stores each hint once', async () => {
    await markHintSeen('amount')
    await markHintSeen('amount')
    await markHintSeen('quick')
    expect(await getSetting('nutritionHintsSeen')).toEqual(['amount', 'quick'])
  })
})

describe('messages in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  it('an undo of a target that changed meanwhile', async () => {
    const written = await saveTarget(input(3500), '2026-12-20')
    await expect(undoTarget({ written: { ...written, updatedAt: 'earlier' }, previous: null })).rejects.toThrow('The target has changed again in the meantime, so it stays.')
  })
})
