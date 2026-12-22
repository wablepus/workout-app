// Hmotnosť: log today's weight, the chart with a range, the average and the rate, and the list of weigh-ins (edit, delete, add an older one).
// A failed write is said in plain Slovak (errorText) where it happened; a disabled "Uložiť" says under it what is missing.
import { useId, useState } from 'react'
import { useApp } from '../../app/context'
import { back } from '../../app/router'
import type { WeightEntry } from '../../db/db'
import { deleteWeight, restoreWeight, saveWeight } from '../../db/weightRepo'
import { WEIGHT_INPUT_KG } from '../../core/nutrition/types'
import { parseDay } from '../../core/text'
import { WEEKDAY_NAME, WEEKDAY_SHORT } from '../../core/week'
import { Btn, Card, CardTitle, ChoiceChips, DangerAction, Field, Muted, Notice, NumInput, Page, Sheet, Snackbar } from '../kit'
import { useNutrition } from '../nutrition/useNutrition'
import { WeightChart } from '../nutrition/WeightChart'
import { WeightQuickAdd } from '../nutrition/WeightQuickAdd'
import { TrendSummary } from '../nutrition/WeightTrendCard'
import { errorText, fmtDayMonthYear, fmtWeight, hiddenWeightText } from '../nutrition/texts'
import { PREGNANCY_TEXT, UNDER18_TEXT } from '../nutrition/GateCards'

const RANGES = [[28, '4 týždne'], [91, '3 mesiace'], [0, 'Všetko']] as const
const PAGE = 30

/** Monday = 0 */
const weekdayIndex = (d: string) => (parseDay(d).getDay() + 6) % 7
/** "pondelok 20. 12. 2026" */
const dayLabel = (d: string) => `${WEEKDAY_NAME[weekdayIndex(d)]} ${fmtDayMonthYear(d)}`

