// Target calculation and safety gates (design doc 13, sections 6.2 and 6.3). Numbers are the sample table of the design doc.
import { describe, expect, it } from 'vitest'
import rulesJson from '../../../data/rules.json'
import type { Rules } from '../types'
import type { BodyInput, Goal, NutritionTarget, SafetyAnswers } from './types'
import { belowFloor, bmi, bmr, computeTarget, energyFloor, energyOrGoalChangedAt, gates, visibleTarget, visibleTargetOn, kcalRange, lastEnergyChange, latestTarget, macros, paceKgPerWeek, tdee, type TargetResult } from './targets'

const r = (rulesJson as unknown as Rules).nutrition

const S: BodyInput = { sex: 'male', ageYears: 26, heightCm: 198, activityLevel: 'default', weightKg: 95 }
const F1: BodyInput = { sex: 'female', ageYears: 30, heightCm: 165, activityLevel: 'sedentary', weightKg: 60 }
const F2: BodyInput = { sex: 'female', ageYears: 60, heightCm: 150, activityLevel: 'sedentary', weightKg: 45 }
const F3: BodyInput = { sex: 'female', ageYears: 70, heightCm: 145, activityLevel: 'sedentary', weightKg: 40 } // tdee 1113 kcal

type Ok = Extract<TargetResult, { ok: true }>
/** Narrows the result to the successful one (fails the test when the target was refused). */
function ok(res: TargetResult): Ok {
  if (!res.ok) throw new Error(`expected a target, got ${res.reason}`)
  return res
}
const target = (goal: Goal, body = S, override?: { kcal?: number; proteinGPerKg?: number }) => ok(computeTarget(body, goal, r, override))
const num = (goal: Goal, body = S) => target(goal, body).numbers

const answers = (over: Partial<SafetyAnswers> = {}): SafetyAnswers => ({ pregnancy: false, edHistory: false, answeredAt: 'x', ...over })

describe('energy expenditure', () => {
  it('Mifflin-St Jeor and the activity factor, not rounded', () => {
    expect(bmr(S, r)).toBeCloseTo(2062.5, 5)
    expect(tdee(S, r)).toBeCloseTo(3196.875, 5)
    expect(tdee(F1, r)).toBeCloseTo(1848.35, 2)
  })
  it('BMI is kilograms per square metre of height', () => {
    expect(bmi(72, 198)).toBeCloseTo(18.37, 2)
  })
})

describe('daily target for the sample profile', () => {
  it('matches the sample table of the design doc for all three goals', () => {
    expect(num('gain')).toEqual({ kcal: 3500, proteinG: 190, fatG: 97, carbsG: 467, fiberG: 25 })
    expect(num('maintain')).toEqual({ kcal: 3200, proteinG: 190, fatG: 89, carbsG: 410, fiberG: 25 })
    expect(num('lose')).toEqual({ kcal: 2700, proteinG: 209, fatG: 75, carbsG: 297, fiberG: 25 })
  })
  it('the allowed energy range per goal is rounded inwards to 50 kcal', () => {
    expect(kcalRange(S, 'gain', r)).toEqual({ min: 3200, max: 3800 })
    expect(kcalRange(S, 'maintain', r)).toEqual({ min: 2900, max: 3500 })
    expect(kcalRange(S, 'lose', r)).toEqual({ min: 2400, max: 3150 })
  })
  it('keeps the basis of the calculation', () => {
    const g = target('gain')
    expect(g.basis).toEqual({ bmr: 2063, tdee: 3197, factor: 1.1, activityLevel: 'default', weightKg: 95 })
    expect(g.proteinGPerKg).toBe(2)
    expect(g.deficitWarning).toBe(false)
    expect(g.range).toEqual({ min: 3200, max: 3800 })
  })
})

describe('manual overrides', () => {
  it('energy is rounded to 50 and clamped to the range', () => {
    expect(target('gain', S, { kcal: 3640 }).numbers.kcal).toBe(3650)
    expect(target('gain', S, { kcal: 5000 }).numbers.kcal).toBe(3800)
    expect(target('lose', S, { kcal: 2300 }).numbers.kcal).toBe(2400)
  })
  it('a deficit above the warning limit sets the warning', () => {
    expect(target('lose', S, { kcal: 2500 }).deficitWarning).toBe(true)
    expect(target('lose').deficitWarning).toBe(false)
  })
  it('protein is clamped to the range of the goal', () => {
    const t = target('gain', S, { proteinGPerKg: 2.5 })
    expect(t.numbers.proteinG).toBe(209) // 2.2 g/kg
    expect(t.proteinGPerKg).toBe(2.2)
  })
  it('the factor of a manual energy is kcal / tdee on two decimals', () => {
    expect(target('gain', S, { kcal: 3650 }).basis.factor).toBe(1.14)
  })
})

