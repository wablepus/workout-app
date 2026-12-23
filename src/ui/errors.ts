// What the screens say when something fails: one mapping for the training and the nutrition screens (tested).
import { UserError } from '../core/errors'
import { tr } from '../core/i18n'
import { storageFailure, type StorageFailure } from '../db/storageErrors'

export const GENERAL_ERROR = tr('Nepodarilo sa to. Skús to znova.', 'That did not work. Try again.')
/**
 * A food log row that was deleted meanwhile. The sentence says how to get the current list: a screen reads its data again when it
 * is opened (there is no reload button in the installed app and the page does not reload by pulling down).
 */
export const NOT_FOUND_ERROR = tr(
  'Toto jedlo už neexistuje. Prejdi na inú záložku a vráť sa, zoznam sa načíta znova.',
  'This meal no longer exists. Go to another tab and come back, the list will load again.',
)

/** A write the browser refused for lack of space. The cause is something the person can act on, so it is named instead of the general sentence. */
export const STORAGE_FULL_ERROR = tr(
  'Úložisko prehliadača je plné, preto sa zmena neuložila. Uvoľni miesto v telefóne a skús to znova.',
  'The browser storage is full, so the change was not saved. Free up space on the phone and try again.',
)

/**
 * The message of a failed action in plain Slovak: a UserError says its own sentence, a food log row deleted meanwhile (code
 * 'not_found'), a name already taken (code 'duplicate_name') and a full browser storage have theirs, anything else is the general
 * sentence `fallback`. The original of everything unexpected goes to the console, because the screen no longer shows it.
 */
export function errorText(e: unknown, fallback: string = GENERAL_ERROR): string {
  if (e instanceof UserError) return e.message
  const code = (e as { code?: unknown } | null | undefined)?.code
  if (code === 'duplicate_name' && e instanceof Error) return e.message
  console.error(e)
  if (code === 'not_found') return NOT_FOUND_ERROR
  return storageFailure(e) === 'full' ? STORAGE_FULL_ERROR : fallback
}

/**
 * The alert for a storage failure that no screen reported (app/storageAlert.ts): a write nobody waited for was refused. Only a full
 * storage is known to have lost the change; with any other failure the app cannot tell, and says so.
 */
export const storageAlertText = (kind: StorageFailure): string => (kind === 'full'
  ? tr('Úložisko prehliadača je plné, posledná zmena sa neuložila. Uvoľni miesto v telefóne a urob ju znova.', 'The browser storage is full, the last change was not saved. Free up space on the phone and make it again.')
  : tr('Úložisko prehliadača ohlásilo chybu a posledná zmena sa možno neuložila. Skontroluj ju a urob ju znova.', 'The browser storage reported an error and the last change may not have been saved. Check it and make it again.'))

/**
 * The screen shown when the stored data cannot be reached at all (the database does not open). It has a reload button, so the
 * sentence may ask for a reload. It does not promise that the data are safe: the app cannot know that.
 */
export const storageDownText = (kind: StorageFailure): string => (kind === 'full'
  ? tr('Úložisko prehliadača je plné, preto sa teraz nedá nič zobraziť ani zapísať. Uvoľni miesto v telefóne a obnov obrazovku.', 'The browser storage is full, so nothing can be shown or saved right now. Free up space on the phone and reload the screen.')
  : tr(
    'Úložisko prehliadača ohlásilo chybu, preto sa teraz nedá nič zobraziť ani zapísať. Obnov obrazovku. Ak to nepomôže, zavri ostatné okná s touto aplikáciou a zapni prehliadač znova.',
    'The browser storage reported an error, so nothing can be shown or saved right now. Reload the screen. If that does not help, close the other windows with this app and start the browser again.',
  ))
