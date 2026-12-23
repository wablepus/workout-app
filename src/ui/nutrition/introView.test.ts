// The texts of the walkthrough "Ako funguje strava" (design doc 13, section 6.10): five cards and their variants for the modes,
// hidden calories, hidden weight and the eating disorder answer.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import rulesJson from '../../../data/rules.json'
import { setLang } from '../../core/i18n'
import type { IntroCardId } from '../../core/nutrition/intro'
import type { Rules } from '../../core/types'
import { introCardCopy, introCheckinRows, type IntroContext } from './introView'

const r = (rulesJson as unknown as Rules).nutrition
const NB = '\u00a0'
const DASHES = /[\u2013\u2014]/
const ctx = (o: Partial<IntroContext> = {}): IntroContext => ({ hideCalories: false, hideWeight: false, edHistory: false, mode: 'full', target: { kcal: 3500, proteinG: 190 }, rules: r, ...o })

describe('card "Dve čísla na deň" (the goal and the estimate)', () => {
  it('both numbers, the week matters, and the estimate that the app refines and the person confirms', () => {
    expect(introCardCopy('goal', ctx())).toEqual({
      title: 'Dve čísla na deň',
      text: `Pre tvoj cieľ potrebuješ približne 3${NB}500 kcal a 190 g bielkovín denne. Netreba ich trafiť presne, dôležitý je priemer za týždeň. Je to odhad, aplikácia ho podľa hmotnosti spresní a zmenu vždy potvrdíš ty.`,
    })
  })
  it('hidden calories: one number, and no promise of a calorie proposal', () => {
    expect(introCardCopy('goal', ctx({ hideCalories: true }))).toEqual({
      title: 'Jedno číslo na deň',
      text: 'Pre tvoj cieľ potrebuješ približne 190 g bielkovín denne. Netreba ich trafiť presne, dôležitý je priemer za týždeň. Výpočet je odhad. Keď sa výrazne zmení hmotnosť, aplikácia navrhne nové bielkoviny. Zmenu vždy potvrdíš ty.',
    })
  })
  it('without a target (opened from the settings before the setup)', () => {
    expect(introCardCopy('goal', ctx({ target: null })).text).toMatch(/^Pre tvoj cieľ potrebuješ približne určité množstvo kalórií a bielkovín denne\./)
  })
})

describe('card "Jedlo zapíšeš tromi spôsobmi" (logging, the rough estimate and my meals)', () => {
  it('three ways in the mode "Všetko"', () => {
    expect(introCardCopy('log', ctx())).toEqual({
      title: 'Jedlo zapíšeš tromi spôsobmi',
      text: 'Moje jedlo zapíšeš jedným ťuknutím, potravinu vyhľadáš a keď nevieš presne, stačí rýchly odhad. Hrubý odhad je lepší než prázdny deň.',
    })
  })
  it('two ways in the mode "Bielkoviny a kalórie" (no food search)', () => {
    expect(introCardCopy('log', ctx({ mode: 'light' }))).toEqual({
      title: 'Jedlo zapíšeš dvoma spôsobmi',
      text: 'Moje jedlo zapíšeš jedným ťuknutím a keď nevieš presne, stačí rýchly odhad. Hrubý odhad je lepší než prázdny deň.',
    })
  })
})

describe('card "Váž sa ráno"', () => {
  it('daily ideally, at least 3 times a week, the 7-day average', () => {
    expect(introCardCopy('weight', ctx())).toEqual({
      title: 'Váž sa ráno',
      text: 'Ideálne každý deň po toalete, stačí aj 3 razy týždenne. Výkyv o 0,5 až 1 kg zo dňa na deň je bežný a neznamená tuk ani sval. Preto aplikácia sleduje priemer za 7 dní.',
    })
  })
  it('after the eating disorder answer: no push to weigh, single weigh-ins are not judged', () => {
    expect(introCardCopy('weight', ctx({ edHistory: true })).text).toBe('Ak sa chceš vážiť, rob to ráno. Jednotlivé váženia aplikácia nehodnotí.')
  })
})

describe('card "Raz týždenne hodnotenie"', () => {
  it('the app compares and proposes, the person decides; the first proposal after 6 weeks', () => {
    expect(introCardCopy('checkin', ctx())).toEqual({
      title: 'Raz týždenne hodnotenie',
      text: 'Aplikácia porovná hmotnosť, príjem a tréningy. Keď má dosť dát a tempo nesedí, navrhne malú úpravu cieľa. Rozhodneš vždy ty. Prvý návrh príde najskôr po 6 týždňoch.',
      buttons: ['Prijať', 'Nechať'],
    })
  })
  it('hidden calories: what the person sees instead, no proposal promised, the one button "Rozumiem"', () => {
    expect(introCardCopy('checkin', ctx({ hideCalories: true }))).toEqual({
      title: 'Raz týždenne hodnotenie',
      text: 'Raz týždenne uvidíš bielkoviny a tréningy za týždeň. Cieľ sa bez tvojho potvrdenia nezmení.',
      buttons: ['Rozumiem'],
    })
    expect(introCardCopy('checkin', ctx({ hideCalories: true, mode: 'weight_only' })).text).toBe('Raz týždenne uvidíš hmotnosť a tréningy za týždeň. Cieľ sa bez tvojho potvrdenia nezmení.')
    expect(introCardCopy('checkin', ctx({ hideCalories: true, hideWeight: true, mode: 'weight_only' })).text).toBe('Raz týždenne uvidíš tréningy za týždeň. Cieľ sa bez tvojho potvrdenia nezmení.')
  })
  it('the sample rows: the rate in kg first, no kg with hidden weight, no protein without logging', () => {
    expect(introCheckinRows(ctx())).toEqual([
      { label: 'Hmotnosť', value: '95,4 kg', note: 'priemer za 7 dní' }, { label: 'Tempo', value: '+0,1 kg týždenne', note: 'cieľ asi +0,3 kg' },
      { label: 'Bielkoviny', value: '181 zo 190 g' }, { label: 'Tréningy', value: '3 z 3' },
    ])
    expect(introCheckinRows(ctx({ hideWeight: true })).map((x) => x.label)).toEqual(['Bielkoviny', 'Tréningy'])
    expect(introCheckinRows(ctx({ mode: 'weight_only' })).map((x) => x.label)).toEqual(['Hmotnosť', 'Tempo', 'Tréningy'])
  })
})