describe('other bodies and the floor', () => {
  it('a smaller woman gets a lower target and range', () => {
    expect(num('lose', F1)).toEqual({ kcal: 1550, proteinG: 132, fatG: 43, carbsG: 159, fiberG: 25 })
    expect(kcalRange(F1, 'lose', r)).toEqual({ min: 1400, max: 1800 })
  })
  it('a weight loss target below the floor is refused, maintenance is not', () => {
    expect(computeTarget(F2, 'lose', r)).toEqual({ ok: false, reason: 'below_floor' })
    expect(num('maintain', F2).kcal).toBe(1300)
  })
  it('an empty range (the floor above the allowed energy) gives no range and no target', () => {
    expect(kcalRange(F3, 'lose', r)).toBeNull()
    expect(computeTarget(F3, 'lose', r)).toEqual({ ok: false, reason: 'below_floor' })
  })
})

describe('the safety floor of design 6.3 and a stored target under it', () => {
  it('the floor is the higher of the floor of the sex and the largest allowed deficit', () => {
    expect(energyFloor(S, r)).toBeCloseTo(0.75 * 3196.875, 5) // 2397.66: the deficit limit is above 1500
    expect(energyFloor(F2, r)).toBe(1200) // a small body: the floor of the sex
  })
  it('belowFloor compares the stored energy with the floor at the current profile and weight', () => {
    expect(belowFloor({ kcal: 2350 }, S, r)).toBe(true)
    expect(belowFloor({ kcal: 2400 }, S, r)).toBe(false)
    expect(belowFloor({ kcal: 1150 }, F2, r)).toBe(true)
    expect(belowFloor({ kcal: 1200 }, F2, r)).toBe(false)
    // the same target becomes too low when the weight goes up (the expenditure and its deficit limit rise)
    expect(belowFloor({ kcal: 2400 }, { ...S, weightKg: 100 }, r)).toBe(true)
  })
})

describe('macros', () => {
  it('fat has a minimum per kilogram and carbs fill the rest', () => {
    expect(macros(2000, 2.0, 130, r)).toEqual({ kcal: 2000, proteinG: 260, fatG: 65, carbsG: 94, fiberG: 25 })
  })
  it('carbs are never negative', () => {
    expect(macros(1500, 2.7, 130, r).carbsG).toBe(0)
  })
})

describe('safety gates', () => {
  it('an incomplete profile or no weight blocks the module', () => {
    expect(gates({ sex: null, ageYears: 26, heightCm: 198 }, 95, null, r).module).toBe('profile_incomplete')
    expect(gates({ sex: 'male', ageYears: 0, heightCm: 198 }, 95, null, r).module).toBe('profile_incomplete')
    expect(gates({ sex: 'male', ageYears: 26, heightCm: 0 }, 95, null, r).module).toBe('profile_incomplete')
    expect(gates({ sex: 'male', ageYears: 26, heightCm: 198 }, null, null, r).module).toBe('profile_incomplete')
  })
  it('under 18 blocks the module', () => {
    expect(gates({ sex: 'male', ageYears: 17, heightCm: 180 }, 70, null, r).module).toBe('under18')
    expect(gates({ sex: 'male', ageYears: 18, heightCm: 180 }, 70, null, r).module).toBe('ok')
  })
  it('pregnancy blocks the module for women only', () => {
    expect(gates({ sex: 'female', ageYears: 30, heightCm: 165 }, 60, answers({ pregnancy: true }), r).module).toBe('pregnancy')
    expect(gates({ sex: 'male', ageYears: 30, heightCm: 180 }, 80, answers({ pregnancy: true }), r).module).toBe('ok')
  })
  it('a low BMI blocks weight loss', () => {
    expect(gates({ sex: 'male', ageYears: 26, heightCm: 198 }, 72, null, r)).toMatchObject({ module: 'ok', loseAllowed: false, loseBlockedBy: 'bmi' }) // BMI 18.4
    expect(gates({ sex: 'male', ageYears: 26, heightCm: 198 }, 73, null, r)).toMatchObject({ loseAllowed: true, loseBlockedBy: null })
  })
  it('an eating disorder history blocks weight loss and wins over the BMI', () => {
    expect(gates({ sex: 'male', ageYears: 26, heightCm: 198 }, 72, answers({ edHistory: true }), r).loseBlockedBy).toBe('ed')
    expect(gates({ sex: 'male', ageYears: 26, heightCm: 198 }, 95, answers({ edHistory: true }), r)).toMatchObject({ loseAllowed: false, loseBlockedBy: 'ed' })
  })
})

