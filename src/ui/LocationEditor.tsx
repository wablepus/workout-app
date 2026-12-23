// Location equipment editor. Weights are computed from plates, not entered by hand (spec 4.2).
// Common home equipment is listed first; gym machines are in a collapsed section (open for a gym or when something there is on).
// A typed number out of range stays in its field with a note that names the range (never silently replaced).
import { useId, useState } from 'react'
import type { EquipmentItem, Location } from '../core/types'
import { dumbbellWeights } from '../core/weights'
import { locale, tr } from '../core/i18n'
import { count, countEn, fmtKg } from '../core/text'
import { Card, CardTitle, Chip, Field, Muted, NumInput, Toggle } from './kit'
import { Icon } from './icons'

export const TOKEN_LABEL: Record<string, string> = tr<Record<string, string>>({
  pushup_handles: 'Podpery na kľuky (pevné)', rack: 'Stojan na činku', bench_flat: 'Lavička rovná', bench_adjustable: 'Lavička polohovateľná',
  preacher_bench: 'Lavica na bicepsové zdvihy', pullup_bar: 'Hrazda', dip_bars: 'Bradlá', cable: 'Kladky', lat_pulldown: 'Stiahnutie zhora (lat pulldown)',
  leg_press: 'Leg press', leg_extension: 'Predkopávanie (stroj)', leg_curl_machine: 'Zakopávanie (stroj)', hack_squat: 'Hack drep', smith_machine: 'Multipress (Smith)',
  chest_press_machine: 'Stroj na tlak hrudníka', pec_deck: 'Pec deck', shoulder_press_machine: 'Stroj na tlak ramien', row_machine: 'Stroj na veslovanie',
  calf_machine: 'Stroj na lýtka', hip_abduction_machine: 'Stroj na unoženie', hip_adduction_machine: 'Stroj na priťahovanie nôh', back_extension_bench: 'Lavica na záklony',
  assisted_pullup_machine: 'Stroj na asistované zhyby', trap_bar: 'Trap bar (šesťhranná činka)', ez_bar: 'EZ tyč', exercise_ball: 'Fitlopta', medicine_ball: 'Medicinbal',
  foam_roller: 'Valec (foam roller)', ab_wheel: 'Koliesko na brucho', bands: 'Odporové gumy', suspension: 'Závesný systém (TRX, kruhy)', jump_rope: 'Švihadlo', backpack: 'Batoh so záťažou',
}, {
  pushup_handles: 'Push-up handles (fixed)', rack: 'Barbell rack', bench_flat: 'Flat bench', bench_adjustable: 'Adjustable bench',
  preacher_bench: 'Preacher curl bench', pullup_bar: 'Pull-up bar', dip_bars: 'Dip bars', cable: 'Cables', lat_pulldown: 'Lat pulldown',
  leg_press: 'Leg press', leg_extension: 'Leg extension (machine)', leg_curl_machine: 'Leg curl (machine)', hack_squat: 'Hack squat', smith_machine: 'Smith machine',
  chest_press_machine: 'Chest press machine', pec_deck: 'Pec deck', shoulder_press_machine: 'Shoulder press machine', row_machine: 'Row machine',
  calf_machine: 'Calf machine', hip_abduction_machine: 'Hip abduction machine', hip_adduction_machine: 'Hip adduction machine', back_extension_bench: 'Back extension bench',
  assisted_pullup_machine: 'Assisted pull-up machine', trap_bar: 'Trap bar (hex bar)', ez_bar: 'EZ bar', exercise_ball: 'Exercise ball', medicine_ball: 'Medicine ball',
  foam_roller: 'Foam roller', ab_wheel: 'Ab wheel', bands: 'Resistance bands', suspension: 'Suspension trainer (TRX, rings)', jump_rope: 'Skipping rope', backpack: 'Weighted backpack',
})
// mat and bodyweight are always available, so they are not listed here
const byLabel = (a: string, b: string) => TOKEN_LABEL[a].localeCompare(TOKEN_LABEL[b], locale())
/** Equipment people commonly have at home; everything else in TOKEN_LABEL is gym equipment and machines. */
const HOME_TOKENS = ['pushup_handles', 'bench_flat', 'bench_adjustable', 'pullup_bar', 'dip_bars', 'bands', 'suspension', 'exercise_ball', 'medicine_ball', 'foam_roller', 'ab_wheel', 'jump_rope', 'backpack']
const HOME = HOME_TOKENS.slice().sort(byLabel)
const GYM = Object.keys(TOKEN_LABEL).filter((t) => !HOME_TOKENS.includes(t)).sort(byLabel)

