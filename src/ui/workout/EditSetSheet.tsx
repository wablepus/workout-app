// Sheet to correct a logged set, the same during the workout and in the history (F-12): reps and the reserve on top,
// weights around the logged one first (expandable to all), a two-step delete at the bottom.
import { useState } from 'react'
import { fmtKg, fmtRir } from '../../core/text'
import { nearbyOptions } from '../../core/weights'
import type { SetLog } from '../../core/types'
import { Btn, Chip, DangerAction, Muted, Sheet, Stepper } from '../kit'

export const RIR_LABEL = 'Rezerva: koľko opakovaní by ešte išlo'
export const Label = ({ children }: { children: string }) => <div className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-300">{children}</div>
const REPS_MAX = 100
const EDIT_WEIGHT_RADIUS = 4 // weights around the logged one first (3 rows of 3)

export type SetPatch = Pick<SetLog, 'loadKg' | 'reps' | 'holdSec' | 'rir'>

interface Props {
  /** the set being edited; null = closed */
  set: SetLog | null
  onClose: () => void
  /** weights offered (null = without load); empty = the weight is not edited */
  options: (number | null)[]
  weightLabel: string
  busy?: boolean
  /** a line under the inputs, e.g. that the history is recomputed */
  hint?: string
  onSave: (v: SetPatch) => void
  onDelete: () => void
}

export function EditSetSheet({ set, onClose, ...rest }: Props) {
  return (
    <Sheet open={!!set} onClose={onClose} title={set ? `Upraviť sériu ${set.setIndex}` : 'Upraviť sériu'}>
      {set && <EditSetForm key={set.id} set={set} {...rest} />}
    </Sheet>
  )
}

function EditSetForm({ set, options, weightLabel, busy, hint, onSave, onDelete }: Omit<Props, 'onClose' | 'set'> & { set: SetLog }) {
  const [v, setV] = useState<SetPatch>({ loadKg: set.loadKg, reps: set.reps, holdSec: set.holdSec, rir: set.rir })
  const [all, setAll] = useState(false)
  const [deleteAsk, setDeleteAsk] = useState(false) // while asking about the delete, only the question is shown
  // a logged weight the location no longer has stays selectable
  const opts = set.loadKg != null && options.length > 0 && !options.includes(set.loadKg) ? [...options, set.loadKg].sort((a, b) => (a ?? -1) - (b ?? -1)) : options
  return (
    <>
      {!deleteAsk && <div className="space-y-4">
        {v.reps != null && <div><Label>Opakovania</Label><Stepper label="Opakovania" value={v.reps} onChange={(reps) => setV({ ...v, reps })} min={0} max={REPS_MAX} /></div>}
        {v.holdSec != null && <div><Label>Výdrž</Label><Stepper label="Výdrž" value={v.holdSec} onChange={(holdSec) => setV({ ...v, holdSec })} step={5} min={1} max={600} format={(x) => `${x} s`} /></div>}
        {v.reps != null && (
          <div>
            <Label>{RIR_LABEL}</Label>
            <div className="grid grid-cols-5 gap-2" role="group" aria-label="Rezerva opakovaní">{[0, 1, 2, 3, 4].map((r) => <Chip key={r} active={v.rir === r} onClick={() => setV({ ...v, rir: v.rir === r ? null : r })} dense>{fmtRir(r)}</Chip>)}</div>
          </div>
        )}
        {v.reps != null && opts.length > 0 && (
          <div>
            <Label>{weightLabel}</Label>
            <div className="grid grid-cols-3 gap-2">{(all ? opts : nearbyOptions(opts, v.loadKg, EDIT_WEIGHT_RADIUS)).map((w) => <Chip key={String(w)} active={v.loadKg === w} dense onClick={() => setV({ ...v, loadKg: w })}>{w == null ? 'Bez' : fmtKg(w)}</Chip>)}</div>
            {!all && opts.length > EDIT_WEIGHT_RADIUS * 2 + 1 && <Btn variant="ghost" size="sm" className="mt-1 w-full" onClick={() => setAll(true)}>Všetky váhy ({opts.length})</Btn>}
          </div>
        )}
        {hint && <Muted>{hint}</Muted>}
        <Btn size="lg" className="w-full" disabled={busy} onClick={() => onSave(v)}>Uložiť</Btn>
      </div>}
      <DangerAction label="Zmazať sériu" question={`Naozaj zmazať sériu ${set.setIndex}?`} confirm="Zmazať" disabled={busy} onConfirm={onDelete} armed={deleteAsk} onArmedChange={setDeleteAsk} />
    </>
  )
}
