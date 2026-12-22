// The texts of the walkthrough "Ako funguje strava" (design doc 13, section 6.10): five cards, one idea each. Pure, so every
// variant is tested: the modes, hidden calories (no kcal number and no promise of a calorie proposal), hidden weight and the
// eating disorder answer (no push to weigh, design doc 6.3).
import { firstProposalDays } from '../../core/nutrition/checkin'
import type { IntroCardId } from '../../core/nutrition/intro'
import type { NutritionRules, TargetNumbers } from '../../core/nutrition/types'
import { count, fmtInt, WEEK_DAYS } from '../../core/text'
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
    const need = t ? (hide ? `${fmtInt(t.proteinG)} g bielkovín` : `${fmtInt(t.kcal)} kcal a ${fmtInt(t.proteinG)} g bielkovín`) : hide ? 'určité množstvo bielkovín' : 'určité množstvo kalórií a bielkovín'
    const estimate = hide
      ? 'Výpočet je odhad. Keď sa výrazne zmení hmotnosť, aplikácia navrhne nové bielkoviny. Zmenu vždy potvrdíš ty.'
      : 'Je to odhad, aplikácia ho podľa hmotnosti spresní a zmenu vždy potvrdíš ty.'
    return { title: hide ? 'Jedno číslo na deň' : 'Dve čísla na deň', text: `Pre tvoj cieľ potrebuješ približne ${need} denne. Netreba ich trafiť presne, dôležitý je priemer za týždeň. ${estimate}` }
  }
  if (id === 'log') {
    // the mode "Bielkoviny a kalórie" has no food search
    const search = c.mode === 'full'
    return {
      title: search ? 'Jedlo zapíšeš tromi spôsobmi' : 'Jedlo zapíšeš dvoma spôsobmi',
      text: `Moje jedlo zapíšeš jedným ťuknutím${search ? ', potravinu vyhľadáš' : ''} a keď nevieš presne, stačí rýchly odhad. Hrubý odhad je lepší než prázdny deň.`,
    }
  }
  if (id === 'weight') {
    const t = c.rules.trend
    const text = c.edHistory
      ? 'Ak sa chceš vážiť, rob to ráno. Jednotlivé váženia aplikácia nehodnotí.'
      : `Ideálne každý deň po toalete, stačí aj ${count(t.weighInsPerWeek, 'raz', 'razy', 'ráz')} týždenne. Výkyv o 0,5 až 1 kg zo dňa na deň je bežný a neznamená tuk ani sval. Preto aplikácia sleduje priemer za ${count(t.averageDays, 'deň', 'dni', 'dní')}.`
    return { title: 'Váž sa ráno', text }
  }
  if (id === 'checkin') {
    if (hide) {
      const seen = c.mode === 'weight_only' ? (c.hideWeight ? 'tréningy' : 'hmotnosť a tréningy') : 'bielkoviny a tréningy'
      return { title: 'Raz týždenne hodnotenie', text: `Raz týždenne uvidíš ${seen} za týždeň. Cieľ sa bez tvojho potvrdenia nezmení.`, buttons: ['Rozumiem'] }
    }
    const weeks = Math.round(firstProposalDays(c.rules) / WEEK_DAYS)
    return {
      title: 'Raz týždenne hodnotenie',
      text: `Aplikácia porovná hmotnosť, príjem a tréningy. Keď má dosť dát a tempo nesedí, navrhne malú úpravu cieľa. Rozhodneš vždy ty. Prvý návrh príde najskôr po ${count(weeks, 'týždni', 'týždňoch', 'týždňoch')}.`,
      buttons: ['Prijať', 'Nechať'],
    }
  }
  return {
    title: 'Jedlo a tréning',
    text: `Jedlá okolo tréningu aplikácia sama označí. Po tréningu ti pripomenie jedlo s bielkovinami.${hide ? '' : ' Kalórie z tréningu sa k cieľu nepripočítavajú.'}`,
  }
}

/** The sample rows of the check-in card (a sample profile): no kilograms with hidden weight, no protein without logging. */
export const introCheckinRows = (c: Pick<IntroContext, 'hideWeight' | 'mode'>): CheckinRow[] => [
  ...(c.hideWeight ? [] : [{ label: 'Hmotnosť', value: '95,4 kg', note: 'priemer za 7 dní' }, { label: 'Tempo', value: '+0,1 kg týždenne', note: 'cieľ asi +0,3 kg' }]),
  ...(c.mode === 'weight_only' ? [] : [{ label: 'Bielkoviny', value: '181 zo 190 g' }]),
  { label: 'Tréningy', value: '3 z 3' },
]
