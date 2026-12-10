// Location equipment editor. Weights are computed from plates, not entered by hand (spec 4.2).
// Common home equipment is listed first; gym machines are in a collapsed section (open for a gym or when something there is on).
import { useState } from 'react'
import type { EquipmentItem, Location } from '../core/types'
import { dumbbellWeights } from '../core/weights'
import { count, fmtKg } from '../core/text'
import { Card, CardTitle, Chip, Field, Muted, NumInput, Toggle } from './kit'

export const TOKEN_LABEL: Record<string, string> = {
  pushup_handles: 'Podpery na kľuky (pevné)', rack: 'Stojan na činku', bench_flat: 'Lavička rovná', bench_adjustable: 'Lavička polohovateľná',
  preacher_bench: 'Lavica na bicepsové zdvihy', pullup_bar: 'Hrazda', dip_bars: 'Bradlá', cable: 'Kladky', lat_pulldown: 'Stiahnutie zhora (lat pulldown)',
  leg_press: 'Leg press', leg_extension: 'Predkopávanie (stroj)', leg_curl_machine: 'Zakopávanie (stroj)', hack_squat: 'Hack drep', smith_machine: 'Multipress (Smith)',
  chest_press_machine: 'Stroj na tlak hrudníka', pec_deck: 'Pec deck', shoulder_press_machine: 'Stroj na tlak ramien', row_machine: 'Stroj na veslovanie',
  calf_machine: 'Stroj na lýtka', hip_abduction_machine: 'Stroj na unoženie', hip_adduction_machine: 'Stroj na priťahovanie nôh', back_extension_bench: 'Lavica na záklony',
  assisted_pullup_machine: 'Stroj na asistované zhyby', trap_bar: 'Trap bar (šesťhranná činka)', ez_bar: 'EZ tyč', exercise_ball: 'Fitlopta', medicine_ball: 'Medicinbal',
  foam_roller: 'Valec (foam roller)', ab_wheel: 'Koliesko na brucho', bands: 'Odporové gumy', suspension: 'Závesný systém (TRX, kruhy)', jump_rope: 'Švihadlo', backpack: 'Batoh so záťažou',
}
// mat and bodyweight are always available, so they are not listed here
const byLabel = (a: string, b: string) => TOKEN_LABEL[a].localeCompare(TOKEN_LABEL[b], 'sk')
/** Equipment people commonly have at home; everything else in TOKEN_LABEL is gym equipment and machines. */
const HOME_TOKENS = ['pushup_handles', 'bench_flat', 'bench_adjustable', 'pullup_bar', 'dip_bars', 'bands', 'suspension', 'exercise_ball', 'medicine_ball', 'foam_roller', 'ab_wheel', 'jump_rope', 'backpack']
const HOME = HOME_TOKENS.slice().sort(byLabel)
const GYM = Object.keys(TOKEN_LABEL).filter((t) => !HOME_TOKENS.includes(t)).sort(byLabel)

