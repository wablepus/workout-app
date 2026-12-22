// The rows of the nutrition lists in one place: the list itself, a tappable row with values (the add sheet, "Čo sa ešte zmestí"),
// a row that opens an item (the settings lists) and a sample row (the walkthrough, only to look at).
import type { ReactNode } from 'react'
import { Icon } from '../icons'

/** A list that runs from edge to edge of its sheet or card, with lines between the rows. */
export const List = ({ children, label }: { children: ReactNode; label?: string }) => (
  <ul aria-label={label} className="-mx-4 divide-y divide-line border-y border-line">{children}</ul>
)

/** The one template of the food rows: the name, under it one quiet line with the amount and the values (a line never starts with "·"). */
function FoodText({ title, sub, value }: { title: string; sub?: string; value?: string }) {
  const line = [sub, value].filter(Boolean).join(' · ').replaceAll(' · ', '\u00a0· ')
  return (
    <>
      <span className="block break-words font-medium leading-snug">{title}</span>
      {line && <span className="block break-words text-sm tabular-nums text-muted">{line}</span>}
    </>
  )
}

/** One row of a list in a sheet: `sub` (the amount or the kind) and `value` (the energy) share the second line; the whole row is the tap target. */
export function Row({ title, sub, value, onClick, disabled }: { title: string; sub?: string; value?: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="flex min-h-14 w-full flex-col justify-center px-4 py-2 text-left active:bg-well disabled:text-muted">
      <FoodText title={title} sub={sub} value={value} />
    </button>
  )
}

/** One row of a settings list: the name and a small line under it, a chevron; the whole row is the tap target. */
export function ItemRow({ title, sub, onClick }: { title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-well">
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium leading-snug">{title}</span>
        <span className="block text-sm text-muted">{sub}</span>
      </span>
      <Icon name="chevron-right" className="h-5 w-5 text-muted" />
    </button>
  )
}

/** A row as in the add sheet (a sample, not a button). */
export function SampleRow({ title, sub, value }: { title: string; sub: string; value: string }) {
  return (
    <div className="flex min-h-14 flex-col justify-center py-2">
      <FoodText title={title} sub={sub} value={value} />
    </div>
  )
}
