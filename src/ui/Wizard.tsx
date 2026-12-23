// Parts shared by the step wizards (first-run setup, nutrition setup): the progress bar and the step buttons.
import type { ReactNode } from 'react'
import { fromCount } from '../core/text'
import { tr } from '../core/i18n'
import { cx } from './kit'

/** Segmented progress with "Step N of M" under it. */
export function StepProgress({ step, total, label }: { step: number; total: number; label: string }) {
  const of = fromCount(total)
  return (
    <>
      <div className="-mt-1 flex gap-1" role="progressbar" aria-label={label} aria-valuemin={1} aria-valuemax={total} aria-valuenow={step + 1} aria-valuetext={tr(`Krok ${step + 1} ${of} ${total}`, `Step ${step + 1} of ${total}`)}>
        {Array.from({ length: total }, (_, k) => <div key={k} className={cx('h-2 flex-1 rounded-full', k <= step ? 'bg-coal' : 'bg-well')} />)}
      </div>
      <p className="text-sm text-muted">{tr(`Krok ${step + 1} ${of} ${total}`, `Step ${step + 1} of ${total}`)}</p>
    </>
  )
}

/**
 * Step buttons. A long step keeps them in a bar at the bottom of the screen. The short steps put them right after
 * their content: a sticky bar there covered the lower edge of the pelvis chips at a larger text size or on a shorter phone,
 * and a tap on that edge landed on the bar (the "Neviem" tap that missed).
 */
export function StepBar({ children, sticky }: { children: ReactNode; sticky?: boolean }) {
  // -mb-24 takes up the bottom padding of the page (there is no bottom navigation during a wizard)
  if (!sticky) return <div className="flex gap-2 pt-2">{children}</div>
  return <div className="sticky bottom-0 z-10 -mx-4 -mb-24 flex gap-2 border-t border-line bg-ground px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">{children}</div>
}
