// First use of the nutrition module: unseen intro cards and the "first steps" checklist.
import { describe, expect, it } from 'vitest'
import rulesJson from '../../../data/rules.json'
import type { Rules } from '../types'
import { firstSteps, HINT_SAVE_MEAL, INTRO_CARDS, introCards, lighterModeWindow, offerLighterMode, proteinSpreadHintId, showSaveMealHint, unseenIntro } from './intro'

const t = (rulesJson as unknown as Rules).nutrition.trend

describe('intro cards', () => {
  it('five cards: two numbers, logging, weighing, the weekly check-in, food and training', () => {
    expect(INTRO_CARDS).toEqual(['goal', 'log', 'weight', 'checkin', 'training'])
  })
  it('every card is unseen at first; seen and unknown ids are ignored', () => {
    expect(unseenIntro([])).toEqual(['goal', 'log', 'weight', 'checkin', 'training'])
    expect(unseenIntro(['goal', 'old-card'])).toEqual(['log', 'weight', 'checkin', 'training'])
    expect(unseenIntro(['goal', 'log', 'weight', 'checkin', 'training'])).toEqual([])
  })
  it('a person who saw every card of the earlier walkthrough of 8 cards sees nothing new (the merged cards map to the new ones)', () => {
    expect(unseenIntro(['goal', 'weight', 'estimate', 'checkin', 'log', 'rough', 'mymeals', 'training'])).toEqual([])
    expect(unseenIntro(['estimate', 'weight', 'rough', 'mymeals', 'checkin', 'training'])).toEqual([]) // estimate is the goal card now, rough and mymeals the log card
  })
  it('a person who saw the cards of N1 and N2 gets only the two cards of N3', () => {
    expect(unseenIntro(['goal', 'weight', 'estimate', 'log', 'rough', 'mymeals'])).toEqual(['checkin', 'training'])
    expect(unseenIntro(['goal', 'weight', 'estimate'], false)).toEqual(['checkin'])
    expect(unseenIntro(['goal', 'weight', 'estimate'])).toEqual(['log', 'checkin', 'training'])
  })
  it('the logging card and the card about meals around a workout are left out in the mode without logging', () => {
    expect(introCards(true)).toEqual([...INTRO_CARDS])
    expect(introCards(false)).toEqual(['goal', 'weight', 'checkin'])
    expect(unseenIntro(['goal', 'weight', 'checkin'], false)).toEqual([])
    expect(unseenIntro(['goal', 'weight', 'checkin'])).toEqual(['log', 'training'])
    expect(unseenIntro(['goal'], false)).toEqual(['weight', 'checkin'])
  })
})

describe('the protein hint is closed per day', () => {
  it('its id carries the day', () => {
    expect(proteinSpreadHintId('2026-12-21')).toBe('protein_spread:2026-12-21')
  })
})

describe('save meal hint', () => {
  it('shows for a meal of 2 or more items while there is no saved meal and the hint was not seen', () => {
    expect(showSaveMealHint({ seen: [], mealEntries: 2, savedMeals: 0 })).toBe(true)
    expect(showSaveMealHint({ seen: [], mealEntries: 1, savedMeals: 0 })).toBe(false)
    expect(showSaveMealHint({ seen: [], mealEntries: 3, savedMeals: 1 })).toBe(false)
    expect(showSaveMealHint({ seen: [HINT_SAVE_MEAL], mealEntries: 3, savedMeals: 0 })).toBe(false)
  })
})

describe('lighter mode offer', () => {
  const base = { mode: 'full' as const, offeredAt: null, firstTargetFrom: '2026-12-01', today: '2026-12-20', afterDays: 14, entries: 0 }
  it('the window is the last afterDays days up to today', () => {
    expect(lighterModeWindow('2026-12-20', 14)).toEqual({ from: '2026-12-07', to: '2026-12-20' })
  })
  it('is offered in the mode full after the window passed without an entry', () => {
    expect(offerLighterMode(base)).toBe(true)
    expect(offerLighterMode({ ...base, firstTargetFrom: '2026-12-06' })).toBe(true)
  })
  it('a target from inside the window is too new', () => {
    expect(offerLighterMode({ ...base, firstTargetFrom: '2026-12-07' })).toBe(false)
    expect(offerLighterMode({ ...base, firstTargetFrom: '2026-12-20' })).toBe(false)
  })
  it('one entry in the window, another mode, an earlier offer, no target or an unknown count: no offer', () => {
    expect(offerLighterMode({ ...base, entries: 1 })).toBe(false)
    expect(offerLighterMode({ ...base, mode: 'light' })).toBe(false)
    expect(offerLighterMode({ ...base, mode: 'weight_only' })).toBe(false)
    expect(offerLighterMode({ ...base, offeredAt: '2026-11-01T10:00:00.000Z' })).toBe(false)
    expect(offerLighterMode({ ...base, firstTargetFrom: null })).toBe(false)
    expect(offerLighterMode({ ...base, entries: null })).toBe(false)
  })
})