describe('pace and energy changes', () => {
  it('the pace in kg per week follows the goal and the weight', () => {
    expect(paceKgPerWeek('gain', 95, r)).toBeCloseTo(0.285, 5)
    expect(paceKgPerWeek('lose', 95, r)).toBeCloseTo(-0.475, 5)
    expect(paceKgPerWeek('maintain', 95, r)).toBe(0)
  })

  const t = (validFrom: string, kcal: number): NutritionTarget => ({
    id: validFrom, validFrom, goal: 'gain', ratePctPerWeek: 0.3, proteinGPerKg: 2, kcal, proteinG: 190, fatG: 97, carbsG: 467, fiberG: 25,
    basis: { bmr: 2063, tdee: 3197, factor: 1.1, activityLevel: 'default', weightKg: 95 }, reason: 'initial', createdAt: validFrom, updatedAt: validFrom,
  })
  it('lastEnergyChange is the start of the latest run of equal energy', () => {
    expect(lastEnergyChange([t('2026-11-01', 3500), t('2026-11-20', 3500), t('2026-12-10', 3700), t('2026-12-15', 3700)])).toBe('2026-12-10')
    expect(lastEnergyChange([t('2026-11-01', 3500), t('2026-11-20', 3500)])).toBe('2026-11-01')
    expect(lastEnergyChange([])).toBeNull()
  })
  it('lastEnergyChange does not depend on the order of the input', () => {
    expect(lastEnergyChange([t('2026-12-15', 3700), t('2026-11-01', 3500), t('2026-12-10', 3700)])).toBe('2026-12-10')
  })
  it('energyOrGoalChangedAt: the later of the last energy change and the start of the current goal', () => {
    const g = (validFrom: string, goal: Goal, kcal: number, over: Partial<NutritionTarget> = {}): NutritionTarget => ({ ...t(validFrom, kcal), goal, ...over })
    expect(energyOrGoalChangedAt([g('2026-10-01', 'gain', 3200), g('2026-12-01', 'maintain', 3200)])).toBe('2026-12-01') // a goal change with the same energy restarts
    expect(energyOrGoalChangedAt([g('2026-10-01', 'gain', 3500), g('2026-12-01', 'gain', 3500, { proteinG: 195 })])).toBe('2026-10-01') // protein only does not
    expect(energyOrGoalChangedAt([g('2026-10-01', 'gain', 3500), g('2026-11-01', 'maintain', 3200), g('2026-12-01', 'maintain', 3100)])).toBe('2026-12-01') // energy later than the goal
    expect(energyOrGoalChangedAt([g('2026-10-01', 'gain', 3200), g('2026-11-01', 'gain', 3300), g('2026-12-01', 'maintain', 3300)])).toBe('2026-12-01') // goal later than the energy
    expect(energyOrGoalChangedAt([g('2026-12-01', 'maintain', 3200), g('2026-10-01', 'gain', 3200)])).toBe('2026-12-01') // any order
    expect(energyOrGoalChangedAt([g('2026-10-01', 'gain', 3500)])).toBe('2026-10-01')
    expect(energyOrGoalChangedAt([])).toBeNull()
  })
})

describe('manual energy on a lose goal near the floor', () => {
  it('clamps into the range and never returns below_floor', () => {
    const range = kcalRange(F2, 'lose', r)
    expect(range).not.toBeNull()
    for (const kcal of [500, 1000, 1200, 1250, 5000]) {
      const res = computeTarget(F2, 'lose', r, { kcal })
      expect(res.ok).toBe(true)
      if (res.ok) {
        expect(res.numbers.kcal).toBeGreaterThanOrEqual(range!.min)
        expect(res.numbers.kcal).toBeLessThanOrEqual(range!.max)
      }
    }
  })
})