type DB = Extract<EquipmentItem, { token: 'dumbbells' }>
const num = (v: string, fallback = 0) => { const n = Number(v.replace(',', '.')); return Number.isFinite(n) ? n : fallback }
const parseList = (s: string) => [...new Set(s.split(/[\s;]+|,(?=\s|$)/).map((x) => num(x, NaN)).filter((n) => Number.isFinite(n) && n > 0))].sort((a, b) => a - b)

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

  return (
    <div className="space-y-3">
      <Field label="Názov miesta"><input className="w-full" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} /></Field>

      <Card>
        <CardTitle className="mb-2">Jednoručky</CardTitle>
        <div className="mb-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Jednoručky">
          <Chip radio active={mode === 'none'} onClick={() => setMode('none')}>Nemám</Chip>
          <Chip radio active={mode === 'plate'} onClick={() => setMode('plate')}>Tyče a kotúče</Chip>
          <Chip radio active={mode === 'fixed'} onClick={() => setMode('fixed')}>Pevné váhy (zoznam)</Chip>
        </div>
        {plate && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Počet jednoručiek"><NumInput className="w-full" min={1} max={4} value={plate.count} onChange={(v) => v != null && put('dumbbells', { ...plate, count: Math.round(v) })} ariaLabel="Počet jednoručiek" /></Field>
              <Field label="Hmotnosť jednej tyče (kg)" hint="Odváž ju, nech sú váhy presné."><NumInput className="w-full" step={0.1} min={0} max={50} value={plate.barKg} onChange={(v) => v != null && put('dumbbells', { ...plate, barKg: v })} ariaLabel="Hmotnosť tyče v kg" /></Field>
            </div>
            <div>
              <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Kotúče (kusov spolu na všetky jednoručky)</span>
              {plate.platesKg.map((p, i) => (
                <div key={i} className="mb-2 flex items-center gap-2">
                  <NumInput className="w-24" step={0.25} min={0.25} max={50} ariaLabel="Hmotnosť kotúča (kg)" value={p.kg} onChange={(v) => v != null && put('dumbbells', { ...plate, platesKg: plate.platesKg.map((x, j) => (j === i ? { ...x, kg: v } : x)) })} />
                  <span className="text-sm">kg ×</span>
                  <NumInput className="w-20" min={0} max={40} ariaLabel="Počet kusov" value={p.count} onChange={(v) => v != null && put('dumbbells', { ...plate, platesKg: plate.platesKg.map((x, j) => (j === i ? { ...x, count: Math.round(v) } : x)) })} />
                  <span className="text-sm">ks</span>
                  <button type="button" className="ml-auto h-12 w-12 rounded-lg bg-slate-200 dark:bg-slate-700" aria-label="Odstrániť kotúč" onClick={() => put('dumbbells', { ...plate, platesKg: plate.platesKg.filter((_, j) => j !== i) })}>×</button>
                </div>
              ))}
              <button type="button" className="h-12 rounded-lg bg-slate-200 px-3 text-sm dark:bg-slate-700" onClick={() => put('dumbbells', { ...plate, platesKg: [...plate.platesKg, { kg: 5, count: 2 }] })}>+ Pridať kotúč</button>
            </div>
            <Field label="Najviac kotúčov na jednu stranu tyče" hint="0 = bez obmedzenia. Zadaj, koľko sa ich reálne zmestí.">
              <input type="number" inputMode="numeric" min={0} className="w-24" value={plate.maxPlatesPerSide ?? 0} onChange={(e) => put('dumbbells', { ...plate, maxPlatesPerSide: Math.round(num(e.target.value)) || null })} />
            </Field>
          </div>
        )}
        {db && 'kind' in db && db.kind === 'fixed' && (
          <Field label="Dostupné váhy jednej činky (kg), oddelené čiarkou"><input className="w-full" defaultValue={db.weightsKg.join(', ')} onBlur={(e) => put('dumbbells', { ...db, weightsKg: parseList(e.target.value) })} /></Field>
        )}
        {db && (
          <div className="mt-2 rounded-lg bg-slate-100 p-2 text-sm dark:bg-slate-800">
            <div><b>Dve jednoručky naraz:</b> {dumbbellWeights(items, 2).map(fmtKg).join(' · ') || 'žiadne'}</div>
            <div className="mt-1"><b>Jedna jednoručka:</b> {dumbbellWeights(items, 1).map(fmtKg).join(' · ') || 'žiadne'}</div>
          </div>
        )}
      </Card>

      <Card>
        <Toggle label="Kettlebell" checked={!!kb} onChange={(v) => put('kettlebell', v ? { token: 'kettlebell', weightsKg: [8, 12, 16] } : null)} />
        {kb && <Field label="Váhy (kg), oddelené čiarkou"><input className="w-full" defaultValue={kb.weightsKg.join(', ')} onBlur={(e) => put('kettlebell', { token: 'kettlebell', weightsKg: parseList(e.target.value) })} /></Field>}
      </Card>

      <Card>
        <Toggle label="Veľká činka a kotúče" checked={!!bb} onChange={(v) => put('barbell', v ? { token: 'barbell', barKg: 20, stepKg: 2.5, maxKg: 150 } : null)} />
        {bb && (
          <div className="grid grid-cols-3 gap-2">
            <Field label="Tyč (kg)"><input type="number" inputMode="decimal" className="w-full" value={bb.barKg} onChange={(e) => put('barbell', { ...bb, barKg: num(e.target.value) })} /></Field>
            <Field label="Krok (kg)"><input type="number" inputMode="decimal" step="0.25" className="w-full" value={bb.stepKg} onChange={(e) => put('barbell', { ...bb, stepKg: Math.max(0.25, num(e.target.value, 2.5)) })} /></Field>
            <Field label="Maximum (kg)"><input type="number" inputMode="decimal" className="w-full" value={bb.maxKg} onChange={(e) => put('barbell', { ...bb, maxKg: num(e.target.value) })} /></Field>
          </div>
        )}
      </Card>

      <Card>
        <CardTitle className="mb-1">Ďalšie vybavenie</CardTitle>
        <Muted className="mb-1">Vlastná váha a karimatka sú vždy k dispozícii.</Muted>
        {HOME.map((t) => <Toggle key={t} label={TOKEN_LABEL[t]} checked={has(t)} onChange={(v) => put(t, v ? { token: t } : null)} />)}
      </Card>

      <details className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800" open={gymOpen} onToggle={(e) => setGymOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-2 px-4 py-3">
          <span className="font-semibold">Posilňovňa a stroje</span>
          <span className="text-sm text-slate-500 dark:text-slate-400">{gymOn ? `zapnuté: ${count(gymOn, 'položka', 'položky', 'položiek')}` : 'nič nezapnuté'}</span>
        </summary>
        <div className="px-4 pb-4">
          <Toggle label="Závažia strojov a kladiek" hint="Spoločný krok a maximum závažia pre všetky stroje a kladky." checked={!!st} onChange={(v) => put('stack', v ? { token: 'stack', stepKg: 5, maxKg: 100 } : null)} />
          {st && (
            <div className="mb-2 grid grid-cols-2 gap-2">
              <Field label="Krok (kg)"><input type="number" inputMode="decimal" step="0.5" className="w-full" value={st.stepKg} onChange={(e) => put('stack', { ...st, stepKg: Math.max(0.5, num(e.target.value, 5)) })} /></Field>
              <Field label="Maximum (kg)"><input type="number" inputMode="decimal" className="w-full" value={st.maxKg} onChange={(e) => put('stack', { ...st, maxKg: num(e.target.value) })} /></Field>
            </div>
          )}
          {GYM.map((t) => <Toggle key={t} label={TOKEN_LABEL[t]} checked={has(t)} onChange={(v) => put(t, v ? { token: t } : null)} />)}
        </div>
      </details>
    </div>
  )
}