describe('first steps', () => {
  it('counts the distinct weigh-in days of the last 7 days', () => {
    const s = firstSteps({ hasTarget: true, weighInDates: ['2026-12-10', '2026-12-18', '2026-12-20', '2026-12-20'], today: '2026-12-20', t, entries: 0, savedMeals: 0, checkins: 0, logging: false, edHistory: false, hideWeight: false })
    expect(s).toEqual([{ id: 'target', done: true }, { id: 'weigh_today', done: true }, { id: 'weigh_3_days', done: false, have: 2, need: 3 }, { id: 'first_checkin', done: false }])
  })
  it('nothing is done without a target and weigh-ins', () => {
    expect(firstSteps({ hasTarget: false, weighInDates: [], today: '2026-12-20', t, entries: 0, savedMeals: 0, checkins: 0, logging: false, edHistory: false, hideWeight: false }).map((x) => x.done)).toEqual([false, false, false, false])
  })
  it('three different days in the last 7 days finish the third step; today alone is not needed for it', () => {
    const s = firstSteps({ hasTarget: true, weighInDates: ['2026-12-14', '2026-12-16', '2026-12-18'], today: '2026-12-20', t, entries: 0, savedMeals: 0, checkins: 0, logging: false, edHistory: false, hideWeight: false })
    expect(s.map((x) => x.done)).toEqual([true, false, true, false])
    expect(s[2]).toMatchObject({ have: 3, need: 3 })
  })
  it('with logging on, two more steps follow and are open until a meal and a saved meal exist; the check-in is last', () => {
    const s = firstSteps({ hasTarget: true, weighInDates: [], today: '2026-12-20', t, entries: 0, savedMeals: 0, checkins: 0, logging: true, edHistory: false, hideWeight: false })
    expect(s).toHaveLength(6)
    expect(s.map((x) => x.id).slice(3)).toEqual(['first_meal', 'first_saved_meal', 'first_checkin'])
    expect(s.slice(3).map((x) => x.done)).toEqual([false, false, false])
  })
  it('the logging steps are done by the counts', () => {
    const s = firstSteps({ hasTarget: true, weighInDates: [], today: '2026-12-20', t, entries: 4, savedMeals: 0, checkins: 0, logging: true, edHistory: false, hideWeight: false })
    expect(s.slice(3, 5).map((x) => x.done)).toEqual([true, false])
    expect(firstSteps({ hasTarget: true, weighInDates: [], today: '2026-12-20', t, entries: 4, savedMeals: 1, checkins: 0, logging: true, edHistory: false, hideWeight: false }).slice(3, 5).map((x) => x.done)).toEqual([true, true])
  })
  it('with logging off there are the three weight steps and the check-in', () => {
    expect(firstSteps({ hasTarget: true, weighInDates: [], today: '2026-12-20', t, entries: 5, savedMeals: 5, checkins: 0, logging: false, edHistory: false, hideWeight: false }).map((x) => x.id)).toEqual(['target', 'weigh_today', 'weigh_3_days', 'first_checkin'])
  })
  it('the first check-in step is done by the first stored check-in, also in the mode without logging', () => {
    const step = (checkins: number, logging: boolean) => firstSteps({ hasTarget: true, weighInDates: [], today: '2026-12-20', t, entries: 0, savedMeals: 0, checkins, logging, edHistory: false, hideWeight: false }).at(-1)
    expect(step(1, true)).toEqual({ id: 'first_checkin', done: true })
    expect(step(3, false)).toEqual({ id: 'first_checkin', done: true })
    expect(step(0, false)).toEqual({ id: 'first_checkin', done: false })
  })
  it('after the eating disorder answer no step asks for several weigh-ins, and none for weighing at all while the weight is hidden', () => {
    const ids = (o: { edHistory: boolean; hideWeight: boolean }) => firstSteps({ hasTarget: true, weighInDates: [], today: '2026-12-20', t, entries: 0, savedMeals: 0, checkins: 0, logging: false, ...o }).map((x) => x.id)
    expect(ids({ edHistory: true, hideWeight: false })).toEqual(['target', 'weigh_today', 'first_checkin'])
    expect(ids({ edHistory: true, hideWeight: true })).toEqual(['target', 'first_checkin'])
    expect(ids({ edHistory: false, hideWeight: true })).toEqual(['target', 'weigh_today', 'weigh_3_days', 'first_checkin'])
  })
})
