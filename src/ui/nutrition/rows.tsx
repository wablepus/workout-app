// The rows of the nutrition lists in one place: the list itself, a tappable row with values (the add sheet, "Čo sa ešte zmestí"),
// a row that opens an item (the settings lists) and a sample row (the walkthrough, only to look at).
import type { ReactNode } from 'react'

/** A list that runs from edge to edge of its sheet or card, with lines between the rows. */
export const List = ({ children, label }: { children: ReactNode; label?: string }) => (
  <ul aria-label={label} className="-mx-4 divide-y divide-slate-200 border-y border-slate-200 dark:divide-slate-800 dark:border-slate-800">{children}</ul>
)

/** One row of a list in a sheet: the name with the values (under the name when it is long) and a small line; the whole row is the tap target. */
export function Row({ title, sub, value, onClick, disabled }: { title: string; sub?: string; value?: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="flex min-h-14 w-full flex-col justify-center px-4 py-2 text-left active:bg-slate-100 disabled:opacity-60 dark:active:bg-slate-800">
      <span className="flex w-full flex-wrap items-baseline gap-x-3">
        <span className="min-w-0 break-words font-medium leading-snug">{title}</span>
        {value && <span className="ml-auto whitespace-nowrap text-sm font-medium tabular-nums">{value}</span>}
      </span>
      {sub && <span className="block text-sm text-slate-500 dark:text-slate-400">{sub}</span>}
    </button>
  )
}

/** One row of a settings list: the name and a small line under it, a chevron; the whole row is the tap target. */
export function ItemRow({ title, sub, onClick }: { title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-slate-100 dark:active:bg-slate-800">
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium leading-snug">{title}</span>
        <span className="block text-sm text-slate-500 dark:text-slate-400">{sub}</span>
      </span>
      <span aria-hidden="true" className="shrink-0 text-xl text-slate-400 dark:text-slate-500">›</span>
    </button>
  )
}

/** A row as in the add sheet: the name, a small line under it and the values on the right (a sample, not a button). */
export function SampleRow({ title, sub, value }: { title: string; sub: string; value: string }) {
  return (
    <div className="flex min-h-14 items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium leading-snug">{title}</span>
        <span className="block text-sm text-slate-500 dark:text-slate-400">{sub}</span>
      </span>
      <span className="shrink-0 whitespace-nowrap text-right text-sm font-medium tabular-nums">{value}</span>
    </div>
  )
}
