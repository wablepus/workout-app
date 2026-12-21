// Exercise library: a sticky search (every word on its own, with a clear button) and one row of filter chips; the choice of
// location, muscle and movement opens in a sheet (UX-17, U-20). The detail has the own note and "Moje tréningy" (F-1).
import { useMemo, useState } from 'react'
import { useApp } from '../../app/context'
import { back, nav } from '../../app/router'
import { buildPool, wristActive } from '../../core/generator'
import { MUSCLE_SK, PATTERN_SK, count, matchesWords } from '../../core/text'
import { hideExercise, savePref, unhideExercise } from '../../db/repo'
import { ExerciseThumb } from '../ExerciseImage'
import { ExerciseView } from '../ExerciseView'
import { Btn, Card, CardTitle, Chip, Muted, Page, Sheet, Snackbar, cx } from '../kit'

type FilterKind = 'loc' | 'muscle' | 'pattern'

/** One option in a filter sheet: the whole row is the tap target, the chosen one has a check mark. */
function Option({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" role="radio" aria-checked={active} onClick={onClick} className={cx('flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-3 text-left active:bg-slate-100 dark:active:bg-slate-800', active && 'font-semibold text-sky-800 dark:text-sky-300')}>
        <span className="min-w-0">{label}</span>{active && <span aria-hidden="true">✓</span>}
      </button>
    </li>
  )
}

