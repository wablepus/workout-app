// Structure without frames for the home screens (Today, Strava): a headed section under one hairline, a row that opens and a list of
// rows. A Card stays for what needs a decision now; everything else is one of these.
import { type ReactNode, useId } from 'react'
import { CardTitle, cx } from './kit'
import { Icon } from './icons'

export const HAIRLINE = 'border-t border-line'

/** `lead`: the first section of a screen, without the line above it. `right`: a number or a small action next to the title. */
export function Section({ title, right, lead, children }: { title: string; right?: ReactNode; lead?: boolean; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={lead ? undefined : cx('mt-6 pt-4', HAIRLINE)}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3">
        <CardTitle id={id}>{title}</CardTitle>
        {right}
      </div>
      {children}
    </section>
  )
}

/**
 * One row that opens what is rarely needed, in place. `heading`: the label is a section heading of the screen.
 * The chevron points down and turns up when the row is open; a chevron to the right is kept for rows that open a sheet or go to
 * another screen (ListRow).
 */
export function Disclosure({ label, value, heading, children }: { label: string; value?: string; heading?: boolean; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="-mx-4 flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2 focus-visible:-outline-offset-2 active:bg-well-press [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          {heading ? <CardTitle>{label}</CardTitle> : <span className="block text-base">{label}</span>}
          {value && <span className="block break-words text-sm text-muted">{value}</span>}
        </span>
        <Icon name="chevron-down" className="h-5 w-5 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-3 pt-1">{children}</div>
    </details>
  )
}

/** ListRow items of the kit from edge to edge of the page, with a hairline above. */
export const RowList = ({ children }: { children: ReactNode }) => (
  <div className="-mx-4 divide-y divide-line border-t border-line">{children}</div>
)
