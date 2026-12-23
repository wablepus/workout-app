// How much of a food: a portion with a count, or grams (millilitres). Prefilled with the last amount, else the first portion
// (a plain volume is never chosen in advance), else 100 g; a live preview of the amount and its values. A typed amount out of range is said under the field and blocks the
// confirm (never silently replaced). The buttons sit right under the fields, so the keyboard does not hide them; a sheet of a
// fixed height (`frame`) gets them apart and docks them at its lower edge while the amount is a count of portions.
import { type ReactNode, useId, useState } from 'react'
import { useApp } from '../../app/context'
import { tr } from '../../core/i18n'
import { isVolumeLabel, portionLabel, portionText, snapshotOf, stateLabel, type FoodItem } from '../../core/nutrition/foods'
import type { FoodAmount, FoodSnapshot } from '../../core/nutrition/types'
import { fmtInt, fmtNum } from '../../core/text'
import { Btn, Chip, Muted, NumInput, Stepper } from '../kit'
import { amountPreview } from './texts'
import { useBusy } from './useBusy'

const MIN_AMOUNT = 1
const MAX_AMOUNT = 5000
type Choice = number | 'g' // index of a portion, or a free amount in grams (millilitres)

function start(item: FoodItem, initial: FoodAmount | null | undefined): { choice: Choice; count: number; grams: number | null } {
  // an amount logged before the labels were translated still finds its portion
  const last = initial?.portionLabel
  const i = last ? item.portions.findIndex((p) => p.label === last || p.label === portionLabel(last)) : -1
  if (i >= 0) return { choice: i, count: initial?.portionCount ?? 1, grams: initial?.grams ?? null }
  if (initial?.grams != null) return { choice: 'g', count: 1, grams: initial.grams }
  if (item.portions.length && !isVolumeLabel(item.portions[0].label)) return { choice: 0, count: 1, grams: null }
  return { choice: 'g', count: 1, grams: 100 }
}

/**
 * `frame`: the add sheet, whose height is fixed. It places the fields in its scrolling part and the buttons in its dock, where
 * "Hotovo" of the list is, so the main button does not jump between the two steps. `actions` is null while the amount is typed:
 * docked buttons would be behind the keyboard, so they stay right under the field (inside `fields`).
 */
export function AmountStep({ item, initial, confirmLabel, onConfirm, onBack, frame }: {
  item: FoodItem; initial?: FoodAmount | null; confirmLabel: string; onConfirm: (amount: FoodAmount, snapshot: FoodSnapshot) => void | Promise<unknown>; onBack: () => void
  frame?: (fields: ReactNode, actions: ReactNode | null) => ReactNode
}) {
  const { settings } = useApp()
  const id = useId()
  const init = start(item, initial)
  const [choice, setChoice] = useState<Choice>(init.choice)
  const [count, setCount] = useState(init.count)
  const [grams, setGrams] = useState<number | null>(init.grams ?? 100)
  const [outOfRange, setOutOfRange] = useState(false)
  const { busy, run } = useBusy()
  const unit = item.unit
  const portion = choice === 'g' ? null : item.portions[choice]
  const total = portion ? Math.round(portion.grams * count * 10) / 10 : grams
  const invalid = !portion && outOfRange
  const snapshot = !invalid && total != null && total > 0 ? snapshotOf(item, total) : null
  const state = stateLabel(item)
  const choices: [Choice, string][] = [...item.portions.map((p, i): [Choice, string] => [i, portionText(p, unit)]), ['g', unit === 'ml' ? tr('mililitre', 'millilitres') : tr('gramy', 'grams')]]
  const range = tr(`Zadaj ${fmtInt(MIN_AMOUNT)} až ${fmtInt(MAX_AMOUNT)} ${unit}.`, `Enter ${fmtInt(MIN_AMOUNT)} to ${fmtInt(MAX_AMOUNT)} ${unit}.`)

  const confirm = () => run(async () => {
    if (!snapshot || total == null) return
    const amount: FoodAmount = portion ? { grams: total, portionLabel: portion.label, portionCount: count } : { grams: total }
    if (unit === 'ml') amount.unit = 'ml'
    await onConfirm(amount, snapshot)
  })

  const actions = (
    <div className="flex gap-2">
      <Btn variant="secondary" size="lg" onClick={onBack}>{tr('Späť', 'Back')}</Btn>
      <Btn size="lg" className="flex-1" disabled={!snapshot || busy} onClick={() => void confirm()}>{confirmLabel}</Btn>
    </div>
  )
  // a count of portions is set with the two buttons of the stepper: no keyboard opens, so the buttons can be docked
  const docked = !!frame && !!portion
  const fields = (
    <div className="space-y-4">
      <div>
        <div className="text-lg font-semibold leading-snug">{item.name}</div>
        {state && <Muted>{state}</Muted>}
      </div>
      {item.portions.length > 0 && (
        <div>
          <div id={`${id}-choice`} className="mb-1 text-sm font-medium text-muted">{tr('Množstvo', 'Amount')}</div>
          <div role="radiogroup" aria-labelledby={`${id}-choice`} className="flex flex-wrap gap-2">
            {/* a long measure wraps inside its chip instead of running out of the sheet at a large text size */}
            {choices.map(([c, label]) => (
              <Chip key={String(c)} radio active={c === choice} className="min-h-12 max-w-full py-1" onClick={() => { setChoice(c); setOutOfRange(false) }}>
                <span className="block whitespace-normal leading-snug">{label}</span>
              </Chip>
            ))}
          </div>
        </div>
      )}
      {portion ? (
        <div>
          <div className="mb-1 text-sm font-medium text-muted">{tr('Počet porcií', 'Number of servings')}</div>
          <Stepper label={tr('Počet porcií', 'Number of servings')} value={count} onChange={setCount} step={0.5} min={0.5} max={20} format={(v) => `${fmtNum(v)} × ${portion.label}`} />
        </div>
      ) : (
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-muted">{tr(`Množstvo v ${unit}`, `Amount in ${unit}`)}</span>
          <NumInput className="w-full" value={grams} onChange={setGrams} min={MIN_AMOUNT} max={MAX_AMOUNT} step={0.1} ariaLabel={tr(`Množstvo v ${unit}`, `Amount in ${unit}`)} placeholder="100"
            onOutOfRange={setOutOfRange} describedBy={invalid ? `${id}-range` : undefined} />
          {invalid && <span id={`${id}-range`} role="alert" className="mt-1 block text-sm font-medium text-warn-ink">{range}</span>}
        </label>
      )}
      {!invalid && (
        <p className="text-base font-medium" aria-live="polite">
          {snapshot ? `${fmtNum(total ?? 0)} ${unit} · ${amountPreview(snapshot, settings.hideCalories, settings.nutritionMode === 'full')}` : range}
        </p>
      )}
      {!docked && actions}
    </div>
  )
  return frame ? frame(fields, docked ? actions : null) : fields
}