type DB = Extract<EquipmentItem, { token: 'dumbbells' }>
const num = (v: string, fallback = 0) => { const n = Number(v.replace(',', '.')); return Number.isFinite(n) ? n : fallback }
const parseList = (s: string) => [...new Set(s.split(/[\s;]+|,(?=\s|$)/).map((x) => num(x, NaN)).filter((n) => Number.isFinite(n) && n > 0))].sort((a, b) => a - b)

type Plate = { kg: number; count: number }
const RangeNote = ({ id, text }: { id: string; text: string }) => <p id={id} role="alert" className="mt-1 text-sm font-medium text-warn-ink">{text}</p>

/**
 * One plate size: its weight and the number of pieces. The two fields share a row, so their range notes are written under the
 * row (the note of the field itself would not fit next to it).
 */
function PlateRow({ plate, onChange, onRemove }: { plate: Plate; onChange: (p: Plate) => void; onRemove: () => void }) {
  const id = useId()
  const [kgOut, setKgOut] = useState(false)
  const [countOut, setCountOut] = useState(false)
  return (
    <div className="mb-2">
      <div className="flex items-center gap-2">
        {/* min-w-0: at the largest text the two fields give way, so the row with its 48 px button stays inside the card */}
        <NumInput className="w-24 min-w-0" step={0.25} min={0.25} max={50} ariaLabel={tr('Hmotnosť kotúča (kg)', 'Plate weight (kg)')} value={plate.kg} onChange={(v) => v != null && onChange({ ...plate, kg: v })} onOutOfRange={setKgOut} describedBy={kgOut ? `${id}-kg` : undefined} />
        <span className="text-sm">kg ×</span>
        <NumInput className="w-20 min-w-0" min={0} max={40} ariaLabel={tr(`Počet kusov: kotúč ${fmtKg(plate.kg)}`, `Number of plates: ${fmtKg(plate.kg)}`)} value={plate.count} onChange={(v) => v != null && onChange({ ...plate, count: Math.round(v) })} onOutOfRange={setCountOut} describedBy={countOut ? `${id}-n` : undefined} />
        <span className="text-sm">{tr('ks', 'pcs')}</span>
        {/* the weight in the name tells the rows apart for a screen reader */}
        <button type="button" className="ml-auto grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-well active:bg-well-press" aria-label={tr(`Odstrániť kotúč ${fmtKg(plate.kg)}`, `Remove the ${fmtKg(plate.kg)} plate`)} onClick={onRemove}><Icon name="close" className="h-5 w-5" /></button>
      </div>
      {kgOut && <RangeNote id={`${id}-kg`} text={tr('Hmotnosť kotúča: zadaj 0,25 až 50 kg.', 'Plate weight: enter 0.25 to 50 kg.')} />}
      {countOut && <RangeNote id={`${id}-n`} text={tr('Počet kusov: zadaj 0 až 40 ks.', 'Number of pieces: enter 0 to 40 pcs.')} />}
    </div>
  )
}