describe('card "Jedlo a tréning"', () => {
  it('labels, the reminder after a workout, no calories added for training', () => {
    expect(introCardCopy('training', ctx())).toEqual({
      title: 'Jedlo a tréning',
      text: 'Jedlá okolo tréningu aplikácia sama označí. Po tréningu ti pripomenie jedlo s bielkovinami. Kalórie z tréningu sa k cieľu nepripočítavajú.',
    })
    expect(introCardCopy('training', ctx({ hideCalories: true })).text).not.toMatch(/Kalórie/)
  })
})

describe('every card in every variant', () => {
  it('no kcal with hidden calories, no en or em dash', () => {
    const ids: IntroCardId[] = ['goal', 'log', 'weight', 'checkin', 'training']
    for (const id of ids) {
      for (const o of [{}, { hideCalories: true }, { hideWeight: true }, { edHistory: true, hideCalories: true }, { mode: 'light' as const }, { mode: 'weight_only' as const }]) {
        const c = introCardCopy(id, ctx(o))
        expect(`${c.title} ${c.text}`).not.toMatch(DASHES)
        if ('hideCalories' in o) expect(`${c.title} ${c.text}`).not.toMatch(/kcal|3.500/)
      }
    }
  })
})

describe('the cards in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  it('the goal', () => {
    expect(introCardCopy('goal', ctx())).toEqual({
      title: 'Two numbers a day',
      text: 'For your goal you need about 3,500 kcal and 190 g protein a day. There is no need to hit it exactly, the average over the week is what matters. It is an estimate, the app refines it from your weight and you always confirm the change.',
    })
    expect(introCardCopy('goal', ctx({ hideCalories: true }))).toEqual({
      title: 'One number a day',
      text: 'For your goal you need about 190 g protein a day. There is no need to hit it exactly, the average over the week is what matters. The calculation is an estimate. When your weight changes noticeably, the app suggests a new protein target. You always confirm the change.',
    })
    expect(introCardCopy('goal', ctx({ target: null })).text).toMatch(/^For your goal you need a certain amount of calories and protein a day\./)
    expect(introCardCopy('goal', ctx({ target: null, hideCalories: true })).text).toMatch(/^For your goal you need a certain amount of protein a day\./)
  })
  it('logging', () => {
    expect(introCardCopy('log', ctx())).toEqual({ title: 'Three ways to log a meal', text: 'Log one of your meals with one tap, search for a food, or use a quick estimate when you do not know exactly. A rough estimate is better than an empty day.' })
    expect(introCardCopy('log', ctx({ mode: 'light' }))).toEqual({ title: 'Two ways to log a meal', text: 'Log one of your meals with one tap, or use a quick estimate when you do not know exactly. A rough estimate is better than an empty day.' })
  })
  it('the weight', () => {
    expect(introCardCopy('weight', ctx())).toEqual({
      title: 'Weigh yourself in the morning',
      text: 'Ideally every day after using the toilet, but 3 times a week is enough. A swing of 0.5 to 1 kg from one day to the next is common and means neither fat nor muscle. That is why the app follows the 7-day average.',
    })
    expect(introCardCopy('weight', ctx({ edHistory: true })).text).toBe('If you want to weigh yourself, do it in the morning. The app does not judge single weigh-ins.')
  })
  it('the weekly check-in', () => {
    expect(introCardCopy('checkin', ctx())).toEqual({
      title: 'A check-in once a week',
      text: 'The app compares your weight, intake and workouts. When it has enough data and the pace is off, it suggests a small change of the target. You always decide. The first proposal comes after 6 weeks at the earliest.',
      buttons: ['Accept', 'Keep'],
    })
    const seen = (o: Partial<IntroContext>) => introCardCopy('checkin', ctx({ hideCalories: true, ...o }))
    expect(seen({}).buttons).toEqual(['Got it'])
    expect(seen({}).text).toBe('Once a week you see your protein and workouts for the week. The target does not change without your confirmation.')
    expect(seen({ mode: 'weight_only' }).text).toContain('you see your weight and workouts for the week.')
    expect(seen({ mode: 'weight_only', hideWeight: true }).text).toContain('you see your workouts for the week.')
    expect(introCheckinRows(ctx())).toEqual([
      { label: 'Weight', value: '95.4 kg', note: '7-day average' }, { label: 'Pace', value: '+0.1 kg a week', note: 'target about +0.3 kg' },
      { label: 'Protein', value: '181 of 190 g' }, { label: 'Workouts', value: '3 of 3' },
    ])
  })
  it('food and training', () => {
    expect(introCardCopy('training', ctx())).toEqual({
      title: 'Food and training',
      text: 'The app labels the meals around a workout by itself. After a workout it reminds you of a meal with protein. Calories from training are not added to the target.',
    })
    expect(introCardCopy('training', ctx({ hideCalories: true })).text).not.toMatch(/Calories/)
  })
})
