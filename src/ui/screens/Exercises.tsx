// Exercise library: a sticky search (every word on its own, with a clear button), then the filter chips, which wrap to more rows
// so every one is on screen; the choice of location, muscle and movement opens in a sheet (UX-17, U-20). The list is rows from edge
// to edge with hairlines between them (DESIGN.md: rows, not a feed of cards).
// The detail has the favourite and the ban (a coal fill when on; a ban says so in a snackbar with an undo), the own note and
// "Moje tréningy" (F-1).
import { useMemo, useRef, useState } from 'react'
import { useApp } from '../../app/context'
import { back, nav } from '../../app/router'
import { buildPool, wristActive } from '../../core/generator'
import { MUSCLE_SK, PATTERN_SK, count, countEn, exName, matchesWords } from '../../core/text'
import { locale, tr } from '../../core/i18n'
import type { ExercisePref } from '../../core/types'
import { hideExercise, restorePref, savePref, unhideExercise } from '../../db/repo'
import { ExerciseThumb } from '../ExerciseImage'
import { ExerciseView } from '../ExerciseView'
import { errorText } from '../errors'
import { Btn, Card, CardTitle, Chip, Muted, Notice, Page, Sheet, Snackbar, UNDO_MS, cx } from '../kit'
import { Icon } from '../icons'

type FilterKind = 'loc' | 'muscle' | 'pattern'

