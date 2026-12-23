// The language of the interface: Slovak (the default) or English. One module-level value, read whenever a text is built.
// It is read once at start from localStorage (a synchronous read, so module-level constants see it too), and a change of the
// language reloads the page: nothing has to re-render and no text built earlier stays in the old language.
// Both texts sit side by side where they are used: tr('Zapísať', 'Log'). tools/check-i18n.mjs finds Slovak text outside tr().
export type Lang = 'sk' | 'en'
export const LANG_NAMES: readonly (readonly [Lang, string])[] = [['sk', 'Slovenčina'], ['en', 'English']] // i18n-ok
const KEY = 'lang'

function stored(): Lang {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'en' ? 'en' : 'sk' } catch { return 'sk' }
}

let lang: Lang = stored()

export const getLang = (): Lang => lang
/** Sets the language of the running code (tests, and the step before a switch). The screen uses switchLang. */
export function setLang(l: Lang): void { lang = l }
/** Stores the choice and reloads the page, so every module starts in the new language. */
export function switchLang(l: Lang): void { localStorage.setItem(KEY, l); location.reload() }

/** The value of the current language: a text, a label map, a function that builds a sentence. */
export const tr = <T>(sk: T, en: T): T => (lang === 'en' ? en : sk)
/** English has two plural forms: one, and everything else (zero included). Slovak forms: plural in core/text.ts. */
export const pluralEn = (n: number, one: string, other: string): string => (n === 1 ? one : other)
/** The locale for dates, collation and letter case. English uses the British one: day before month, a 24-hour clock. */
export const locale = (): 'sk-SK' | 'en-GB' => (lang === 'en' ? 'en-GB' : 'sk-SK')
