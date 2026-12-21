// The "Späť" bar after a write (design doc 13, section 6.10: everything can be undone). One offer at a time per screen or sheet.
// An undo that fails says so in the same bar (in plain Slovak, `errorText`) instead of failing silently.
import { useCallback, useRef, useState } from 'react'
import { Snackbar } from '../kit'
import { errorText } from './texts'

export interface UndoOffer { id: number; text: string; run?: () => Promise<unknown> }
/** Offers an undo (or only a message when `run` is missing). */
export type OfferUndo = (text: string, run?: () => Promise<unknown>) => void

export function useUndo(): { offer: UndoOffer | null; show: OfferUndo; clear: () => void } {
  const [offer, setOffer] = useState<UndoOffer | null>(null)
  const seq = useRef(0)
  const show = useCallback<OfferUndo>((text, run) => setOffer({
    id: ++seq.current, text,
    run: run && (async () => { try { await run() } catch (e) { setOffer({ id: ++seq.current, text: errorText(e) }) } }),
  }), [])
  const clear = useCallback(() => setOffer(null), [])
  return { offer, show, clear }
}

/** The bar itself; a new offer restarts the timer (the key), "Späť" runs the undo once. */
export function UndoBar({ offer, onDone, inline }: { offer: UndoOffer | null; onDone: () => void; inline?: boolean }) {
  if (!offer) return null
  const run = offer.run
  return (
    <Snackbar key={offer.id} inline={inline} text={offer.text} action={run ? 'Späť' : undefined} onDone={onDone}
      onAction={() => { onDone(); if (run) void run() }} />
  )
}