describe('visibleTarget', () => {
  const t = (goal: Goal): NutritionTarget => ({ ...target(goal).numbers, id: goal, validFrom: '2026-12-20', goal, ratePctPerWeek: 0, proteinGPerKg: 2, basis: target(goal).basis, reason: 'initial', createdAt: '', updatedAt: '' })
  const adult = { sex: 'male' as const, ageYears: 26, heightCm: 198 }
  it('shows the target when the module is open', () => {
    expect(visibleTarget(t('gain'), gates(adult, 95, answers(), r))?.goal).toBe('gain')
    expect(visibleTarget(t('lose'), gates(adult, 95, answers(), r))?.goal).toBe('lose')
  })
  it('hides it under 18, in pregnancy and with an incomplete profile', () => {
    expect(visibleTarget(t('gain'), gates({ ...adult, ageYears: 16 }, 70, answers(), r))).toBeNull()
    expect(visibleTarget(t('maintain'), gates({ sex: 'female', ageYears: 30, heightCm: 165 }, 60, answers({ pregnancy: true }), r))).toBeNull()
    expect(visibleTarget(t('gain'), gates({ ...adult, sex: null }, 95, answers(), r))).toBeNull()
  })
  it('hides a lose target blocked by an eating disorder history or by a low BMI, but not the other goals', () => {
    expect(visibleTarget(t('lose'), gates(adult, 95, answers({ edHistory: true }), r))).toBeNull()
    expect(visibleTarget(t('lose'), gates(adult, 60, answers(), r))).toBeNull() // BMI 15,3
    expect(visibleTarget(t('gain'), gates(adult, 60, answers(), r))?.goal).toBe('gain')
  })
  it('is null without a target', () => {
    expect(visibleTarget(null, gates(adult, 95, answers(), r))).toBeNull()
  })
})

describe('the target of a day', () => {
  const t = (validFrom: string, goal: Goal, kcal: number, updatedAt = validFrom): NutritionTarget => ({
    ...target(goal).numbers, kcal, id: `${validFrom}-${updatedAt}`, validFrom, goal, ratePctPerWeek: 0, proteinGPerKg: 2, basis: target(goal).basis, reason: 'initial', createdAt: validFrom, updatedAt,
  })
  const adult = { sex: 'male' as const, ageYears: 26, heightCm: 198 }
  const open = gates(adult, 95, answers(), r)
  const list = [t('2026-12-10', 'maintain', 3200), t('2026-11-01', 'gain', 3500), t('2026-12-20', 'gain', 3600)]

  it('latestTarget is the last target that started on or before the day (input order does not matter)', () => {
    expect(latestTarget(list, '2026-12-15')?.kcal).toBe(3200)
    expect(latestTarget(list, '2026-12-10')?.kcal).toBe(3200)
    expect(latestTarget(list, '2026-12-09')?.kcal).toBe(3500)
    expect(latestTarget(list, '2026-12-21')?.kcal).toBe(3600)
    expect(latestTarget(list, '2026-10-31')).toBeNull()
    expect(latestTarget([], '2026-12-20')).toBeNull()
  })
  it('latestTarget takes the newest updatedAt of two targets of the same day', () => {
    expect(latestTarget([t('2026-12-10', 'gain', 3700, '2026-12-10T12:00'), t('2026-12-10', 'gain', 3500, '2026-12-10T08:00')], '2026-12-12')?.kcal).toBe(3700)
  })
  it('visibleTargetOn: a past day is compared with the target valid on that day, not with today', () => {
    expect(visibleTargetOn(list, '2026-12-15', open)?.kcal).toBe(3200)
    expect(visibleTargetOn(list, '2026-12-21', open)?.kcal).toBe(3600)
  })
  it('visibleTargetOn: null before the first target', () => {
    expect(visibleTargetOn(list, '2026-10-31', open)).toBeNull()
  })
  it('visibleTargetOn: the gates apply as in visibleTarget (closed module, blocked lose goal)', () => {
    const withLose = [t('2026-11-01', 'lose', 2700), t('2026-12-10', 'maintain', 3200)]
    const edHistory = gates(adult, 95, answers({ edHistory: true }), r)
    expect(visibleTargetOn(withLose, '2026-11-15', edHistory)).toBeNull()
    expect(visibleTargetOn(withLose, '2026-12-15', edHistory)?.goal).toBe('maintain')
    expect(visibleTargetOn(withLose, '2026-11-15', open)?.goal).toBe('lose')
    expect(visibleTargetOn(list, '2026-12-15', gates({ ...adult, ageYears: 16 }, 70, answers(), r))).toBeNull()
  })
})