export function Weight() {
  const { settings, rules } = useApp()
  const n = useNutrition()
  const id = useId()
  const [range, setRange] = useState<(typeof RANGES)[number][0]>(28)
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState<WeightEntry | null>(null)
  const [editKg, setEditKg] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [addDate, setAddDate] = useState('')
  const [addKg, setAddKg] = useState<number | null>(null)
  const [undo, setUndo] = useState<WeightEntry | null>(null)
  const [error, setError] = useState('') // a failed write inside the open sheet
  const [message, setMessage] = useState('') // a failed undo
  const hidden = settings.hideWeight
  const today = n.today
  const list = [...n.weighIns].reverse()
  const blocked = n.gates.module === 'under18' || n.gates.module === 'pregnancy'

  const openEdit = (w: WeightEntry) => { setEditing(w); setEditKg(hidden ? null : w.kg); setError('') }
  const openAdd = () => { setAdding(true); setAddDate(''); setAddKg(null); setError('') }
  const kgOk = (v: number | null): v is number => v != null && v >= WEIGHT_INPUT_KG.min && v <= WEIGHT_INPUT_KG.max
  const addOk = !!addDate && addDate <= today && kgOk(addKg)
  // why "Uložiť" is disabled, said under the button ('' when it is not)
  const addMissing = !addDate ? (kgOk(addKg) ? 'Ešte vyber dátum.' : 'Ešte vyber dátum a zadaj hmotnosť.')
    : addDate > today ? 'Dátum je v budúcnosti. Vyber dnešný alebo starší deň.'
    : kgOk(addKg) ? '' : 'Ešte zadaj hmotnosť.'
  const editMissing = !kgOk(editKg) ? (hidden ? 'Zadaj novú hodnotu.' : 'Zadaj hmotnosť.') : !hidden && editKg === editing?.kg ? 'Zmeň hodnotu, potom ju môžeš uložiť.' : ''
  async function saveEdit() {
    if (!editing || !kgOk(editKg)) return
    try { await saveWeight(Math.round(editKg * 10) / 10, editing.date) } catch (e) { setError(errorText(e)); return }
    setEditing(null)
  }
  async function remove() {
    if (!editing) return
    const old = editing
    try { await deleteWeight(old.id) } catch (e) { setError(errorText(e)); return }
    setEditing(null)
    setUndo(old)
  }
  async function saveAdd() {
    if (!addOk) return
    try { await saveWeight(Math.round(addKg * 10) / 10, addDate) } catch (e) { setError(errorText(e)); return }
    setAdding(false)
  }

  if (blocked) return <Page title="Hmotnosť" onBack={() => back('/')}><Card><p>{n.gates.module === 'under18' ? UNDER18_TEXT : PREGNANCY_TEXT}</p></Card></Page>
  return (
    <Page title="Hmotnosť" onBack={() => back('/strava')}>
      <Card>
        <CardTitle className="mb-2">Dnešná hmotnosť</CardTitle>
        <WeightQuickAdd primary label="Dnešná hmotnosť v kg" />
        <Muted className="mt-2">Váž sa ráno po toalete, ideálne denne, aspoň {rules.nutrition.trend.weighInsPerWeek} razy týždenne.</Muted>
      </Card>
      {hidden && <Notice>{hiddenWeightText(settings.nutritionSafety?.edHistory ?? false)}</Notice>}
      {!n.loading && !list.length && <Card><Muted>Zapíš prvé váženie a o pár dní tu uvidíš trend.</Muted></Card>}
      {!hidden && !n.loading && list.length > 0 && (
        <Card className="space-y-3">
          <CardTitle>Trend</CardTitle>
          <ChoiceChips label="Obdobie" options={RANGES} value={range} onChange={setRange} />
          <WeightChart entries={n.weighIns} alpha={rules.nutrition.trend.ewmaAlpha} days={range || null} />
          <TrendSummary weighIns={n.weighIns} target={n.visibleTarget} targets={n.targets} today={n.today} />
        </Card>
      )}
      {list.length > 0 && (
        <Card className="overflow-hidden p-0">
          <CardTitle className="px-4 pt-4">Váženia</CardTitle>
          <Muted className="px-4">Ťuknutím váženie upravíš alebo zmažeš.</Muted>
          {/* one table on the card surface: hairlines between the rows, the weekday, the date and the value each in its own column */}
          <ul className="mt-2 divide-y divide-line border-t border-line">
            {list.slice(0, limit).map((w) => {
              const value = hidden ? 'zapísané' : fmtWeight(w.kg)
              return (
                <li key={w.id}>
                  {/* the short weekday keeps the dates in one column; the full day is in the accessible name and in the sheet */}
                  <button type="button" aria-label={`${dayLabel(w.date)}, ${value}`} className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left focus-visible:-outline-offset-2 active:bg-well" onClick={() => openEdit(w)}>
                    <span className="w-8 shrink-0 text-muted">{WEEKDAY_SHORT[weekdayIndex(w.date)]}</span>
                    <span className="min-w-0 flex-1">{fmtDayMonthYear(w.date)}</span>
                    <span className="shrink-0 whitespace-nowrap text-right font-semibold tabular-nums">{value}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {list.length > limit && <div className="border-t border-line px-4 py-1"><Btn variant="ghost" className="w-full" onClick={() => setLimit(limit + PAGE)}>Zobraziť staršie</Btn></div>}
        </Card>
      )}
      <Btn variant="secondary" size="lg" className="w-full" onClick={openAdd}>Pridať staršie váženie</Btn>

      <Sheet open={editing != null} onClose={() => setEditing(null)} title={editing ? `Váženie ${dayLabel(editing.date)}` : ''}>
        <div className="space-y-3">
          <Field label="Hmotnosť (kg)"><NumInput className="w-full" step={0.1} min={WEIGHT_INPUT_KG.min} max={WEIGHT_INPUT_KG.max} unit="kg" value={editKg} onChange={setEditKg} placeholder={hidden ? 'nová hodnota v kg' : 'kg'} ariaLabel="Hmotnosť v kg" /></Field>
          {error && <Notice tone="danger">{error}</Notice>}
          <Btn size="lg" className="w-full" disabled={!!editMissing} aria-describedby={editMissing ? `${id}-edit` : undefined} onClick={() => void saveEdit()}>Uložiť</Btn>
          {editMissing && <p id={`${id}-edit`} className="text-sm text-muted">{editMissing}</p>}
        </div>
        <DangerAction label="Zmazať váženie" question="Zmazať toto váženie? Hneď potom ho môžeš vrátiť." confirm="Zmazať" onConfirm={() => void remove()} />
      </Sheet>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Staršie váženie">
        <div className="space-y-3">
          <Field label="Dátum"><input type="date" className="w-full" max={today} value={addDate} onChange={(e) => setAddDate(e.target.value)} /></Field>
          <Field label="Hmotnosť (kg)"><NumInput className="w-full" step={0.1} min={WEIGHT_INPUT_KG.min} max={WEIGHT_INPUT_KG.max} unit="kg" value={addKg} onChange={setAddKg} placeholder="kg" ariaLabel="Hmotnosť v kg" /></Field>
          <Muted>Ak v ten deň už váženie máš, nová hodnota ho nahradí.</Muted>
          {error && <Notice tone="danger">{error}</Notice>}
          <Btn size="lg" className="w-full" disabled={!addOk} aria-describedby={addMissing ? `${id}-add` : undefined} onClick={() => void saveAdd()}>Uložiť</Btn>
          {addMissing && <p id={`${id}-add`} className="text-sm text-muted">{addMissing}</p>}
        </div>
      </Sheet>

      {undo && <Snackbar text={`Váženie ${dayLabel(undo.date)} je zmazané.`} action="Vrátiť" onAction={() => { void restoreWeight(undo).catch((e: unknown) => setMessage(errorText(e))); setUndo(null) }} onDone={() => setUndo(null)} />}
      {/* an error is not a snackbar: it stays until it is closed */}
      {message && <Notice tone="danger"><span className="flex items-start gap-2"><span className="min-w-0 flex-1" role="alert">{message}</span><Btn variant="ghost" size="sm" className="-my-2 shrink-0" onClick={() => setMessage('')}>Zavrieť</Btn></span></Notice>}
    </Page>
  )
}