export function LocationEditor({ value, onChange }: { value: Location; onChange: (l: Location) => void }) {
  const items = value.equipment
  const find = <T extends EquipmentItem>(token: string) => items.find((e) => e.token === token) as T | undefined
  const put = (token: string, item: EquipmentItem | null) => onChange({ ...value, equipment: [...items.filter((e) => e.token !== token), ...(item ? [item] : [])] })
  const has = (token: string) => items.some((e) => e.token === token)

  const db = find<DB>('dumbbells')
  const kb = find<Extract<EquipmentItem, { token: 'kettlebell' }>>('kettlebell')
  const bb = find<Extract<EquipmentItem, { token: 'barbell' }>>('barbell')
  const st = find<Extract<EquipmentItem, { token: 'stack' }>>('stack')
  const mode = !db ? 'none' : 'kind' in db && db.kind === 'fixed' ? 'fixed' : 'plate'

  const setMode = (m: string) => {
    if (m === 'none') put('dumbbells', null)
    else if (m === 'fixed') put('dumbbells', { token: 'dumbbells', kind: 'fixed', weightsKg: [2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20] })
    else put('dumbbells', { token: 'dumbbells', kind: 'plate_loaded', count: 2, barKg: 3, platesKg: [{ kg: 1.25, count: 4 }, { kg: 2.5, count: 4 }], maxPlatesPerSide: null })
  }
  const plate = db && 'kind' in db && db.kind === 'plate_loaded' ? db : null
  const gymOn = GYM.filter(has).length + (st ? 1 : 0)
  const [gymOpen, setGymOpen] = useState(() => value.kind === 'gym' || gymOn > 0)
  // the plate rows have no id of their own: after one is removed the rest start again, so no row keeps the typed text of another
  const [plateGen, setPlateGen] = useState(0)

  return (
    <div className="space-y-3">
      <Field label={tr('Názov miesta', 'Name of the place')}><input className="w-full" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} /></Field>

      <Card>
        <CardTitle className="mb-2">{tr('Jednoručky', 'Dumbbells')}</CardTitle>
        <div className="mb-2 flex flex-wrap gap-2" role="radiogroup" aria-label={tr('Jednoručky', 'Dumbbells')}>
          <Chip radio active={mode === 'none'} onClick={() => setMode('none')}>{tr('Nemám', 'None')}</Chip>
          <Chip radio active={mode === 'plate'} onClick={() => setMode('plate')}>{tr('Tyče a kotúče', 'Handles and plates')}</Chip>
          <Chip radio active={mode === 'fixed'} onClick={() => setMode('fixed')}>{tr('Pevné váhy (zoznam)', 'Fixed weights (list)')}</Chip>
        </div>
        {plate && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Field label={tr('Počet jednoručiek', 'Number of dumbbells')}><NumInput className="w-full" min={1} max={4} unit={tr('ks', 'pcs')} value={plate.count} onChange={(v) => v != null && put('dumbbells', { ...plate, count: Math.round(v) })} ariaLabel={tr('Počet jednoručiek', 'Number of dumbbells')} /></Field>
              <Field label={tr('Hmotnosť jednej tyče (kg)', 'Weight of one handle (kg)')} hint={tr('Odváž ju, nech sú váhy presné.', 'Weigh it, so the weights are exact.')}><NumInput className="w-full" step={0.1} min={0} max={50} unit="kg" value={plate.barKg} onChange={(v) => v != null && put('dumbbells', { ...plate, barKg: v })} ariaLabel={tr('Hmotnosť tyče v kg', 'Handle weight in kg')} /></Field>
            </div>
            <div>
              <span className="mb-1 block text-sm font-medium text-muted">{tr('Kotúče (kusov spolu na všetky jednoručky)', 'Plates (total pieces for all dumbbells)')}</span>
              {plate.platesKg.map((p, i) => (
                <PlateRow key={`${plateGen}-${i}`} plate={p}
                  onChange={(next) => put('dumbbells', { ...plate, platesKg: plate.platesKg.map((x, j) => (j === i ? next : x)) })}
                  onRemove={() => { put('dumbbells', { ...plate, platesKg: plate.platesKg.filter((_, j) => j !== i) }); setPlateGen((g) => g + 1) }} />
              ))}
              <button type="button" className="min-h-12 rounded-xl bg-well px-3 text-sm font-semibold active:bg-well-press" onClick={() => put('dumbbells', { ...plate, platesKg: [...plate.platesKg, { kg: 5, count: 2 }] })}><Icon name="plus" className="mr-1 h-4 w-4 align-[-0.15em]" />{tr('Pridať kotúč', 'Add plate')}</button>
            </div>
            <Field label={tr('Najviac kotúčov na jednu stranu tyče', 'Most plates on one side of a handle')} hint={tr('Zadaj, koľko sa ich na jednu stranu reálne zmestí. Nula znamená, že počet nie je obmedzený.', 'Enter how many really fit on one side. Zero means there is no limit.')}>
              <input type="number" inputMode="numeric" min={0} className="w-24" value={plate.maxPlatesPerSide ?? 0} onChange={(e) => put('dumbbells', { ...plate, maxPlatesPerSide: Math.round(num(e.target.value)) || null })} />
            </Field>
          </div>
        )}
        {db && 'kind' in db && db.kind === 'fixed' && (
          <Field label={tr('Dostupné váhy jednej činky (kg), oddelené čiarkou', 'Available weights of one dumbbell (kg), separated by commas')}><input className="w-full" defaultValue={db.weightsKg.join(', ')} onBlur={(e) => put('dumbbells', { ...db, weightsKg: parseList(e.target.value) })} /></Field>
        )}
        {db && (
          <div className="mt-2 rounded-lg bg-well p-2 text-sm">
            <div><b>{tr('Dve jednoručky naraz:', 'Two dumbbells at once:')}</b> {dumbbellWeights(items, 2).map(fmtKg).join(' · ') || tr('žiadne', 'none')}</div>
            <div className="mt-1"><b>{tr('Jedna jednoručka:', 'One dumbbell:')}</b> {dumbbellWeights(items, 1).map(fmtKg).join(' · ') || tr('žiadne', 'none')}</div>
          </div>
        )}
      </Card>

      <Card>
        <Toggle label={tr('Kettlebell', 'Kettlebell')} checked={!!kb} onChange={(v) => put('kettlebell', v ? { token: 'kettlebell', weightsKg: [8, 12, 16] } : null)} />
        {kb && <Field label={tr('Váhy (kg), oddelené čiarkou', 'Weights (kg), separated by commas')}><input className="w-full" defaultValue={kb.weightsKg.join(', ')} onBlur={(e) => put('kettlebell', { token: 'kettlebell', weightsKg: parseList(e.target.value) })} /></Field>}
      </Card>

      <Card>
        <Toggle label={tr('Veľká činka a kotúče', 'Barbell and plates')} checked={!!bb} onChange={(v) => put('barbell', v ? { token: 'barbell', barKg: 20, stepKg: 2.5, maxKg: 150 } : null)} />
        {bb && (
          <div className="grid grid-cols-3 gap-2">
            <Field label={tr('Tyč (kg)', 'Bar (kg)')}><input type="number" inputMode="decimal" className="w-full" value={bb.barKg} onChange={(e) => put('barbell', { ...bb, barKg: num(e.target.value) })} /></Field>
            <Field label={tr('Krok (kg)', 'Step (kg)')}><input type="number" inputMode="decimal" step="0.25" className="w-full" value={bb.stepKg} onChange={(e) => put('barbell', { ...bb, stepKg: Math.max(0.25, num(e.target.value, 2.5)) })} /></Field>
            <Field label={tr('Maximum (kg)', 'Maximum (kg)')}><input type="number" inputMode="decimal" className="w-full" value={bb.maxKg} onChange={(e) => put('barbell', { ...bb, maxKg: num(e.target.value) })} /></Field>
          </div>
        )}
      </Card>

      <Card>
        <CardTitle className="mb-1">{tr('Ďalšie vybavenie', 'Other equipment')}</CardTitle>
        <Muted className="mb-1">{tr('Vlastná váha a karimatka sú vždy k dispozícii.', 'Bodyweight and a mat are always available.')}</Muted>
        {HOME.map((t) => <Toggle key={t} label={TOKEN_LABEL[t]} checked={has(t)} onChange={(v) => put(t, v ? { token: t } : null)} />)}
      </Card>

      <details className="rounded-2xl bg-surface shadow-card ring-1 ring-card-edge" open={gymOpen} onToggle={(e) => setGymOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-2 px-4 py-3">
          <span className="font-semibold">{tr('Posilňovňa a stroje', 'Gym and machines')}</span>
          <span className="text-sm text-muted">{gymOn ? tr(`zapnuté: ${count(gymOn, 'položka', 'položky', 'položiek')}`, `on: ${countEn(gymOn, 'item', 'items')}`) : tr('nič nezapnuté', 'nothing on')}</span>
        </summary>
        <div className="px-4 pb-4">
          <Toggle label={tr('Závažia strojov a kladiek', 'Machine and cable weights')} hint={tr('Spoločný krok a maximum závažia pre všetky stroje a kladky.', 'One weight step and maximum for all machines and cables.')} checked={!!st} onChange={(v) => put('stack', v ? { token: 'stack', stepKg: 5, maxKg: 100 } : null)} />
          {st && (
            <div className="mb-2 grid grid-cols-2 gap-2">
              <Field label={tr('Krok (kg)', 'Step (kg)')}><input type="number" inputMode="decimal" step="0.5" className="w-full" value={st.stepKg} onChange={(e) => put('stack', { ...st, stepKg: Math.max(0.5, num(e.target.value, 5)) })} /></Field>
              <Field label={tr('Maximum (kg)', 'Maximum (kg)')}><input type="number" inputMode="decimal" className="w-full" value={st.maxKg} onChange={(e) => put('stack', { ...st, maxKg: num(e.target.value) })} /></Field>
            </div>
          )}
          {GYM.map((t) => <Toggle key={t} label={TOKEN_LABEL[t]} checked={has(t)} onChange={(v) => put(t, v ? { token: t } : null)} />)}
        </div>
      </details>
    </div>
  )
}
