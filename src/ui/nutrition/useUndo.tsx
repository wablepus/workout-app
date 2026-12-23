// The "Vrátiť" bar after a write (design doc 13, section 6.10: everything can be undone). One offer at a time per screen or sheet.
// After "Vrátiť" the same place says for a few seconds what was taken back ("Vrátené: Banán"), so an undo by a slip of the thumb
// does not pass unnoticed. A failure is not a bar that leaves by itself: it is a danger notice that stays until it is closed
// (DESIGN.md, Snackbar). In a dock the notice takes the place of the bar; a screen whose bar floats over the page shows it in the
// page instead, above its list (`error` of the hook with `ErrorNotice`, and `errorInPage` on the bar).
import { useCallback, useEffect, useRef, useState } from 'react'
import { tr } from '../../core/i18n'
import { Snackbar } from '../kit'
import { Icon } from '../icons'
import { errorText, UNDONE } from './texts'

/** The label of every undo: "Späť" is kept for a step back in navigation. */
const UNDO_LABEL = tr('Vrátiť', 'Undo')
/** How long the status after an undo stays (as the short messages of a workout). */
const STATUS_MS = 5000

export interface UndoOffer {
  id: number
  text: string
  /** the undo as the caller gave it; a sheet that closes hands it over to the bar of its host */
  run?: () => Promise<unknown>
  /** the status after the undo, e.g. "Vrátené: Banán" */
  undone?: string
  /**
   * missing: a write with its "Vrátiť" (or a plain message); 'busy': its undo is running (the bar keeps its place without the
   * button); 'undone': the status after the undo; 'error': an undo that failed
   */
  kind?: 'busy' | 'undone' | 'error'
  /** runs the undo once and puts its result in the place of the offer (set by `useUndo`) */
  apply?: () => void
}
/** Offers an undo (or only a message when `run` is missing). `undone`: what the bar says after the undo. */
export type OfferUndo = (text: string, run?: () => Promise<unknown>, undone?: string) => void

/** `error`: the text of an undo that failed, for a host that shows it in the page (else ''). */
export function useUndo(): { offer: UndoOffer | null; error: string; show: OfferUndo; clear: () => void } {
  const [offer, setOffer] = useState<UndoOffer | null>(null)
  const seq = useRef(0)
  const show = useCallback<OfferUndo>((text, run, undone) => {
    const id = ++seq.current
    const apply = run && (() => {
      // the button leaves at once, so a second tap finds nothing to run; the text keeps the place of the bar until the result is known
      setOffer((cur) => (cur?.id === id ? { id, text, kind: 'busy' } : cur))
      void Promise.resolve().then(run).then(() => {
        // a write made meanwhile keeps its own offer: the status is only a note
        const status: UndoOffer = { id: ++seq.current, kind: 'undone', text: undone ?? UNDONE }
        setOffer((cur) => (cur == null || cur.id === id ? status : cur))
      }, (e: unknown) => setOffer({ id: ++seq.current, kind: 'error', text: errorText(e) }))
    })
    setOffer({ id, text, run, undone, apply })
  }, [])
  const clear = useCallback(() => setOffer(null), [])
  return { offer, error: offer?.kind === 'error' ? offer.text : '', show, clear }
}

/**
 * A failure that stays until it is closed: the danger notice of the kit with a close button. It scrolls into view when it appears,
 * so a failure above or below the visible part of a long page is not missed (the margins clear the fixed bars of the screen).
 */
export function ErrorNotice({ text, onClose }: { text: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }) }, [text])
  return (
    <div ref={ref} role="alert" className="flex scroll-mb-36 scroll-mt-3 items-center gap-1 rounded-xl bg-danger-soft py-1 pl-3 pr-1 text-sm text-danger-ink ring-1 ring-danger-line">
      <span className="min-w-0 flex-1 break-words py-2">{text}</span>
      <button type="button" aria-label={tr('Zavrieť hlásenie', 'Close message')} onClick={onClose} className="grid h-12 w-12 shrink-0 place-items-center rounded-xl active:bg-danger-line">
        <Icon name="close" className="h-5 w-5" />
      </button>
    </div>
  )
}

/**
 * The bar itself; a new offer restarts the timer (the key), "Vrátiť" runs the undo once. An undo that failed is a notice in the
 * place of the bar: in line inside a dock, else fixed where the bar was. `errorInPage`: the host shows that notice in its page
 * (`error` of the hook), so the bar leaves it out and nothing that stays lies over the content.
 */
export function UndoBar({ offer, onDone, inline, errorInPage }: { offer: UndoOffer | null; onDone: () => void; inline?: boolean; errorInPage?: boolean }) {
  if (!offer) return null
  if (offer.kind === 'error') {
    if (errorInPage) return null
    const notice = <ErrorNotice text={offer.text} onClose={onDone} />
    return inline ? notice : (
      <div className="fixed inset-x-0 bottom-[calc(7rem+env(safe-area-inset-bottom))] z-30 px-4">
        <div className="mx-auto max-w-xl rounded-xl shadow-float">{notice}</div>
      </div>
    )
  }
  return (
    <Snackbar key={offer.id} inline={inline} text={offer.text} ms={offer.kind === 'undone' ? STATUS_MS : undefined} action={offer.apply ? UNDO_LABEL : undefined}
      onDone={onDone} onAction={offer.apply} />
  )
}
