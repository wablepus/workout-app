// Foods as the app sees them: built-in records (USDA, Open Food Facts) and the person's own foods in one shape, search and snapshots.
import { locale, tr } from '../i18n'
import { fmtNum, matchesWords, norm } from '../text'
import type { CustomFood, FoodAmount, FoodRef, FoodSnapshot } from './types'

export type FoodState = 'raw' | 'cooked' | 'prepared' | 'as_sold' | 'dry'
export interface FoodItem {
  ref: FoodRef
  name: string
  aliases: string[]
  category?: string
  state?: FoodState
  unit: 'g' | 'ml'
  /** values per 100 g (or 100 ml); carbs without fibre; null = unknown */
  per100: { kcal: number; protein: number; carbs: number | null; fat: number; fiber: number | null }
  portions: { label: string; grams: number }[]
}

/** The number words of the household measures: one, two to four, more. */
const pieces = (n: string): string => (n.includes('/') ? 'kusa' : Number(n) === 1 ? 'kus' : Number(n) < 5 ? 'kusy' : 'kusov')

/** "1 šálka (US cup, 240 ml), kocky": [amount, words before the bracket, millilitres, note, words after it]. */
const CUP = /^(?:(\S+) )?šálk[ay](.*?) \((?:1\/2 )?US cup, (?:cca )?(\d+) ml(?:; ([^)]+))?\)(.*)$/
const CUP_ML = 240
const PIECES = /^(cca )?(\d+(?:\/\d+)?) ks(?: ([^(]+?))?(?: \((.*)\))?$/
const SPOONS = /^(\d+) (?:polievková )?(lyžica|lyžice|lyžička|lyžičky)(?:, ([^(]+)| \((.*)\))?$/
const SPOON_NAME: Record<string, string> = { lyžica: 'PL (polievková lyžica', lyžice: 'PL (polievkové lyžice', lyžička: 'ČL (čajová lyžička', lyžičky: 'ČL (čajové lyžičky' } // i18n-ok

/**
 * The label of a portion of the built-in data as a Slovak household measure. Only words change, never a weight: an American cup is
 * shown as the volume the data gives (a part of a cup as that part of the volume), ounces and pounds are left out, an egg keeps the
 * European size the data names. A label without anything to translate stays as it is, so it is safe to call it twice.
 */
export function portionLabel(label: string): string {
  const cup = CUP.exec(label)
  if (cup) {
    const [, amount = '1', before, ml, note, after] = cup
    const [a, b = 1] = amount.replace(',', '.').split('/').map(Number)
    // the data gives either the volume of a whole cup or already the volume of the part
    const volume = Number(ml) === CUP_ML ? Math.round((CUP_ML * a) / b) : Number(ml)
    return `${volume} ml${before}${note ? ` (${note})` : ''}${after}`.replace(/(\d+) ks\)/, (_, n: string) => `${n} ${pieces(n)})`)
  }
  const l = label
    .replace(/^1 fl oz \((.*)\)$/, '$1')
    .replace(/\d+(?:,\d+)? (?:fl )?oz, /, '')
    .replace(/\(US [a-z ]+, pribl\. /, '(pribl. ')
    // the size the data gives for the same egg elsewhere
    .replace('(US large)', '(pribl. veľkosť M)') // i18n-ok
    .replace('(US small)', '(malé)') // i18n-ok
    .replace(/\(americká(?: porcia)?, /, '(')
    .replace(/ \(zo? [^)]*surov[^)]*\)$/, '') // the raw weight it was made from would read as the weight of the portion
    .replace(' (3 unce)', '')
    .replace(' jigger', '')
    .replace(' podľa OFF', '') // i18n-ok
  const ks = PIECES.exec(l)
  if (ks) {
    const details = [ks[3], ks[4]].filter(Boolean).join(', ')
    return `${ks[1] ?? ''}${ks[2]} ${pieces(ks[2])}${details ? ` (${details})` : ''}`
  }
  const spoon = SPOONS.exec(l)
  if (spoon) return `${spoon[1]} ${[SPOON_NAME[spoon[2]], spoon[3] ?? spoon[4]].filter(Boolean).join(', ')})`
  return l
}

/** Entries and saved meals logged before `portionLabel` keep the old label; only a label with an American measure is translated. */
const shownLabel = (label: string): string => (/\bUS\b|\boz\b|americk/.test(label) ? portionLabel(label) : label)

/** A plain volume of a food ("240 ml, kocky"): offered, but never chosen in advance, because nobody counts food in it. */
export const isVolumeLabel = (label: string): boolean => /^(?:(?:cca|about|approx\.) )?\d+ ml\b/.test(label)

/** Shape of one record of data/foods.usda.json and data/foods.off.json (only the fields the app reads). */
export interface BuiltInFood {
  id: string
  nameSk: string
  category: string
  state: FoodState
  aliasesSk: string[]
  per100: 'g' | 'ml'
  per100g: { kcal: number; protein: number; carbs: number | null; fat: number; fiber: number | null }
  portions: { labelSk: string; grams: number }[]
}

/** USDA carbs include fibre (subtracted when the fibre is known); Open Food Facts carbs (EU label) already exclude it. */
export function fromBuiltIn(raw: BuiltInFood, source: 'usda' | 'off'): FoodItem {
  const { carbs, fiber } = raw.per100g
  const net = source === 'usda' && carbs != null && fiber != null ? Math.max(0, carbs - fiber) : carbs
  return {
    ref: { source, id: raw.id },
    name: raw.nameSk,
    aliases: raw.aliasesSk,
    category: raw.category,
    state: raw.state,
    unit: raw.per100,
    per100: { kcal: raw.per100g.kcal, protein: raw.per100g.protein, carbs: net, fat: raw.per100g.fat, fiber },
    portions: raw.portions.map((p) => ({ label: portionLabel(p.labelSk), grams: p.grams })),
  }
}

export function fromCustom(c: CustomFood): FoodItem {
  const p = c.per100g
  return {
    ref: { source: 'custom', id: c.id },
    name: c.nameSk,
    aliases: [],
    unit: 'g',
    per100: { kcal: p.kcal, protein: p.protein, carbs: p.carbs, fat: p.fat, fiber: p.fiber ?? null },
    portions: c.portions.map((x) => ({ label: x.labelSk, grams: x.grams })),
  }
}

const stateLabels = (): Record<FoodState, string | null> => tr<Record<FoodState, string | null>>(
  { raw: 'surové', cooked: 'tepelne upravené', dry: 'v suchom stave', prepared: 'hotové jedlo', as_sold: null },
  { raw: 'raw', cooked: 'cooked', dry: 'dry', prepared: 'ready meal', as_sold: null },
)
export const STATE_LABEL = stateLabels()

/**
 * Words of a name (without diacritics) that already say the state, Slovak and English together: a name is in the language it was
 * logged or loaded in. The English ones are whole words ("raw" is also inside "strawberries").
 */
const STATE_IN_NAME: Record<FoodState, RegExp | null> = {
  raw: /surov|cerstv|neprazen|\b(?:raw|fresh|unroasted)\b/,
  cooked: /varen|pecen|smazen|prazen|prazan|dusen|grilovan|upraven|\b(?:cooked|baked|fried|grilled|roasted|stewed|braised|boiled|steamed|poached|scrambled|toasted|made with)\b/,
  dry: /\bsuch|susen|prasok|\b(?:dry|dried|desiccated|prunes|powder|powdered)\b/,
  prepared: /hotov|varen|pripraven|\b(?:cooked|prepared|ready|made with)\b/,
  as_sold: null,
}

/** The state of a food for the line under its name, or null when there is none or the name already says it ("Ryža, varená"). */
export const stateLabel = (item: Pick<FoodItem, 'name' | 'state'>): string | null =>
  item.state && !STATE_IN_NAME[item.state]?.test(norm(item.name)) ? stateLabels()[item.state] : null

export const refKey = (r: FoodRef): string => `${r.source}:${r.id}`

/** The name of a quick estimate logged without a name. */
const QUICK_NAMES = ['Rýchly odhad', 'Quick estimate'] as const // i18n-ok
export const QUICK_NAME: string = tr<string>(...QUICK_NAMES)
/** True for the default name in either language: an entry keeps the name it was logged with when the language changes. */
export const isQuickName = (name: string): boolean => QUICK_NAMES.some((q) => norm(q) === norm(name))

const WORD_START = /[^a-z0-9]+/

/** 0 = the name starts with the first query word, 1 = a word of the name does, 2 = match in the name only, 3 = match only with the aliases; null = no match. */
function rank(item: FoodItem, query: string): number | null {
  const first = norm(query).split(/\s+/).filter(Boolean)[0]
  const name = norm(item.name)
  if (matchesWords(item.name, query)) {
    if (name.startsWith(first)) return 0
    if (name.split(WORD_START).some((w) => w.startsWith(first))) return 1
    return 2
  }
  return matchesWords([item.name, ...item.aliases].join(' '), query) ? 3 : null
}

/** Among the forms of one food the one that is eaten as it is comes first, the raw or dry one last. */
const FORM_ORDER: Record<FoodState, number> = { cooked: 0, prepared: 0, as_sold: 1, raw: 2, dry: 2 }
const STATE_WORDS = Object.values(STATE_IN_NAME).filter((re): re is RegExp => !!re)

/** The name without a last part that only says the state: "Ryža biela, varená" and "Ryža biela, surová" are forms of one food. */
function formBase(name: string): string {
  const i = name.lastIndexOf(',')
  if (i < 0) return name
  const tail = norm(name.slice(i + 1))
  return STATE_WORDS.some((re) => re.test(tail)) ? name.slice(0, i).trim() : name
}

/**
 * Foods whose name (or alias) contains every word of the query, best matches first; an empty query finds nothing.
 * The forms of one food ("…, varená", "…, surová") stay together, the cooked one first: 100 g of raw rice has almost three
 * times the energy of 100 g of cooked rice, and which name is shorter or earlier in the alphabet must not decide which of
 * them is on top. The group stands where its shortest name would stand.
 */
export function searchFoods(items: FoodItem[], query: string, limit = 30): FoodItem[] {
  if (!norm(query)) return []
  const hits: { item: FoodItem; rank: number; custom: number; base: string; group: string }[] = []
  for (const item of items) {
    const r = rank(item, query)
    if (r == null) continue
    const custom = Number(item.ref.source === 'custom'), base = formBase(item.name)
    hits.push({ item, rank: r, custom, base, group: `${r}|${custom}|${base}` })
  }
  const shortest = new Map<string, number>()
  for (const h of hits) shortest.set(h.group, Math.min(shortest.get(h.group) ?? Infinity, h.item.name.length))
  hits.sort((a, b) => a.rank - b.rank
    || b.custom - a.custom
    || shortest.get(a.group)! - shortest.get(b.group)!
    || a.base.localeCompare(b.base, locale())
    || FORM_ORDER[a.item.state ?? 'as_sold'] - FORM_ORDER[b.item.state ?? 'as_sold']
    || a.item.name.length - b.item.name.length
    || a.item.name.localeCompare(b.item.name, locale()))
  return hits.slice(0, limit).map((h) => h.item)
}

const r1 = (n: number): number => Math.round(n * 10) / 10

/** The values of an amount copied into the entry, so a later change of the food does not change past days. Unknown values are left out. */
export function snapshotOf(item: FoodItem, grams: number): FoodSnapshot {
  const f = grams / 100
  const s: FoodSnapshot = { name: item.name, kcal: Math.round(item.per100.kcal * f), protein: r1(item.per100.protein * f) }
  if (item.per100.carbs != null) s.carbs = r1(item.per100.carbs * f)
  s.fat = r1(item.per100.fat * f)
  if (item.per100.fiber != null) s.fiber = r1(item.per100.fiber * f)
  return s
}

const AMOUNTS_IN_LABEL = /(\d+(?:[.,]\d+)?)\s*(g|ml)\b/g
/** The weight of one portion worked out from an entry is rounded, so it is compared with this tolerance. */
const SAME_AMOUNT = 0.11

/**
 * A portion label that already says the amount of the portion ("1 balenie (250 g)", "pohár 250 ml"); such a label is not followed by
 * the grams again. Another number in it (a volume of a food in grams) does not count.
 */
export const labelHasAmount = (label: string, grams: number, unit: 'g' | 'ml'): boolean =>
  [...label.matchAll(AMOUNTS_IN_LABEL)].some((m) => m[2] === unit && Math.abs(Number(m[1].replace(',', '.')) - grams) < SAME_AMOUNT)

/** The amount behind a label, inside its brackets when it ends with them: "1 kus (120 g)", "1 kus (veľká, 230 g)". */
const withAmount = (label: string, amount: string): string => (label.endsWith(')') ? `${label.slice(0, -1)}, ${amount})` : `${label} (${amount})`)

/** The text of a portion choice: "1 kus (120 g)", or the label alone when it already says its amount ("1 balenie (250 g)"). */
export const portionText = (p: { label: string; grams: number }, unit: 'g' | 'ml'): string =>
  labelHasAmount(p.label, p.grams, unit) ? p.label : withAmount(p.label, `${fmtNum(p.grams)} ${unit}`)

/**
 * "250 g", "330 ml", "1 kus (120 g)", "2 × 1 kus (240 g)"; a label with brackets: "1 balenie (250 g)" and
 * "2 × 1 balenie (250 g), spolu 500 g". Empty text when there is no amount.
 */
export function amountText(a: FoodAmount | undefined, unit: 'g' | 'ml'): string {
  if (a?.grams == null) return ''
  const total = `${fmtNum(a.grams)} ${unit}`
  if (!a.portionLabel || !a.portionCount) return total
  const label = shownLabel(a.portionLabel)
  const own = labelHasAmount(label, a.grams / a.portionCount, unit)
  if (a.portionCount === 1) return own ? label : withAmount(label, total)
  const several = `${fmtNum(a.portionCount)} × ${label}`
  return own || label.endsWith(')') ? tr(`${several}, spolu ${total}`, `${several}, ${total} in total`) : `${several} (${total})`
}

/**
 * A food rebuilt from the values an entry carries (per 100 g = value / grams × 100), so its amount can be changed when the food itself
 * is gone (a deleted own food) or cannot be loaded (offline). The portion of the entry is kept. Null without grams or a known energy.
 */
export function itemFromEntry(e: { ref?: FoodRef; amount?: FoodAmount; snapshot: FoodSnapshot }): FoodItem | null {
  const a = e.amount
  const g = a?.grams
  const s = e.snapshot
  if (!e.ref || g == null || !(g > 0) || s.kcal == null) return null
  // not rounded: the same amount gives back exactly the values of the entry
  const per = (v: number): number => (v * 100) / g
  return {
    ref: e.ref,
    name: s.name,
    aliases: [],
    unit: a?.unit ?? 'g',
    per100: { kcal: per(s.kcal), protein: per(s.protein), carbs: s.carbs != null ? per(s.carbs) : null, fat: per(s.fat ?? 0), fiber: s.fiber != null ? per(s.fiber) : null },
    portions: a?.portionLabel && a.portionCount ? [{ label: shownLabel(a.portionLabel), grams: r1(g / a.portionCount) }] : [],
  }
}

/** A snapshot times a factor (servings): kcal rounded to whole numbers, the rest to one decimal; an unknown energy stays null. */
export function scaleSnapshot(s: FoodSnapshot, factor: number): FoodSnapshot {
  const out: FoodSnapshot = { name: s.name, kcal: s.kcal == null ? null : Math.round(s.kcal * factor), protein: r1(s.protein * factor) }
  if (s.carbs != null) out.carbs = r1(s.carbs * factor)
  if (s.fat != null) out.fat = r1(s.fat * factor)
  if (s.fiber != null) out.fiber = r1(s.fiber * factor)
  return out
}

/** An amount times a factor (servings); grams and the portion count are multiplied, the label stays. */
export function scaleAmount(a: FoodAmount | undefined, factor: number): FoodAmount | undefined {
  if (!a) return a
  const out: FoodAmount = { ...a }
  if (a.grams != null) out.grams = r1(a.grams * factor)
  if (a.portionCount != null) out.portionCount = r1(a.portionCount * factor)
  return out
}
