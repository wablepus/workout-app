// Hmotnosť: log today's weight, the chart with a range, the average and the rate, and the list of weigh-ins (edit, delete, add an older one).
// A failed write is said in plain Slovak (errorText) where it happened; a disabled "Uložiť" says under it what is missing.
import { useId, useState } from 'react'
import { useApp } from '../../app/context'
import { back } from '../../app/router'
import { tr } from '../../core/i18n'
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

const RANGES = [[28, tr('4 týždne', '4 weeks')], [91, tr('3 mesiace', '3 months')], [0, tr('Všetko', 'All')]] as const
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
  const addMissing = !addDate ? (kgOk(addKg) ? tr('Ešte vyber dátum.', 'Choose a date first.') : tr('Ešte vyber dátum a zadaj hmotnosť.', 'Choose a date and enter the weight first.'))
    : addDate > today ? tr('Dátum je v budúcnosti. Vyber dnešný alebo starší deň.', 'The date is in the future. Choose today or an earlier day.')
    : kgOk(addKg) ? '' : tr('Ešte zadaj hmotnosť.', 'Enter the weight first.')
  const editMissing = !kgOk(editKg) ? (hidden ? tr('Zadaj novú hodnotu.', 'Enter a new value.') : tr('Zadaj hmotnosť.', 'Enter the weight.')) : !hidden && editKg === editing?.kg ? tr('Zmeň hodnotu, potom ju môžeš uložiť.', 'Change the value, then you can save it.') : ''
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

  if (blocked) return <Page title={tr('Hmotnosť', 'Weight')} onBack={() => back('/')}><Card><p>{n.gates.module === 'under18' ? UNDER18_TEXT : PREGNANCY_TEXT}</p></Card></Page>
  return (
    <Page title={tr('Hmotnosť', 'Weight')} onBack={() => back('/strava')}>
      <Card>
        <CardTitle className="mb-2">{tr('Dnešná hmotnosť', "Today's weight")}</CardTitle>
        <WeightQuickAdd primary label={tr('Dnešná hmotnosť v kg', "Today's weight in kg")} />
        <Muted className="mt-2">{tr(`Váž sa ráno po toalete, ideálne denne, aspoň ${rules.nutrition.trend.weighInsPerWeek} razy týždenne.`, `Weigh yourself in the morning after using the toilet, ideally every day, at least ${rules.nutrition.trend.weighInsPerWeek} times a week.`)}</Muted>
      </Card>
      {hidden && <Notice>{hiddenWeightText(settings.nutritionSafety?.edHistory ?? false)}</Notice>}
      {!n.loading && !list.length && <Card><Muted>{tr('Zapíš prvé váženie a o pár dní tu uvidíš trend.', 'Log your first weigh-in and in a few days you will see the trend here.')}</Muted></Card>}
      {!hidden && !n.loading && list.length > 0 && (
        <Card className="space-y-3">
          <CardTitle>Trend</CardTitle> {/* i18n-ok */}
          <ChoiceChips label={tr('Obdobie', 'Period')} options={RANGES} value={range} onChange={setRange} />
          <WeightChart entries={n.weighIns} alpha={rules.nutrition.trend.ewmaAlpha} days={range || null} />
          <TrendSummary weighIns={n.weighIns} target={n.visibleTarget} targets={n.targets} today={n.today} />
        </Card>
      )}
      {list.length > 0 && (
        <Card className="overflow-hidden p-0">
          <CardTitle className="px-4 pt-4">{tr('Váženia', 'Weigh-ins')}</CardTitle>
          <Muted className="px-4">{tr('Ťuknutím váženie upravíš alebo zmažeš.', 'Tap a weigh-in to edit or delete it.')}</Muted>
          {/* one table on the card surface: hairlines between the rows, the weekday, the date and the value each in its own column */}
          <ul className="mt-2 divide-y divide-line border-t border-line">
            {list.slice(0, limit).map((w) => {
              const value = hidden ? tr('zapísané', 'logged') : fmtWeight(w.kg)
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
          {list.length > limit && <div className="border-t border-line px-4 py-1"><Btn variant="ghost" className="w-full" onClick={() => setLimit(limit + PAGE)}>{tr('Zobraziť staršie', 'Show older')}</Btn></div>}
        </Card>
      )}
      <Btn variant="secondary" size="lg" className="w-full" onClick={openAdd}>{tr('Pridať staršie váženie', 'Add an older weigh-in')}</Btn>

      <Sheet open={editing != null} onClose={() => setEditing(null)} title={editing ? tr(`Váženie ${dayLabel(editing.date)}`, `Weigh-in of ${dayLabel(editing.date)}`) : ''}>
        <div className="space-y-3">
          <Field label={tr('Hmotnosť (kg)', 'Weight (kg)')}><NumInput className="w-full" step={0.1} min={WEIGHT_INPUT_KG.min} max={WEIGHT_INPUT_KG.max} unit="kg" value={editKg} onChange={setEditKg} placeholder={hidden ? tr('nová hodnota v kg', 'new value in kg') : 'kg'} ariaLabel={tr('Hmotnosť v kg', 'Weight in kg')} /></Field>
          {error && <Notice tone="danger">{error}</Notice>}
          <Btn size="lg" className="w-full" disabled={!!editMissing} aria-describedby={editMissing ? `${id}-edit` : undefined} onClick={() => void saveEdit()}>{tr('Uložiť', 'Save')}</Btn>
          {editMissing && <p id={`${id}-edit`} className="text-sm text-muted">{editMissing}</p>}
        </div>
        <DangerAction label={tr('Zmazať váženie', 'Delete weigh-in')} question={tr('Zmazať toto váženie? Hneď potom ho môžeš vrátiť.', 'Delete this weigh-in? You can undo it right afterwards.')} confirm={tr('Zmazať', 'Delete')} onConfirm={() => void remove()} />
      </Sheet>

      <Sheet open={adding} onClose={() => setAdding(false)} title={tr('Staršie váženie', 'Older weigh-in')}>
        <div className="space-y-3">
          <Field label={tr('Dátum', 'Date')}><input type="date" className="w-full" max={today} value={addDate} onChange={(e) => setAddDate(e.target.value)} /></Field>
          <Field label={tr('Hmotnosť (kg)', 'Weight (kg)')}><NumInput className="w-full" step={0.1} min={WEIGHT_INPUT_KG.min} max={WEIGHT_INPUT_KG.max} unit="kg" value={addKg} onChange={setAddKg} placeholder="kg" ariaLabel={tr('Hmotnosť v kg', 'Weight in kg')} /></Field>
          <Muted>{tr('Ak v ten deň už váženie máš, nová hodnota ho nahradí.', 'If you already have a weigh-in on that day, the new value replaces it.')}</Muted>
          {error && <Notice tone="danger">{error}</Notice>}
          <Btn size="lg" className="w-full" disabled={!addOk} aria-describedby={addMissing ? `${id}-add` : undefined} onClick={() => void saveAdd()}>{tr('Uložiť', 'Save')}</Btn>
          {addMissing && <p id={`${id}-add`} className="text-sm text-muted">{addMissing}</p>}
        </div>
      </Sheet>

      {undo && <Snackbar text={tr(`Váženie ${dayLabel(undo.date)} je zmazané.`, `The weigh-in of ${dayLabel(undo.date)} is deleted.`)} action={tr('Vrátiť', 'Undo')} onAction={() => { void restoreWeight(undo).catch((e: unknown) => setMessage(errorText(e))); setUndo(null) }} onDone={() => setUndo(null)} />}
      {/* an error is not a snackbar: it stays until it is closed */}
      {message && <Notice tone="danger"><span className="flex items-start gap-2"><span className="min-w-0 flex-1" role="alert">{message}</span><Btn variant="ghost" size="sm" className="-my-2 shrink-0" onClick={() => setMessage('')}>{tr('Zavrieť', 'Close')}</Btn></span></Notice>}
    </Page>
  )
}
