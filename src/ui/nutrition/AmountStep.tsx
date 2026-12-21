// How much of a food: a portion with a count, or grams (millilitres). Prefilled with the last amount, else the first portion,
// else 100 g; a live preview of the amount and its values. A typed amount out of range is said under the field and blocks the
// confirm (never silently replaced). The confirm button sits right under the fields, so the keyboard does not hide it.
import { useId, useState } from 'react'
import { useApp } from '../../app/context'
import { portionText, snapshotOf, STATE_LABEL, type FoodItem } from '../../core/nutrition/foods'
import type { FoodAmount, FoodSnapshot } from '../../core/nutrition/types'
import { fmtInt, fmtNum } from '../../core/text'
import { Btn, ChoiceChips, Muted, NumInput, Stepper } from '../kit'
import { amountPreview } from './texts'
import { useBusy } from './useBusy'

const MIN_AMOUNT = 1
const MAX_AMOUNT = 5000
type Choice = number | 'g' // index of a portion, or a free amount in grams (millilitres)

function start(item: FoodItem, initial: FoodAmount | null | undefined): { choice: Choice; count: number; grams: number | null } {
  const i = initial?.portionLabel ? item.portions.findIndex((p) => p.label === initial.portionLabel) : -1
  if (i >= 0) return { choice: i, count: initial?.portionCount ?? 1, grams: initial?.grams ?? null }
  if (initial?.grams != null) return { choice: 'g', count: 1, grams: initial.grams }
  if (item.portions.length) return { choice: 0, count: 1, grams: null }
  return { choice: 'g', count: 1, grams: 100 }
}

export function AmountStep({ item, initial, confirmLabel, onConfirm, onBack }: { item: FoodItem; initial?: FoodAmount | null; confirmLabel: string; onConfirm: (amount: FoodAmount, snapshot: FoodSnapshot) => void | Promise<unknown>; onBack: () => void }) {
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
  const state = item.state ? STATE_LABEL[item.state] : null
  const range = `Zadaj ${fmtInt(MIN_AMOUNT)} až ${fmtInt(MAX_AMOUNT)} ${unit}.`

  const confirm = () => run(async () => {
    if (!snapshot || total == null) return
    const amount: FoodAmount = portion ? { grams: total, portionLabel: portion.label, portionCount: count } : { grams: total }
    if (unit === 'ml') amount.unit = 'ml'
    await onConfirm(amount, snapshot)
  })

  return (
    <div className="space-y-4">
      <div>
        <div className="text-lg font-semibold leading-snug">{item.name}</div>
        {state && <Muted>{state}</Muted>}
      </div>
      {item.portions.length > 0 && (
        <ChoiceChips label="Množstvo" value={choice} onChange={(c) => { setChoice(c); setOutOfRange(false) }}
          options={[...item.portions.map((p, i) => [i, portionText(p, unit)] as const), ['g', unit === 'ml' ? 'mililitre' : 'gramy'] as const]} />
      )}
      {portion ? (
        <div>
          <div className="mb-1 text-sm font-medium text-slate-600 dark:text-slate-300">Počet porcií</div>
          <Stepper label="Počet porcií" value={count} onChange={setCount} step={0.5} min={0.5} max={20} format={(v) => `${fmtNum(v)} × ${portion.label}`} />
        </div>
      ) : (
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">{`Množstvo v ${unit}`}</span>
          <NumInput className="w-full" value={grams} onChange={setGrams} min={MIN_AMOUNT} max={MAX_AMOUNT} step={0.1} ariaLabel={`Množstvo v ${unit}`} placeholder="100"
            onOutOfRange={setOutOfRange} describedBy={invalid ? `${id}-range` : undefined} />
          {invalid && <span id={`${id}-range`} role="alert" className="mt-1 block text-sm font-medium text-amber-900 dark:text-amber-200">{range}</span>}
        </label>
      )}
      {!invalid && (
        <p className="text-base font-medium" aria-live="polite">
          {snapshot ? `${fmtNum(total ?? 0)} ${unit} · ${amountPreview(snapshot, settings.hideCalories, settings.nutritionMode === 'full')}` : range}
        </p>
      )}
      <div className="flex gap-2">
        <Btn variant="secondary" size="lg" onClick={onBack}>Späť</Btn>
        <Btn size="lg" className="flex-1" disabled={!snapshot || busy} onClick={() => void confirm()}>{confirmLabel}</Btn>
      </div>
    </div>
  )
}
