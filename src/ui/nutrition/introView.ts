// The texts of the walkthrough "Ako funguje strava" (design doc 13, section 6.10): five cards, one idea each. Pure, so every
// variant is tested: the modes, hidden calories (no kcal number and no promise of a calorie proposal), hidden weight and the
// eating disorder answer (no push to weigh, design doc 6.3).
import { tr } from '../../core/i18n'
import { firstProposalDays } from '../../core/nutrition/checkin'
import type { IntroCardId } from '../../core/nutrition/intro'
import type { NutritionRules, TargetNumbers } from '../../core/nutrition/types'
import { count, countEn, fmtInt, WEEK_DAYS } from '../../core/text'
import type { CheckinRow } from './checkinView'

export interface IntroContext {
  hideCalories: boolean
  hideWeight: boolean
  /** the yes to the eating disorder question */
  edHistory: boolean
  mode: 'full' | 'light' | 'weight_only'
  /** the target whose numbers may be shown, or null (the walkthrough opened before the setup) */
  target: Pick<TargetNumbers, 'kcal' | 'proteinG'> | null
  rules: NutritionRules
}

/** `buttons`: the sample buttons of the check-in card (only to look at). */
export interface IntroCopy { title: string; text: string; buttons?: string[] }

export function introCardCopy(id: IntroCardId, c: IntroContext): IntroCopy {
  const hide = c.hideCalories
  if (id === 'goal') {
    const t = c.target
    const need = t
      ? hide
        ? tr(`${fmtInt(t.proteinG)} g bielkovín`, `about ${fmtInt(t.proteinG)} g protein`)
        : tr(`${fmtInt(t.kcal)} kcal a ${fmtInt(t.proteinG)} g bielkovín`, `about ${fmtInt(t.kcal)} kcal and ${fmtInt(t.proteinG)} g protein`)
      : hide ? tr('určité množstvo bielkovín', 'a certain amount of protein') : tr('určité množstvo kalórií a bielkovín', 'a certain amount of calories and protein')
    const estimate = hide
      ? tr('Výpočet je odhad. Keď sa výrazne zmení hmotnosť, aplikácia navrhne nové bielkoviny. Zmenu vždy potvrdíš ty.', 'The calculation is an estimate. When your weight changes noticeably, the app suggests a new protein target. You always confirm the change.')
      : tr('Je to odhad, aplikácia ho podľa hmotnosti spresní a zmenu vždy potvrdíš ty.', 'It is an estimate, the app refines it from your weight and you always confirm the change.')
    return {
      title: hide ? tr('Jedno číslo na deň', 'One number a day') : tr('Dve čísla na deň', 'Two numbers a day'),
      text: tr(
        `Pre tvoj cieľ potrebuješ približne ${need} denne. Netreba ich trafiť presne, dôležitý je priemer za týždeň. ${estimate}`,
        `For your goal you need ${need} a day. There is no need to hit it exactly, the average over the week is what matters. ${estimate}`,
      ),
    }
  }
  if (id === 'log') {
    // the mode "Bielkoviny a kalórie" has no food search
    const search = c.mode === 'full'
    return {
      title: search ? tr('Jedlo zapíšeš tromi spôsobmi', 'Three ways to log a meal') : tr('Jedlo zapíšeš dvoma spôsobmi', 'Two ways to log a meal'),
      text: tr(
        `Moje jedlo zapíšeš jedným ťuknutím${search ? ', potravinu vyhľadáš' : ''} a keď nevieš presne, stačí rýchly odhad. Hrubý odhad je lepší než prázdny deň.`,
        `Log one of your meals with one tap,${search ? ' search for a food,' : ''} or use a quick estimate when you do not know exactly. A rough estimate is better than an empty day.`,
      ),
    }
  }
  if (id === 'weight') {
    const t = c.rules.trend
    const text = c.edHistory
      ? tr('Ak sa chceš vážiť, rob to ráno. Jednotlivé váženia aplikácia nehodnotí.', 'If you want to weigh yourself, do it in the morning. The app does not judge single weigh-ins.')
      : tr(
        `Ideálne každý deň po toalete, stačí aj ${count(t.weighInsPerWeek, 'raz', 'razy', 'ráz')} týždenne. Výkyv o 0,5 až 1 kg zo dňa na deň je bežný a neznamená tuk ani sval. Preto aplikácia sleduje priemer za ${count(t.averageDays, 'deň', 'dni', 'dní')}.`,
        `Ideally every day after using the toilet, but ${countEn(t.weighInsPerWeek, 'time', 'times')} a week is enough. A swing of 0.5 to 1 kg from one day to the next is common and means neither fat nor muscle. That is why the app follows the ${t.averageDays}-day average.`,
      )
    return { title: tr('Váž sa ráno', 'Weigh yourself in the morning'), text }
  }
  if (id === 'checkin') {
    const title = tr('Raz týždenne hodnotenie', 'A check-in once a week')
    if (hide) {
      const seen = c.mode === 'weight_only' ? (c.hideWeight ? tr('tréningy', 'workouts') : tr('hmotnosť a tréningy', 'weight and workouts')) : tr('bielkoviny a tréningy', 'protein and workouts')
      return { title, text: tr(`Raz týždenne uvidíš ${seen} za týždeň. Cieľ sa bez tvojho potvrdenia nezmení.`, `Once a week you see your ${seen} for the week. The target does not change without your confirmation.`), buttons: [tr('Rozumiem', 'Got it')] }
    }
    const weeks = Math.round(firstProposalDays(c.rules) / WEEK_DAYS)
    return {
      title,
      text: tr(
        `Aplikácia porovná hmotnosť, príjem a tréningy. Keď má dosť dát a tempo nesedí, navrhne malú úpravu cieľa. Rozhodneš vždy ty. Prvý návrh príde najskôr po ${count(weeks, 'týždni', 'týždňoch', 'týždňoch')}.`,
        `The app compares your weight, intake and workouts. When it has enough data and the pace is off, it suggests a small change of the target. You always decide. The first proposal comes after ${countEn(weeks, 'week', 'weeks')} at the earliest.`,
      ),
      buttons: tr(['Prijať', 'Nechať'], ['Accept', 'Keep']),
    }
  }
  return {
    title: tr('Jedlo a tréning', 'Food and training'),
    text: tr(
      `Jedlá okolo tréningu aplikácia sama označí. Po tréningu ti pripomenie jedlo s bielkovinami.${hide ? '' : ' Kalórie z tréningu sa k cieľu nepripočítavajú.'}`,
      `The app labels the meals around a workout by itself. After a workout it reminds you of a meal with protein.${hide ? '' : ' Calories from training are not added to the target.'}`,
    ),
  }
}

/** The sample rows of the check-in card (a sample profile): no kilograms with hidden weight, no protein without logging. */
export const introCheckinRows = (c: Pick<IntroContext, 'hideWeight' | 'mode'>): CheckinRow[] => [
  ...(c.hideWeight ? [] : tr(
    [{ label: 'Hmotnosť', value: '95,4 kg', note: 'priemer za 7 dní' }, { label: 'Tempo', value: '+0,1 kg týždenne', note: 'cieľ asi +0,3 kg' }],
    [{ label: 'Weight', value: '95.4 kg', note: '7-day average' }, { label: 'Pace', value: '+0.1 kg a week', note: 'target about +0.3 kg' }],
  )),
  ...(c.mode === 'weight_only' ? [] : [tr({ label: 'Bielkoviny', value: '181 zo 190 g' }, { label: 'Protein', value: '181 of 190 g' })]),
  tr({ label: 'Tréningy', value: '3 z 3' }, { label: 'Workouts', value: '3 of 3' }),
]
