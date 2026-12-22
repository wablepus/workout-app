// What the screens say when something fails: one mapping for the training and the nutrition screens (tested).
import { UserError } from '../core/errors'

export const GENERAL_ERROR = 'Nepodarilo sa to. Skús to znova.'
/**
 * A food log row that was deleted meanwhile. The sentence says how to get the current list: a screen reads its data again when it
 * is opened (there is no reload button in the installed app and the page does not reload by pulling down).
 */
export const NOT_FOUND_ERROR = 'Toto jedlo už neexistuje. Prejdi na inú záložku a vráť sa, zoznam sa načíta znova.'

/**
 * The message of a failed action in plain Slovak: a UserError says its own sentence, a food log row deleted meanwhile (code
 * 'not_found') and a name already taken (code 'duplicate_name') have theirs, anything else is the general sentence `fallback`.
 * The original of everything unexpected goes to the console, because the screen no longer shows it.
 */
export function errorText(e: unknown, fallback: string = GENERAL_ERROR): string {
  if (e instanceof UserError) return e.message
  const code = (e as { code?: unknown } | null | undefined)?.code
  if (code === 'duplicate_name' && e instanceof Error) return e.message
  console.error(e)
  return code === 'not_found' ? NOT_FOUND_ERROR : fallback
}