/** One option in a filter sheet: the whole row is the tap target, the chosen one has a check mark. */
function Option({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" role="radio" aria-checked={active} onClick={onClick} className={cx('flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-3 text-left active:bg-well', active && 'font-semibold text-ink')}>
        <span className="min-w-0">{label}</span>{active && <Icon name="check" className="h-5 w-5" />}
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
  const patterns = useMemo(() => [...new Set(exercises.map((e) => e.pattern))].sort((a, b) => (PATTERN_SK[a] ?? a).localeCompare(PATTERN_SK[b] ?? b, locale())), [exercises])
  const list = useMemo(() => exercises.filter((e) =>
    (!allowed || allowed.has(e.id)) && (!pattern || e.pattern === pattern) && (!muscle || e.primaryMuscles.includes(muscle)) && (!favOnly || prefs[e.id]?.favorite) && (!bannedOnly || prefs[e.id]?.banned) &&
    matchesWords(`${e.nameSk} ${e.nameEn} ${e.aliases.join(' ')}`, q)
  ).sort((a, b) => exName(a).localeCompare(exName(b), locale())), [exercises, allowed, pattern, muscle, favOnly, bannedOnly, q, prefs])
  const filtered = loc !== 'all' || !!pattern || !!muscle || favOnly || bannedOnly
  const reset = () => { setLoc('all'); setPattern(''); setMuscle(''); setFavOnly(false); setBannedOnly(false) }
  const locName = locations.find((l) => l.id === loc)?.name
  const pick = (fn: () => void) => { fn(); setSheet(null); setLimit(60) }
  // a chip that opens a sheet of options (a chevron to the right, as on every row that opens a sheet): a long chosen value (the
  // name of a location) is cut inside the chip, the sheet shows it whole
  const pickChip = 'inline-flex max-w-full items-center'
  const pickLabel = 'min-w-0 truncate'

  return (
    <Page title={tr('Cviky', 'Exercises')} onBack={() => back('/settings')}>
      {/* only the search stays on screen while the list scrolls; the chips take two rows and would cover too much of it */}
      <div className="sticky top-0 z-10 -mx-4 bg-ground px-4 py-2">
        <div className="relative">
          <input type="search" enterKeyHint="search" className="w-full pr-12" placeholder={tr('Hľadať (aj bez diakritiky, aj po anglicky)', 'Search (English or Slovak names)')} value={q} onChange={(e) => { setQ(e.target.value); setLimit(60) }} aria-label={tr('Hľadať cvik', 'Search exercises')} />
          {q && <button type="button" aria-label={tr('Vymazať hľadanie', 'Clear search')} className="absolute right-0 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-xl text-muted active:bg-well-press" onClick={() => setQ('')}><Icon name="close" className="h-5 w-5" /></button>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Filtre', 'Filters')}>
        <Chip className={pickChip} active={loc !== 'all'} onClick={() => setSheet('loc')}><span className={pickLabel}>{locName ? tr(`Dostupné: ${locName}`, `Available: ${locName}`) : tr('Miesto', 'Place')}</span><Icon name="chevron-right" className="ml-1 h-4 w-4" /></Chip>
        <Chip className={pickChip} active={!!muscle} onClick={() => setSheet('muscle')}><span className={pickLabel}>{muscle ? MUSCLE_SK[muscle] ?? muscle : tr('Sval', 'Muscle')}</span><Icon name="chevron-right" className="ml-1 h-4 w-4" /></Chip>
        <Chip className={pickChip} active={!!pattern} onClick={() => setSheet('pattern')}><span className={pickLabel}>{pattern ? PATTERN_SK[pattern] ?? pattern : tr('Pohyb', 'Movement')}</span><Icon name="chevron-right" className="ml-1 h-4 w-4" /></Chip>
        <Chip active={favOnly} onClick={() => { setFavOnly(!favOnly); setLimit(60) }}><Icon name="star" solid className="mr-1.5 h-4 w-4 align-[-0.15em]" />{tr('Obľúbené', 'Favourites')}</Chip>
        <Chip active={bannedOnly} onClick={() => { setBannedOnly(!bannedOnly); setLimit(60) }}><Icon name="ban" className="mr-1.5 h-4 w-4 align-[-0.15em]" />{tr('Zakázané', 'Not offered')}</Chip>
      </div>
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-2">
        <span className="text-sm text-muted" aria-live="polite">{tr(count(list.length, 'cvik', 'cviky', 'cvikov'), countEn(list.length, 'exercise', 'exercises'))}</span>
        {filtered && <Btn variant="ghost" size="sm" className="-mr-3" onClick={reset}>{tr('Zrušiť filtre', 'Clear filters')}</Btn>}
      </div>
      {bannedOnly && <Muted>{tr('Zakázané cviky sa v tréningu nikdy neponúknu. Zákaz zrušíš v detaile cviku.', 'Exercises on this list are never offered in a workout. You can offer one again from its detail.')}</Muted>}
      {list.length > 0 && (
        <ul className="-mx-4 divide-y divide-line border-y border-line">
          {list.slice(0, limit).map((e) => {
            const fav = !!prefs[e.id]?.favorite, banned = !!prefs[e.id]?.banned
            return (
              <li key={e.id}>
                <button type="button" className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left focus-visible:-outline-offset-2 active:bg-well" onClick={() => nav(`/exercises/${e.id}`)}>
                  <ExerciseThumb ex={e} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-medium leading-tight">{exName(e)}</span>
                    <span className="mt-0.5 block text-sm text-muted">{[...new Set([e.primaryMuscles.map((m) => MUSCLE_SK[m] ?? m).join(', '), PATTERN_SK[e.pattern] ?? e.pattern])].filter(Boolean).join(' · ')}{wrist && e.wrist.palmsOnFloor ? (e.wrist.handlesOk && e.wrist.forearmsOk ? tr(' · zápästie: na podperách alebo predlaktiach', ' · wrist: on handles or forearms') : e.wrist.forearmsOk ? tr(' · zápästie: na predlaktiach', ' · wrist: on forearms') : tr(' · zápästie: na podperách', ' · wrist: on handles')) : ''}</span>
                  </span>
                  {/* the shape tells the two marks apart (a filled star, a crossed circle), not a colour */}
                  {(fav || banned) && <span className="flex shrink-0 gap-1" role="img" aria-label={banned ? tr('zakázaný', 'not offered') : tr('obľúbený', 'favourite')}>{fav && <Icon name="star" solid className="h-5 w-5" />}{banned && <Icon name="ban" className="h-5 w-5" />}</span>}
                  <Icon name="chevron-right" className="h-5 w-5 text-muted" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {list.length === 0 && <Muted>{tr('Nič sa nenašlo.', 'Nothing found.')}{filtered ? tr(' Skús zrušiť filtre.', ' Try clearing the filters.') : ''}</Muted>}
      {list.length > limit && <Btn variant="secondary" className="w-full" onClick={() => setLimit(limit + 60)}>{tr('Zobraziť ďalšie', 'Show more')}</Btn>}

      <Sheet open={sheet === 'loc'} onClose={() => setSheet(null)} title={tr('Miesto', 'Place')}>
        <ul role="radiogroup" aria-label={tr('Miesto', 'Place')} className="space-y-1">
          <Option label={tr('Všetky cviky', 'All exercises')} active={loc === 'all'} onClick={() => pick(() => setLoc('all'))} />
          {locations.map((l) => <Option key={l.id} label={tr(`Dostupné: ${l.name}`, `Available: ${l.name}`)} active={loc === l.id} onClick={() => pick(() => setLoc(l.id))} />)}
        </ul>
        <Muted className="mt-2">{tr('Dostupné sú cviky, ktoré tam s tvojím vybavením a obmedzeniami môžeš robiť.', 'Available means the exercises you can do there with your equipment and limitations.')}</Muted>
      </Sheet>
      <Sheet open={sheet === 'muscle'} onClose={() => setSheet(null)} title={tr('Hlavný sval', 'Primary muscle')}>
        <ul role="radiogroup" aria-label={tr('Hlavný sval', 'Primary muscle')} className="space-y-1">
          <Option label={tr('Všetky svaly', 'All muscles')} active={!muscle} onClick={() => pick(() => setMuscle(''))} />
          {Object.entries(MUSCLE_SK).sort((a, b) => a[1].localeCompare(b[1], locale())).map(([k, v]) => <Option key={k} label={v} active={muscle === k} onClick={() => pick(() => setMuscle(k))} />)}
        </ul>
      </Sheet>
      <Sheet open={sheet === 'pattern'} onClose={() => setSheet(null)} title={tr('Pohyb', 'Movement')}>
        <ul role="radiogroup" aria-label={tr('Pohyb', 'Movement')} className="space-y-1">
          <Option label={tr('Všetky pohyby', 'All movements')} active={!pattern} onClick={() => pick(() => setPattern(''))} />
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
  // one message at a time. `restore`: the preference before a ban, offered back with "Vrátiť" until the next change or the timeout
  const [snack, setSnack] = useState<{ text: string; restore?: { prev: ExercisePref | undefined } } | null>(null)
  const [error, setError] = useState('')
  const banning = useRef(false)
  if (!ex) {
    return (
      <Page title={tr('Cvik', 'Exercise')} onBack>
        <p>{tr('Cvik sa nenašiel.', 'The exercise was not found.')}</p>
        <Btn className="w-full" onClick={() => nav('/exercises', true)}>{tr('Prejsť na Cviky', 'Go to Exercises')}</Btn>
      </Page>
    )
  }
  /**
   * A failure is said on the screen instead of being lost. The changes do not wait for each other: leaving the note field by
   * tapping a button is one gesture, and both the note and the button must go through.
   */
  const act = async (fn: () => Promise<void>) => {
    setError('')
    try { await fn() } catch (e) { setError(errorText(e)) }
  }
  const ban = async () => {
    if (banning.current) return // a second tap before the screen caught up would offer back the ban itself
    banning.current = true
    await act(async () => {
      const prev = await hideExercise(id)
      if (!prev?.banned) setSnack({ text: tr('Cvik sa nebude ponúkať', 'The exercise will not be offered'), restore: { prev } })
    })
    banning.current = false
  }
  const unban = () => act(async () => { await unhideExercise(id); setSnack(null) })
  const undoBan = (prev: ExercisePref | undefined) => act(async () => { await restorePref(id, prev); setSnack(null) })
  const toggleFavorite = () => act(async () => { await savePref(id, { favorite: !pref?.favorite }); setSnack(null) })
  // a note saved after a ban ends the offer of the undo: the kept preference no longer has this note
  const saveNote = (text: string) => act(async () => { await savePref(id, { note: text }); setSnack({ text: tr('Poznámka uložená', 'Note saved') }) })
  return (
    <Page title={exName(ex)} onBack>
      {/* on = a coal fill, the sign of a selected option; the full red button is kept for the confirm step of a destructive action */}
      <div className="grid grid-cols-2 gap-2">
        <Btn variant={pref?.favorite ? 'primary' : 'secondary'} onClick={() => void toggleFavorite()}><Icon name="star" solid={!!pref?.favorite} className="mr-1.5 h-5 w-5 align-[-0.2em]" />{pref?.favorite ? tr('Obľúbený', 'Favourite') : tr('Obľúbiť', 'Add favourite')}</Btn>
        <Btn variant={pref?.banned ? 'primary' : 'secondary'} onClick={() => void (pref?.banned ? unban() : ban())}>{pref?.banned && <Icon name="ban" className="mr-1.5 h-5 w-5 align-[-0.2em]" />}{pref?.banned ? tr('Zakázaný', 'Not offered') : tr('Zakázať', "Don't offer")}</Btn>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      <Card><ExerciseView ex={ex} showName={false} showHistory onOpen={(i) => nav(`/exercises/${i}`)} /></Card>
      <Card>
        <CardTitle className="mb-1"><label htmlFor="own-note">{tr('Moja poznámka', 'My note')}</label></CardTitle>
        <textarea id="own-note" className="w-full" rows={3} placeholder={tr('Napríklad: sedadlo na 4, široký úchop bolí', 'For example: seat at 4, a wide grip hurts')} value={note ?? pref?.note ?? ''} onChange={(e) => setNote(e.target.value)}
          onBlur={() => { if (note != null && note.trim() !== (pref?.note ?? '')) void saveNote(note) }} />
        <Muted className="mt-1">{tr('Poznámku uvidíš aj počas tréningu pri tomto cviku.', 'You also see the note during a workout, next to this exercise.')}</Muted>
      </Card>
      {snack && (
        <Snackbar text={snack.text} ms={snack.restore ? UNDO_MS : 3000} onDone={() => setSnack(null)}
          action={snack.restore ? tr('Vrátiť', 'Undo') : undefined} onAction={snack.restore ? () => void undoBan(snack.restore?.prev) : undefined} />
      )}
    </Page>
  )
}
