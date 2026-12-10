import { useMemo, useState } from 'react'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { buildPool, wristActive } from '../../core/generator'
import { MUSCLE_SK, PATTERN_SK, norm } from '../../core/text'
import { db } from '../../db/db'
import { ExerciseView } from '../ExerciseView'
import { Btn, Card, Chip, Muted, Page, Toggle } from '../kit'

export function Exercises() {
  const { exercises, locations, limitations, prefs, rules } = useApp()
  const [q, setQ] = useState('')
  const [loc, setLoc] = useState('all')
  const [pattern, setPattern] = useState('')
  const [muscle, setMuscle] = useState('')
  const [favOnly, setFavOnly] = useState(false)
  const [bannedOnly, setBannedOnly] = useState(false)
  const wrist = wristActive(limitations)
  const [limit, setLimit] = useState(60)

  const allowed = useMemo(() => {
    const l = locations.find((x) => x.id === loc)
    return l ? new Set(buildPool(exercises, l, limitations, prefs, rules, { includeNonTraining: true }).map((p) => p.ex.id)) : null
  }, [loc, locations, exercises, limitations, prefs, rules])
  const patterns = useMemo(() => [...new Set(exercises.map((e) => e.pattern))].sort(), [exercises])
  const list = useMemo(() => exercises.filter((e) =>
    (!allowed || allowed.has(e.id)) && (!pattern || e.pattern === pattern) && (!muscle || e.primaryMuscles.includes(muscle)) && (!favOnly || prefs[e.id]?.favorite) && (!bannedOnly || prefs[e.id]?.banned) &&
    (!q || norm(`${e.nameSk} ${e.nameEn} ${e.aliases.join(' ')}`).includes(norm(q)))
  ).sort((a, b) => a.nameSk.localeCompare(b.nameSk, 'sk')), [exercises, allowed, pattern, muscle, favOnly, bannedOnly, q, prefs])

  return (
    <Page title="Cviky">
      <input className="w-full" placeholder="Hľadať (aj bez diakritiky, aj po anglicky)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Hľadať cvik" />
      <div className="flex flex-wrap gap-2">
        <Chip active={loc === 'all'} onClick={() => setLoc('all')}>Všetky</Chip>
        {locations.map((l) => <Chip key={l.id} active={loc === l.id} onClick={() => setLoc(l.id)}>Dostupné: {l.name}</Chip>)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select value={pattern} onChange={(e) => setPattern(e.target.value)} aria-label="Pohybový vzor"><option value="">Všetky vzory</option>{patterns.map((p) => <option key={p} value={p}>{PATTERN_SK[p] ?? p}</option>)}</select>
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)} aria-label="Sval"><option value="">Všetky svaly</option>{Object.entries(MUSCLE_SK).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <Toggle label="Len obľúbené" checked={favOnly} onChange={setFavOnly} />
      <Toggle label="Len zakázané" hint="Zakázané cviky sa v tréningu nikdy neponúknu. Zákaz zrušíš v detaile cviku." checked={bannedOnly} onChange={setBannedOnly} />
      <Muted>{list.length} cvikov</Muted>
      {list.slice(0, limit).map((e) => (
        <button key={e.id} type="button" className="block w-full text-left" onClick={() => nav(`/exercises/${e.id}`)}>
          <Card className="py-3">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="font-semibold">{e.nameSk}</div><div className="truncate text-xs text-slate-500">{e.nameEn}</div></div><span className="shrink-0 text-lg">{prefs[e.id]?.favorite ? '★' : ''}{prefs[e.id]?.banned ? '⛔' : ''}</span></div>
            <div className="mt-1 text-xs text-slate-500">{e.primaryMuscles.map((m) => MUSCLE_SK[m] ?? m).join(', ')} · {PATTERN_SK[e.pattern] ?? e.pattern}{wrist && e.wrist.palmsOnFloor ? (e.wrist.handlesOk && e.wrist.forearmsOk ? ' · zápästie: na podperách alebo predlaktiach' : e.wrist.forearmsOk ? ' · zápästie: na predlaktiach' : ' · zápästie: na podperách') : ''}</div>
          </Card>
        </button>
      ))}
      {list.length > limit && <Btn variant="secondary" className="w-full" onClick={() => setLimit(limit + 60)}>Zobraziť ďalšie</Btn>}
    </Page>
  )
}

export function ExerciseScreen({ id }: { id: string }) {
  const { byId, prefs } = useApp()
  const ex = byId.get(id)
  const pref = prefs[id]
  const [note, setNote] = useState<string | null>(null)
  if (!ex) return <Page title="Cvik" onBack>Cvik sa nenašiel.</Page>
  const save = (patch: Partial<{ favorite: boolean; banned: boolean; note: string }>) =>
    db.exercisePrefs.put({ exerciseId: id, favorite: pref?.favorite ?? false, banned: pref?.banned ?? false, note: pref?.note, ...patch, updatedAt: new Date().toISOString() })
  return (
    <Page title={ex.nameSk} onBack>
      <div className="grid grid-cols-2 gap-2">
        <Btn variant={pref?.favorite ? 'primary' : 'secondary'} onClick={() => void save({ favorite: !pref?.favorite, banned: false })}>{pref?.favorite ? '★ Obľúbený' : '☆ Obľúbiť'}</Btn>
        <Btn variant={pref?.banned ? 'danger' : 'secondary'} onClick={() => void save({ banned: !pref?.banned, favorite: false })}>{pref?.banned ? '⛔ Zakázaný' : 'Zakázať'}</Btn>
      </div>
      <Card><ExerciseView ex={ex} onOpen={(i) => nav(`/exercises/${i}`)} /></Card>
      <Card>
        <h3 className="mb-1 font-semibold">Moja poznámka</h3>
        <textarea className="w-full" rows={3} value={note ?? pref?.note ?? ''} onChange={(e) => setNote(e.target.value)} onBlur={() => note != null && void save({ note })} />
      </Card>
    </Page>
  )
}
