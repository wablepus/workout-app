// The person's own food: a name, values per 100 g (from the label) and an optional portion (design doc 13, section 6.5).
// With hidden calories the energy field is not shown and the energy is computed from the macros. A number out of range is said
// under its field and blocks "Uložiť" (never silently replaced by the last valid value).
import { type ReactNode, useId, useState } from 'react'
import { useApp } from '../../app/context'
import { saveCustomFood } from '../../db/foodLogRepo'
import type { CustomFood } from '../../core/nutrition/types'
import { fmtInt } from '../../core/text'
import { Btn, Muted, Notice, NumInput } from '../kit'
import { errorText } from './texts'
import { useBusy } from './useBusy'

const MAX_KCAL_100 = 900
const MAX_G_100 = 100
const MAX_PORTION_G = 5000
const OPTIONAL = 'nepovinné'

function NumField({ label, unit, value, onChange, max, step, placeholder, onOutOfRange, out }: { label: string; unit: string; value: number | null; onChange: (v: number | null) => void; max: number; step?: number; placeholder?: string; onOutOfRange: (out: boolean) => void; out: boolean }) {
  const id = useId()
  return (
    <label className="min-w-28 flex-1">
      <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>
      <NumInput className="w-full" value={value} onChange={onChange} min={0} max={max} step={step} placeholder={placeholder} ariaLabel={placeholder === OPTIONAL ? `${label}, ${OPTIONAL}` : label}
        onOutOfRange={onOutOfRange} describedBy={out ? id : undefined} />
      {out && <span id={id} role="alert" className="mt-1 block text-sm font-medium text-amber-900 dark:text-amber-200">{`Zadaj 0 až ${fmtInt(max)} ${unit}.`}</span>}
    </label>
  )
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="space-y-2">
    <legend className="mb-1 text-base font-semibold">{title}</legend>
    <div className="flex flex-wrap gap-3">{children}</div>
  </fieldset>
)

export function CustomFoodForm({ initial, initialName, onSaved, onCancel }: { initial?: CustomFood; initialName?: string; onSaved: (food: CustomFood) => void; onCancel: () => void }) {
  const { settings, rules } = useApp()
  const id = useId()
  const hide = settings.hideCalories
  const p = initial?.per100g
  const [name, setName] = useState(initial?.nameSk ?? initialName ?? '')
  const [kcal, setKcal] = useState<number | null>(p?.kcal ?? null)
  const [protein, setProtein] = useState<number | null>(p?.protein ?? null)
  const [carbs, setCarbs] = useState<number | null>(p?.carbs ?? null)
  const [fat, setFat] = useState<number | null>(p?.fat ?? null)
  const [fiber, setFiber] = useState<number | null>(p?.fiber ?? null)
  const [portionLabel, setPortionLabel] = useState(initial?.portions[0]?.labelSk ?? '')
  const [portionG, setPortionG] = useState<number | null>(initial?.portions[0]?.grams ?? null)
  const [error, setError] = useState('')
  const [outFields, setOutFields] = useState<Record<string, boolean>>({})
  const { busy, run } = useBusy()
  const anyOut = Object.entries(outFields).some(([k, v]) => v && !(hide && k === 'kcal'))
  /** Props of a number field: its value, its setter and its out-of-range state. */
  const num = (key: string, value: number | null, set: (v: number | null) => void) => ({ value, onChange: set, out: !!outFields[key], onOutOfRange: (o: boolean) => setOutFields((f) => (f[key] === o ? f : { ...f, [key]: o })) })

  async function save() {
    if (busy || anyOut) return
    if (!name.trim()) return setError('Zadaj názov potraviny.')
    if (protein == null || carbs == null || fat == null || (!hide && kcal == null)) return setError(hide ? 'Vyplň bielkoviny, sacharidy a tuky na 100 g. Nájdeš ich na obale.' : 'Vyplň kalórie, bielkoviny, sacharidy a tuky na 100 g. Nájdeš ich na obale.')
    if (!!portionLabel.trim() !== (portionG != null && portionG > 0)) return setError('Pri porcii vyplň názov aj gramy, alebo nechaj obe polia prázdne.')
    const k = rules.nutrition.kcalPerG
    // an own food edited with hidden calories keeps its energy from the label while the macros stay the same
    const sameMacros = p != null && p.protein === protein && p.carbs === carbs && p.fat === fat
    const energy = !hide ? (kcal as number) : sameMacros ? p.kcal : Math.round(protein * k.protein + carbs * k.carbs + fat * k.fat)
    setError('')
    await run(async () => {
      const food = await saveCustomFood({
        id: initial?.id,
        nameSk: name.trim(),
        per100g: { kcal: energy, protein, carbs, fat, ...(fiber != null ? { fiber } : {}) },
        portions: portionLabel.trim() && portionG ? [{ labelSk: portionLabel.trim(), grams: portionG }] : [],
      })
      onSaved(food)
    }, (e) => setError(errorText(e)))
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <label className="block" htmlFor={`${id}-name`}>
        <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Názov</span>
        <input id={`${id}-name`} className="w-full" value={name} maxLength={80} placeholder="napríklad Ryža basmati z Lidla" onChange={(e) => { setName(e.target.value); setError('') }} />
      </label>
      <Group title="Na 100 g (z obalu)">
        {!hide && <NumField label="Kalórie (kcal)" unit="kcal" {...num('kcal', kcal, setKcal)} max={MAX_KCAL_100} />}
        <NumField label="Bielkoviny (g)" unit="g" {...num('protein', protein, setProtein)} max={MAX_G_100} step={0.1} />
        <NumField label="Sacharidy (g)" unit="g" {...num('carbs', carbs, setCarbs)} max={MAX_G_100} step={0.1} />
        <NumField label="Tuky (g)" unit="g" {...num('fat', fat, setFat)} max={MAX_G_100} step={0.1} />
        <NumField label="Vláknina (g)" unit="g" {...num('fiber', fiber, setFiber)} max={MAX_G_100} step={0.1} placeholder={OPTIONAL} />
      </Group>
      <Group title="Porcia (nepovinné)">
        <label className="min-w-36 flex-[2]" htmlFor={`${id}-portion`}>
          <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Názov porcie</span>
          <input id={`${id}-portion`} className="w-full" value={portionLabel} maxLength={40} placeholder="1 ks" onChange={(e) => setPortionLabel(e.target.value)} />
        </label>
        <NumField label="Gramy" unit="g" {...num('portion', portionG, setPortionG)} max={MAX_PORTION_G} placeholder="120" />
      </Group>
      {hide && <Muted>Kalórie aplikácia dopočíta z bielkovín, sacharidov a tukov.</Muted>}
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex gap-2">
        <Btn variant="secondary" size="lg" onClick={onCancel}>Späť</Btn>
        <Btn type="submit" size="lg" className="flex-1" disabled={busy || anyOut}>Uložiť</Btn>
      </div>
    </form>
  )
}