export function Exercises() {
  const { exercises, locations, limitations, prefs, rules } = useApp()
  const [q, setQ] = useState('')
  const [loc, setLoc] = useState('all')
  const [pattern, setPattern] = useState('')
  const [muscle, setMuscle] = useState('')
  const [favOnly, setFavOnly] = useState(false)
  const [bannedOnly, setBannedOnly] = useState(false)
  const [sheet, setSheet] = useState<FilterKind | null>(null)
  const wrist = wristActive(limitations)
  const [limit, setLimit] = useState(60)

  const allowed = useMemo(() => {
    const l = locations.find((x) => x.id === loc)
    return l ? new Set(buildPool(exercises, l, limitations, prefs, rules, { includeNonTraining: true }).map((p) => p.ex.id)) : null
  }, [loc, locations, exercises, limitations, prefs, rules])
  const patterns = useMemo(() => [...new Set(exercises.map((e) => e.pattern))].sort((a, b) => (PATTERN_SK[a] ?? a).localeCompare(PATTERN_SK[b] ?? b, 'sk')), [exercises])
  const list = useMemo(() => exercises.filter((e) =>
    (!allowed || allowed.has(e.id)) && (!pattern || e.pattern === pattern) && (!muscle || e.primaryMuscles.includes(muscle)) && (!favOnly || prefs[e.id]?.favorite) && (!bannedOnly || prefs[e.id]?.banned) &&
    matchesWords(`${e.nameSk} ${e.nameEn} ${e.aliases.join(' ')}`, q)
  ).sort((a, b) => a.nameSk.localeCompare(b.nameSk, 'sk')), [exercises, allowed, pattern, muscle, favOnly, bannedOnly, q, prefs])
  const filtered = loc !== 'all' || !!pattern || !!muscle || favOnly || bannedOnly
  const reset = () => { setLoc('all'); setPattern(''); setMuscle(''); setFavOnly(false); setBannedOnly(false) }
  const locName = locations.find((l) => l.id === loc)?.name
  const pick = (fn: () => void) => { fn(); setSheet(null); setLimit(60) }
  const chip = 'shrink-0'

  return (
    <Page title="Cviky" onBack={() => back('/settings')}>
      <div className="sticky top-0 z-10 -mx-4 space-y-2 bg-slate-50/95 px-4 pb-2 pt-2 backdrop-blur dark:bg-slate-950/95">
        <div className="relative">
          <input type="search" enterKeyHint="search" className="w-full pr-12" placeholder="Hľadať (aj bez diakritiky, aj po anglicky)" value={q} onChange={(e) => { setQ(e.target.value); setLimit(60) }} aria-label="Hľadať cvik" />
          {q && <button type="button" aria-label="Vymazať hľadanie" className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-lg text-2xl leading-none text-slate-500 active:bg-slate-200 dark:text-slate-400 dark:active:bg-slate-700" onClick={() => setQ('')}>×</button>}
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Filtre">
          <Chip className={chip} active={loc !== 'all'} onClick={() => setSheet('loc')}>{locName ? `Dostupné: ${locName}` : 'Miesto'} ▾</Chip>
          <Chip className={chip} active={!!muscle} onClick={() => setSheet('muscle')}>{muscle ? MUSCLE_SK[muscle] ?? muscle : 'Sval'} ▾</Chip>
          <Chip className={chip} active={!!pattern} onClick={() => setSheet('pattern')}>{pattern ? PATTERN_SK[pattern] ?? pattern : 'Pohyb'} ▾</Chip>
          <Chip className={chip} active={favOnly} onClick={() => setFavOnly(!favOnly)}>★ Obľúbené</Chip>
          <Chip className={chip} active={bannedOnly} onClick={() => setBannedOnly(!bannedOnly)}>⛔ Zakázané</Chip>
        </div>
        <div className="flex min-h-8 items-center justify-between gap-2">
          <span className="text-sm text-slate-600 dark:text-slate-300" aria-live="polite">{count(list.length, 'cvik', 'cviky', 'cvikov')}</span>
          {filtered && <Btn variant="ghost" size="sm" className="min-h-8" onClick={reset}>Zrušiť filtre</Btn>}
        </div>
      </div>
      {bannedOnly && <Muted>Zakázané cviky sa v tréningu nikdy neponúknu. Zákaz zrušíš v detaile cviku.</Muted>}
      {list.slice(0, limit).map((e) => (
        <button key={e.id} type="button" className="block w-full text-left" onClick={() => nav(`/exercises/${e.id}`)}>
          <Card className="flex items-center gap-3 p-3 active:bg-slate-100 dark:active:bg-slate-800">
            <ExerciseThumb ex={e} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold leading-tight">{e.nameSk}</span>
              <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{e.nameEn}</span>
              <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{[...new Set([e.primaryMuscles.map((m) => MUSCLE_SK[m] ?? m).join(', '), PATTERN_SK[e.pattern] ?? e.pattern])].filter(Boolean).join(' · ')}{wrist && e.wrist.palmsOnFloor ? (e.wrist.handlesOk && e.wrist.forearmsOk ? ' · zápästie: na podperách alebo predlaktiach' : e.wrist.forearmsOk ? ' · zápästie: na predlaktiach' : ' · zápästie: na podperách') : ''}</span>
            </span>
            {(prefs[e.id]?.favorite || prefs[e.id]?.banned) && <span className="shrink-0 text-lg" aria-label={prefs[e.id]?.banned ? 'zakázaný' : 'obľúbený'}>{prefs[e.id]?.favorite ? '★' : ''}{prefs[e.id]?.banned ? '⛔' : ''}</span>}
          </Card>
        </button>
      ))}
      {list.length === 0 && <Card><Muted>Nič sa nenašlo.{filtered ? ' Skús zrušiť filtre.' : ''}</Muted></Card>}
      {list.length > limit && <Btn variant="secondary" className="w-full" onClick={() => setLimit(limit + 60)}>Zobraziť ďalšie</Btn>}

      <Sheet open={sheet === 'loc'} onClose={() => setSheet(null)} title="Miesto">
        <ul role="radiogroup" aria-label="Miesto" className="space-y-1">
          <Option label="Všetky cviky" active={loc === 'all'} onClick={() => pick(() => setLoc('all'))} />
          {locations.map((l) => <Option key={l.id} label={`Dostupné: ${l.name}`} active={loc === l.id} onClick={() => pick(() => setLoc(l.id))} />)}
        </ul>
        <Muted className="mt-2">Dostupné sú cviky, ktoré tam s tvojím vybavením a obmedzeniami môžeš robiť.</Muted>
      </Sheet>
      <Sheet open={sheet === 'muscle'} onClose={() => setSheet(null)} title="Hlavný sval">
        <ul role="radiogroup" aria-label="Hlavný sval" className="space-y-1">
          <Option label="Všetky svaly" active={!muscle} onClick={() => pick(() => setMuscle(''))} />
          {Object.entries(MUSCLE_SK).sort((a, b) => a[1].localeCompare(b[1], 'sk')).map(([k, v]) => <Option key={k} label={v} active={muscle === k} onClick={() => pick(() => setMuscle(k))} />)}
        </ul>
      </Sheet>
      <Sheet open={sheet === 'pattern'} onClose={() => setSheet(null)} title="Pohyb">
        <ul role="radiogroup" aria-label="Pohyb" className="space-y-1">
          <Option label="Všetky pohyby" active={!pattern} onClick={() => pick(() => setPattern(''))} />
          {patterns.map((p) => <Option key={p} label={PATTERN_SK[p] ?? p} active={pattern === p} onClick={() => pick(() => setPattern(p))} />)}
        </ul>
      </Sheet>
    </Page>
  )
}

export function ExerciseScreen({ id }: { id: string }) {
  const { byId, prefs } = useApp()
  const ex = byId.get(id)
  const pref = prefs[id]
  const [note, setNote] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  if (!ex) return <Page title="Cvik" onBack>Cvik sa nenašiel.</Page>
  return (
    <Page title={ex.nameSk} onBack>
      <div className="grid grid-cols-2 gap-2">
        <Btn variant={pref?.favorite ? 'primary' : 'secondary'} onClick={() => void savePref(id, { favorite: !pref?.favorite })}>{pref?.favorite ? '★ Obľúbený' : '☆ Obľúbiť'}</Btn>
        <Btn variant={pref?.banned ? 'danger' : 'secondary'} onClick={() => void (pref?.banned ? unhideExercise(id) : hideExercise(id))}>{pref?.banned ? '⛔ Zakázaný' : 'Zakázať'}</Btn>
      </div>
      <Card><ExerciseView ex={ex} showName={false} showHistory onOpen={(i) => nav(`/exercises/${i}`)} /></Card>
      <Card>
        <CardTitle className="mb-1"><label htmlFor="own-note">Moja poznámka</label></CardTitle>
        <textarea id="own-note" className="w-full" rows={3} placeholder="Napríklad: sedadlo na 4, široký úchop bolí" value={note ?? pref?.note ?? ''} onChange={(e) => setNote(e.target.value)}
          onBlur={() => { if (note != null && note.trim() !== (pref?.note ?? '')) void savePref(id, { note }).then(() => setMsg('Poznámka uložená')) }} />
        <Muted className="mt-1">Poznámku uvidíš aj počas tréningu pri tomto cviku.</Muted>
      </Card>
      {msg && <Snackbar text={msg} ms={3000} onDone={() => setMsg('')} />}
    </Page>
  )
}
