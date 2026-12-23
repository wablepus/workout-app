// Settings: exercises and nutrition rows, profile, limitations, locations and equipment, appearance, training, backup and about.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { back, nav } from '../../app/router'
import { db, setSetting } from '../../db/db'
import { countsText, currentCounts, downloadFile, exportData, importBackup, markBackupDone, parseBackup, replaceNeedsQuestion, replaceQuestion, type Backup } from '../../db/backup'
import { dropSafetyCopy, readSafetyCopy, replaceKeepingCopy, restoreSafetyCopy, safetyCopyText } from '../../db/safetyCopy'
import { LANG_NAMES, getLang, locale, pluralEn, setLang, switchLang, tr, type Lang } from '../../core/i18n'
import { count, countEn, exName, fmtDate, fmtDec, uid } from '../../core/text'
import { patternLabel } from '../../core/generator'
import { limitationTexts } from '../../db/defaults'
import { renameDefaultPlaces } from '../../db/language'
import { rebuildDerived, unhideExercise } from '../../db/repo'
import { saveWeight } from '../../db/weightRepo'
import type { BanReason, Limitation, Location, Profile } from '../../core/types'
import { ActivityPicker } from '../ActivityPicker'
import { errorText } from '../errors'
import { Btn, Card, CardTitle, ChoiceChips, DangerAction, Field, ListRow, Muted, Notice, NumInput, Page, Sheet, Snackbar, Toggle, useBackClose } from '../kit'
import { Icon } from '../icons'
import { LocationEditor } from '../LocationEditor'
import { RowList, Section } from '../Section'
import { GOAL_SHORT } from '../nutrition/texts'
import { WEIGHT_INPUT_KG } from '../../core/nutrition/types'
import { useNutrition } from '../nutrition/useNutrition'

// the nutrition settings and their lists are loaded on their first opening
const NutritionSection = lazy(() => import('./NutritionSettings').then((m) => ({ default: m.NutritionSection })))
const NutritionListPage = lazy(() => import('./NutritionLists').then((m) => ({ default: m.NutritionListPage })))

const EXERCISES_ICON = 'M3 9v6M6 7v10M6 12h12M18 7v10M21 9v6'
/** The groups of the hub under the exercise library, in this order. */
const GROUPS = [['settings', tr('Nastavenia', 'Settings')], ['data', tr('Dáta', 'Data')]] as const
const SECTIONS: { id: string; label: string; group: (typeof GROUPS)[number][0]; icon: string }[] = [
  { id: 'strava', label: tr('Strava a cieľ', 'Food and goal'), group: 'settings', icon: 'M5 3v6a2 2 0 0 0 4 0V3M7 3v18M17 21V3c-2 1-3 4-3 8h3' },
  { id: 'profil', label: tr('Profil', 'Profile'), group: 'settings', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0' },
  { id: 'obmedzenia', label: tr('Obmedzenia (zápästie, panva)', 'Limitations (wrist, pelvis)'), group: 'settings', icon: 'M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z' },
  { id: 'miesta', label: tr('Miesta a vybavenie', 'Places and equipment'), group: 'settings', icon: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z' },
  { id: 'trening', label: tr('Tréning, časovač a obrázky', 'Workout, timer and images'), group: 'settings', icon: 'M12 8v5l3 2M9 2h6M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z' },
  { id: 'vzhlad', label: tr('Vzhľad', 'Appearance'), group: 'settings', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 3v18' },
  { id: 'zaloha', label: tr('Záloha a úložisko', 'Backup and storage'), group: 'data', icon: 'M12 3v12M7 10l5 5 5-5M4 21h16' },
  { id: 'o-aplikacii', label: tr('O aplikácii a zdroje', 'About the app and sources'), group: 'data', icon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7.5v.5' },
]
const THEMES = [['system', tr('Podľa systému', 'System')], ['light', tr('Svetlý', 'Light')], ['dark', tr('Tmavý', 'Dark')]] as const
const FONT_SCALES = [[1, tr('Bežná', 'Normal')], [1.15, tr('Väčšia', 'Larger')], [1.3, tr('Najväčšia', 'Largest')]] as const
/** How long the quiet "Uložené" stays after a change is stored (the same time as after logging the weight). */
const SAVED_MS = 2500

/**
 * Settings hub: the exercise library, the settings and the data as three headed groups, one row per section with its state in a
 * few words (about 22 characters fit at 375 px and the largest text); the detail is in the section.
 */
function Hub() {
  const { settings, locations, limitations, profile, exercises } = useApp()
  const nutrition = useNutrition()
  const target = nutrition.target
  const active = limitations.filter((l) => l.status === 'active').length
  const value: Record<string, string> = {
    // the goal only through visibleTarget (never under 18, in pregnancy or for a blocked lose goal)
    strava: nutrition.loading ? ''
      : nutrition.gates.module === 'under18' || nutrition.gates.module === 'pregnancy' ? tr('Nedostupné', 'Unavailable')
      : nutrition.visibleTarget ? GOAL_SHORT[nutrition.visibleTarget.goal]
      : nutrition.targetBlocked ? tr('Vyber nový cieľ', 'Choose a new goal')
      : target ? tr('Najprv doplň profil', 'Fill in profile first') : tr('Nenastavené', 'Not set'),
    profil: profile ? tr(`${count(profile.plannedSessionsPerWeek, 'tréning', 'tréningy', 'tréningov')} týždenne`, `${countEn(profile.plannedSessionsPerWeek, 'workout', 'workouts')} a week`) : '',
    obmedzenia: active ? tr(count(active, 'aktívne', 'aktívne', 'aktívnych'), countEn(active, 'active', 'active')) : tr('Žiadne aktívne', 'None active'),
    miesta: tr(count(locations.length, 'miesto', 'miesta', 'miest'), countEn(locations.length, 'place', 'places')),
    trening: settings.restSound && settings.restVibrate ? tr('Zvuk a vibrácia', 'Sound and vibration') : settings.restSound ? tr('Len zvuk', 'Sound only') : settings.restVibrate ? tr('Len vibrácia', 'Vibration only') : tr('Bez upozornenia', 'No alert'),
    vzhlad: THEMES.find(([v]) => v === settings.theme)?.[1] ?? '',
    zaloha: settings.lastBackupAt ? tr(`Naposledy ${fmtDate(settings.lastBackupAt)}`, `Last ${fmtDate(settings.lastBackupAt)}`) : tr('Zatiaľ žiadna', 'None yet'),
    'o-aplikacii': tr(`Verzia ${__APP_VERSION__}`, `Version ${__APP_VERSION__}`),
  }
  return (
    <Page title={tr('Viac', 'More')}>
      <Section lead title={tr('Knižnica', 'Library')}>
        <RowList><ListRow icon={EXERCISES_ICON} label={tr('Cviky', 'Exercises')} value={tr(count(exercises.length, 'cvik', 'cviky', 'cvikov'), countEn(exercises.length, 'exercise', 'exercises'))} onClick={() => nav('/exercises')} /></RowList>
      </Section>
      {GROUPS.map(([g, heading]) => (
        <Section key={g} title={heading}>
          <RowList>{SECTIONS.filter((s) => s.group === g).map((s) => <ListRow key={s.id} icon={s.icon} label={s.label} value={value[s.id]} onClick={() => nav(`/settings/${s.id}`)} />)}</RowList>
        </Section>
      ))}
    </Page>
  )
}

/** `sub`: a page under a section (Strava a cieľ > Moje jedlá, Vlastné potraviny). */
export function Settings({ section, sub }: { section?: string; sub?: string }) {
  if (!section) return <Hub />
  if (section === 'strava' && sub) return <NutritionListPage sub={sub} />
  const title = SECTIONS.find((s) => s.id === section)?.label ?? tr('Nastavenia', 'Settings')
  return (
    <Page title={title} onBack={() => back('/settings')}>
      {section === 'strava' && <Suspense fallback={<Muted>{tr('Načítava sa…', 'Loading…')}</Muted>}><NutritionSection /></Suspense>}
      {section === 'profil' && <ProfileSection />}
      {section === 'obmedzenia' && <LimitationsSection />}
      {section === 'miesta' && <LocationsSection />}
      {section === 'trening' && <TrainingSection />}
      {section === 'vzhlad' && <LookSection />}
      {section === 'zaloha' && <BackupSection />}
      {section === 'o-aplikacii' && <AboutSection />}
    </Page>
  )
}

/** Every change of the profile is stored at once. A typed number says "Uložené" under its field; a failed write is said in words. */
function ProfileSection() {
  const { profile, settings } = useApp()
  const [p, setP] = useState<Profile | null>(profile)
  const weight = useLiveQuery(async () => (await db.weightEntries.orderBy('date').last())?.kg, [], undefined)
  const [saved, setSaved] = useState<'age' | 'height' | 'weight' | null>(null)
  const [error, setError] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  if (!p) return null
  const stored = (write: PromiseLike<unknown>, field: typeof saved = null) => {
    void Promise.resolve(write).then(() => {
      setError(''); setSaved(field)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setSaved(null), SAVED_MS)
    }, (e: unknown) => { setSaved(null); setError(errorText(e, tr('Zmena sa neuložila. Skús to znova.', 'The change was not saved. Try again.'))) })
  }
  const save = (next: Profile, field?: typeof saved) => { setP(next); stored(db.profile.put({ ...next, updatedAt: new Date().toISOString() }), field) }
  /** An empty field or a number out of range stores nothing, so the "Uložené" of the previous value goes away. */
  const typed = (apply: (v: number) => void) => (v: number | null) => { if (v == null) setSaved(null); else apply(v) }
  const weightHint = `${settings.hideWeight ? tr('Hmotnosť je skrytá. ', 'Weight is hidden. ') : ''}${saved === 'weight' ? tr('Uložené ako dnešný záznam.', 'Saved as today\'s entry.') : settings.hideWeight ? tr('Nová hodnota sa uloží ako dnešný záznam.', 'A new value is saved as today\'s entry.') : tr('Uloží sa ako dnešný záznam.', 'It is saved as today\'s entry.')}`
  return (
    <Card className="space-y-3">
      <ChoiceChips label={tr('Pohlavie', 'Sex')} options={[['male', tr('Muž', 'Male')], ['female', tr('Žena', 'Female')]] as const} value={p.sex} onChange={(v) => save({ ...p, sex: v })} />
      <div className="grid grid-cols-3 gap-2">
        <Field label={tr('Vek', 'Age')} hint={saved === 'age' ? tr('Uložené', 'Saved') : undefined}><NumInput className="w-full" min={10} max={100} unit={tr('rokov', 'years')} ariaLabel={tr('Vek', 'Age')} value={p.ageYears} onChange={typed((v) => save({ ...p, ageYears: v }, 'age'))} /></Field>
        <Field label={tr('Výška (cm)', 'Height (cm)')} hint={saved === 'height' ? tr('Uložené', 'Saved') : undefined}><NumInput className="w-full" min={100} max={250} unit="cm" ariaLabel={tr('Výška v cm', 'Height in cm')} value={p.heightCm} onChange={typed((v) => save({ ...p, heightCm: v }, 'height'))} /></Field>
        <Field label={tr('Hmotnosť (kg)', 'Weight (kg)')} hint={weightHint}><NumInput className="w-full" step={0.1} min={WEIGHT_INPUT_KG.min} max={WEIGHT_INPUT_KG.max} unit="kg" ariaLabel={tr('Hmotnosť v kg', 'Weight in kg')} value={settings.hideWeight ? null : weight ?? null} onChange={typed((v) => stored(saveWeight(v), 'weight'))} /></Field>
      </div>
      {/* the same confirmation for a screen reader, which does not see the line under the field change */}
      <p role="status" className="sr-only">{saved ? tr('Uložené', 'Saved') : ''}</p>
      {error && <div role="alert"><Notice tone="danger">{error}</Notice></div>}
      <ChoiceChips label={tr('Koľkokrát týždenne chceš trénovať', 'How many times a week you want to train')} options={[[2, '2'], [3, '3'], [4, '4']] as const} value={p.plannedSessionsPerWeek} onChange={(n) => save({ ...p, plannedSessionsPerWeek: n })} hint={tr('Podľa toho Dnes ukazuje, koľko tréningov máš tento týždeň za sebou.', 'Today uses it to show how many workouts you have done this week.')} />
      <ActivityPicker value={p.activityLevel} onChange={(v) => save({ ...p, activityLevel: v })} />
    </Card>
  )
}

const BAN_REASON: Record<BanReason, string> = { wrist_pain: tr('Bolelo pri ňom zápästie', 'The wrist hurt with it'), swap: tr('Skrytý pri výmene cviku', 'Hidden when swapping an exercise') }

/** Exercises that are not offered (hidden in a workout or banned in the exercise list), each with "Zrušiť". */
function HiddenExercises() {
  const { prefs, byId } = useApp()
  const list = Object.values(prefs).filter((p) => p.banned).sort((a, b) => (b.bannedAt ?? b.updatedAt).localeCompare(a.bannedAt ?? a.updatedAt))
  return (
    <Card className="space-y-2">
      <CardTitle>{tr('Neponúkané cviky', 'Exercises not offered')}</CardTitle>
      <Muted>{tr('Nedostanú sa do tréningu ani medzi náhrady, kým to nezrušíš.', 'They do not appear in workouts or among substitutes until you cancel this.')}</Muted>
      {list.length === 0 && <Muted>{tr('Zatiaľ žiadne. Cvik skryješ počas tréningu v ďalších možnostiach cviku (Bolí zápästie alebo Vymeniť cvik) alebo v zozname cvikov.', 'None yet. You can hide an exercise during a workout in its more options (Wrist hurts or Swap exercise) or in the exercise list.')}</Muted>}
      <ul className="divide-y divide-line">
        {list.map((p) => (
          <li key={p.exerciseId} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">{byId.has(p.exerciseId) ? exName(byId.get(p.exerciseId)!) : p.exerciseId}</span>
              <span className="block text-sm text-muted">{p.bannedReason ? BAN_REASON[p.bannedReason] : tr('Zakázaný v zozname cvikov', 'Not offered in the exercise list')}{p.bannedAt ? tr(` · od ${fmtDate(p.bannedAt)}`, ` · since ${fmtDate(p.bannedAt)}`) : ''}</span>
            </span>
            <Btn size="sm" variant="secondary" onClick={() => void unhideExercise(p.exerciseId)}>{tr('Zrušiť', 'Cancel')}</Btn>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function LimitationsSection() {
  const { limitations } = useApp()
  const [form, setForm] = useState({ bodyPart: '', cannot: '', can: '' })
  const [undo, setUndo] = useState<Limitation | null>(null) // a custom limitation deleted a moment ago
  const [message, setMessage] = useState('') // a failed delete or undo
  const upd = (l: Limitation, patch: Partial<Limitation>) => db.limitations.put({ ...l, ...patch, updatedAt: new Date().toISOString(), resolvedAt: patch.status === 'resolved' ? new Date().toISOString() : undefined })
  async function remove(l: Limitation) {
    try { await db.limitations.delete(l.id) } catch (e) { setMessage(errorText(e)); return }
    setUndo(l)
  }
  return (
    <>
      <Notice>{tr('Sú to tvoje údaje, nie lekárske diagnózy. Aplikácia nediagnostikuje a nesľubuje nápravu. Pri bolesti sa obráť na fyzioterapeuta alebo lekára.', 'This is your own information, not a medical diagnosis. The app does not diagnose and does not promise to fix anything. If you feel pain, see a physiotherapist or a doctor.')}</Notice>
      {limitations.map((l) => (
        <Card key={l.id} className="space-y-2">
          <Toggle label={limitationTexts(l).bodyPart.charAt(0).toLocaleUpperCase(locale()) + limitationTexts(l).bodyPart.slice(1)} hint={l.status === 'active' ? tr('Zapnuté: aplikácia ho zohľadňuje', 'On: the app takes it into account') : tr('Vypnuté: aplikácia ho nezohľadňuje', 'Off: the app does not take it into account')} checked={l.status === 'active'} onChange={(v) => void upd(l, { status: v ? 'active' : 'resolved' })} />
          <div className="break-words text-sm"><b>{tr('Nejde:', 'Cannot:')}</b> {limitationTexts(l).cannot}</div>
          <div className="break-words text-sm"><b>{tr('Ide:', 'Can:')}</b> {limitationTexts(l).can}</div>
          {l.code === 'pelvic_tilt' && (
            <ChoiceChips label={tr('Typ náklonu panvy', 'Type of pelvic tilt')} options={[['unknown', tr('Neviem', 'Not sure')], ['anterior', tr('Predný', 'Anterior')], ['posterior', tr('Zadný', 'Posterior')]] as const} value={l.pelvicTiltType} onChange={(v) => void upd(l, { pelvicTiltType: v })} />
          )}
          {l.code === 'wrist_extension_load' && (
            <>
              <Muted>{tr('Pri aktívnom obmedzení sa nikdy neponúkne cvik s oporou o dlane na rovnej podlahe. Kľuky idú len na podperách, plank na predlaktiach.', 'While the limitation is active, an exercise with the palms on a flat floor is never offered. Push-ups are done only on handles, the plank on the forearms.')}</Muted>
              <Toggle label={tr('Kľak na štyroch na predlaktiach alebo päsťach zvládam bez bolesti', 'I can kneel on all fours on my forearms or fists without pain')} hint={tr('Až potom sa ponúknu bird dog a mačka-krava. Klinický zdroj pre tieto varianty sa nenašiel, rozhoduješ ty.', 'Only then are the bird dog and cat-cow offered. No clinical source was found for these variants, you decide.')} checked={!!l.quadrupedOk} onChange={(v) => void upd(l, { quadrupedOk: v })} />
            </>
          )}
          {/* deleted at once, with "Vrátiť" in the snackbar */}
          {l.code === 'custom' && <Btn variant="danger-ghost" size="sm" className="-ml-3" aria-label={tr(`Zmazať obmedzenie: ${l.bodyPart}`, `Delete limitation: ${l.bodyPart}`)} onClick={() => void remove(l)}>{tr('Zmazať', 'Delete')}</Btn>}
        </Card>
      ))}
      <HiddenExercises />
      <Card className="space-y-2">
        <CardTitle>{tr('Pridať vlastné obmedzenie', 'Add your own limitation')}</CardTitle>
        <Field label={tr('Časť tela', 'Body part')}><input className="w-full" value={form.bodyPart} onChange={(e) => setForm({ ...form, bodyPart: e.target.value })} /></Field>
        <Field label={tr('Čo nejde', 'What you cannot do')}><input className="w-full" value={form.cannot} onChange={(e) => setForm({ ...form, cannot: e.target.value })} /></Field>
        <Field label={tr('Čo ide', 'What you can do')}><input className="w-full" value={form.can} onChange={(e) => setForm({ ...form, can: e.target.value })} /></Field>
        <Muted>{tr('Vlastné obmedzenie je len poznámka. Cviky, ktoré ti nevyhovujú, skry počas tréningu alebo zakáž v zozname cvikov.', 'Your own limitation is only a note. Hide the exercises that do not suit you during a workout or turn them off in the exercise list.')}</Muted>
        <Btn disabled={!form.bodyPart.trim()} onClick={async () => { const t = new Date().toISOString(); await db.limitations.put({ id: uid(), code: 'custom', ...form, pelvicTiltType: null, status: 'active', createdAt: t, updatedAt: t }); setForm({ bodyPart: '', cannot: '', can: '' }) }}>{tr('Pridať', 'Add')}</Btn>
        {!form.bodyPart.trim() && <Muted>{tr('Najprv vyplň časť tela.', 'Fill in the body part first.')}</Muted>}
      </Card>
      {undo && <Snackbar text={tr(`Obmedzenie ${undo.bodyPart} je zmazané.`, `Limitation ${undo.bodyPart} deleted.`)} action={tr('Vrátiť', 'Undo')} onAction={() => { void db.limitations.put(undo).catch((e: unknown) => setMessage(errorText(e))); setUndo(null) }} onDone={() => setUndo(null)} />}
      {/* an error is not a snackbar: it stays until it is closed */}
      {message && <Notice tone="danger"><span className="flex items-start gap-2"><span className="min-w-0 flex-1" role="alert">{message}</span><Btn variant="ghost" size="sm" className="-my-2 shrink-0" onClick={() => setMessage('')}>{tr('Zavrieť', 'Close')}</Btn></span></Notice>}
    </>
  )
}

function LocationsSection() {
  const { locations } = useApp()
  const [editing, setEditing] = useState<Location | null>(null)
  const [original, setOriginal] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [saved, setSaved] = useState('')
  const dirty = editing != null && JSON.stringify(editing) !== original
  const open = (l: Location) => { setEditing(l); setOriginal(JSON.stringify(l)) }
  const close = () => { setEditing(null); setConfirm(false) }
  const save = async () => { if (!editing) return; await db.locations.put({ ...editing, updatedAt: new Date().toISOString() }); setSaved(tr(`Uložené: ${editing.name}`, `Saved: ${editing.name}`)); close() }
  const leave = () => { if (dirty) setConfirm(true); else close() }
  // the editor has its own history entry: Back from the header (history.back) and the Android back gesture both come here first,
  // and unsaved changes are never dropped without asking
  useBackClose(editing != null && !confirm, leave)

  if (editing) {
    return (
      <>
        <LocationEditor value={editing} onChange={setEditing} />
        <Notice>{tr('Zmena vybavenia platí od najbližšieho generovania. História ostáva.', 'A change of equipment applies from the next workout the app builds. History stays.')}</Notice>
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 flex gap-2 border-t border-line bg-ground px-4 py-2">
          <Btn variant="secondary" size="lg" onClick={leave}>{tr('Zrušiť', 'Cancel')}</Btn>
          <Btn size="lg" className="flex-1" onClick={() => void save()}>{tr('Uložiť', 'Save')}</Btn>
        </div>
        {editing.kind === 'other' && (
          <DangerAction label={tr('Archivovať miesto', 'Archive place')} question={tr(`Archivovať miesto ${editing.name}? Z ponuky miest zmizne, jeho tréningy v histórii ostanú.`, `Archive the place ${editing.name}? It disappears from the list of places, its workouts stay in History.`)} confirm={tr('Archivovať', 'Archive')}
            onConfirm={async () => { await db.locations.put({ ...editing, archived: true, updatedAt: new Date().toISOString() }); close() }} />
        )}
        <Sheet open={confirm} onClose={() => setConfirm(false)} title={tr('Zahodiť zmeny?', 'Discard changes?')}>
          <Muted className="mb-3">{tr(`Zmeny miesta ${editing.name} ešte nie sú uložené.`, `The changes to the place ${editing.name} are not saved yet.`)}</Muted>
          <div className="space-y-2">
            <Btn size="lg" className="w-full" onClick={() => void save()}>{tr('Uložiť', 'Save')}</Btn>
            <Btn size="lg" variant="danger-ghost" className="w-full" onClick={close}>{tr('Zahodiť', 'Discard')}</Btn>
          </div>
        </Sheet>
      </>
    )
  }
  return (
    <>
      {locations.map((l) => (
        <Card key={l.id}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0"><b className="break-words">{l.name}</b><Muted>{tr(count(l.equipment.length, 'položka vybavenia', 'položky vybavenia', 'položiek vybavenia'), countEn(l.equipment.length, 'equipment item', 'equipment items'))}</Muted></div>
            {/* the name tells the two buttons apart for a screen reader */}
            <Btn variant="secondary" className="shrink-0" aria-label={tr(`Upraviť: ${l.name}`, `Edit: ${l.name}`)} onClick={() => open(l)}>{tr('Upraviť', 'Edit')}</Btn>
          </div>
        </Card>
      ))}
      {saved && <Snackbar text={saved} ms={3000} onDone={() => setSaved('')} />}
      <Btn size="lg" variant="secondary" className="w-full" onClick={() => open({ id: uid(), name: tr('Nové miesto', 'New place'), kind: 'other', equipment: [{ token: 'mat' }], archived: false, updatedAt: new Date().toISOString() })}><Icon name="plus" className="mr-1.5 h-5 w-5 align-[-0.2em]" />{tr('Pridať miesto', 'Add place')}</Btn>
    </>
  )
}

function TrainingSection() {
  const { settings } = useApp()
  const [undo, setUndo] = useState<string[] | null>(null) // the carried-over movements cleared a moment ago
  return (
    <Card>
      <Toggle label={tr('Displej nezhasína počas tréningu', 'Keep the screen on during a workout')} hint={tr('Počas tréningu ostane displej zapnutý. Šetrič batérie tomu môže zabrániť.', 'The screen stays on during a workout. A battery saver can prevent it.')} checked={settings.keepScreenOn} onChange={(v) => void setSetting('keepScreenOn', v)} />
      <Toggle label={tr('Zvuk na konci prestávky', 'Sound at the end of the rest')} checked={settings.restSound} onChange={(v) => void setSetting('restSound', v)} />
      <Toggle label={tr('Vibrácia na konci prestávky', 'Vibration at the end of the rest')} checked={settings.restVibrate} onChange={(v) => void setSetting('restVibrate', v)} />
      <Toggle label={tr('Zobrazovať obrázky cvikov', 'Show exercise images')} hint={tr('Obrázky sa sťahujú z internetu a po prvom zobrazení ostanú uložené v telefóne.', 'Images are downloaded from the internet and stay stored in the phone after they are first shown.')} checked={settings.showImages} onChange={(v) => void setSetting('showImages', v)} />
      <Notice tone="warn">{tr('Koniec prestávky ohlási aplikácia spoľahlivo len vtedy, keď je otvorená a displej je zapnutý. Keď telefón zamkneš alebo prepneš do inej aplikácie, upozornenie môže meškať alebo neprísť. Zvyšný čas sa po návrate vždy prepočíta správne.', 'The app signals the end of the rest reliably only when it is open and the screen is on. If you lock the phone or switch to another app, the alert may be late or not come. The remaining time is always recalculated correctly when you return.')}</Notice>
      {settings.carryOver.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="break-words text-sm"><b>{tr('Doplní sa pri tréningu v posilňovni:', 'To be added in a gym workout:')}</b> {settings.carryOver.map(patternLabel).join(', ')}</p>
          <Muted className="mt-1">{tr('Pre tieto pohyby sa pri tréningu mimo posilňovne nenašiel vhodný cvik, preto ich aplikácia pridá do tréningu v posilňovni (partia Celé telo, Horná časť alebo Ťah).', 'No suitable exercise was found for these movements in workouts outside the gym, so the app adds them to a gym workout (focus Full body, Upper body or Pull).')}</Muted>
          {/* cleared at once, with "Vrátiť" in the snackbar */}
          <Btn size="sm" variant="danger-ghost" className="-ml-3" onClick={() => { const old = settings.carryOver; void setSetting('carryOver', []).then(() => setUndo(old)) }}>{tr('Vymazať zoznam', 'Clear list')}</Btn>
        </div>
      )}
      {undo && <Snackbar text={tr('Zoznam na doplnenie je vymazaný.', 'The list of movements to add is cleared.')} action={tr('Vrátiť', 'Undo')} onAction={() => { void setSetting('carryOver', undo); setUndo(null) }} onDone={() => setUndo(null)} />}
    </Card>
  )
}

function LookSection() {
  const { settings, byId, rules, locations } = useApp()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /**
   * The language is a choice of this device (localStorage, core/i18n.ts). What the app itself stored as text follows it first:
   * the two first places while they still have their built-in names, and the record sentences of finished workouts. Then the
   * page reloads and every text is built in the new language. A failure leaves everything in the old one.
   */
  async function changeLang(l: Lang) {
    if (busy || l === getLang()) return
    const old = getLang()
    setBusy(true); setError('')
    try {
      setLang(l)
      await renameDefaultPlaces(old, l)
      await rebuildDerived({ byId, rules, locations })
      switchLang(l)
    } catch (e) {
      setLang(old)
      await renameDefaultPlaces(l, old).catch(() => undefined)
      setError(errorText(e)); setBusy(false)
    }
  }
  return (
    <Card className="space-y-4">
      <ChoiceChips label={tr('Režim', 'Theme')} options={THEMES} value={settings.theme} onChange={(v) => void setSetting('theme', v)} />
      <ChoiceChips label={tr('Veľkosť textu', 'Text size')} options={FONT_SCALES} value={settings.fontScale as (typeof FONT_SCALES)[number][0]} onChange={(v) => void setSetting('fontScale', v)} />
      {/* both names of the label and both options are written in their own language, so the switch can be found from either one */}
      <ChoiceChips label="Jazyk / Language" options={LANG_NAMES} value={getLang()} onChange={(l) => void changeLang(l)} />{/* i18n-ok */}
      {error && <Notice tone="danger">{error}</Notice>}
    </Card>
  )
}

/** The result of a backup action, shown next to the button that started it. `detail`: the technical reason, under the plain sentence. */
interface BackupMsg { at: 'export' | 'import' | 'copy'; tone: 'info' | 'warn' | 'danger'; text: string; detail?: string }

const BackupNotice = ({ msg }: { msg: BackupMsg }) => (
  <div role={msg.tone === 'info' ? 'status' : 'alert'}>
    <Notice tone={msg.tone}>{msg.text}{msg.detail && <span className="mt-1 block break-words">{tr('Podrobnosť:', 'Details:')} {msg.detail}</span>}</Notice>
  </div>
)

function BackupSection() {
  const { settings, byId, rules, locations } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ backup: Backup; counts: Record<string, number> } | null>(null)
  const [armed, setArmed] = useState(false) // the question before "Nahradiť všetko" is shown
  const [dropArmed, setDropArmed] = useState(false) // the question before "Zahodiť odložené dáta" is shown
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<BackupMsg | null>(null)
  const [persistNote, setPersistNote] = useState('')
  const est = useLiveQuery(async () => { try { const e = await navigator.storage?.estimate?.(); return e ? { used: e.usage ?? 0, quota: e.quota ?? 0 } : null } catch { return null } }, [], null)
  // what the app holds now in the tables of the chosen file: the question before a replace names it
  const current = useLiveQuery(() => (pending ? currentCounts(pending.backup) : undefined), [pending])
  // what the last "Nahradiť všetko" removed, set aside on the phone (db/safetyCopy.ts)
  const copy = useLiveQuery(() => readSafetyCopy(), [], null)

  /** `at`: where the result is shown (the backup card, or the restore card for "Najprv zálohovať súčasné dáta"). */
  async function doExport(at: BackupMsg['at']) {
    if (busy) return
    setBusy(true); setMsg(null)
    try {
      const { json, filename, counts } = await exportData(rules.meta?.version)
      const file = new File([json], filename, { type: 'application/json' })
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: filename }); await markBackupDone(); setMsg({ at, tone: 'info', text: tr('Záloha odoslaná cez zdieľanie.', 'The backup was sent through sharing.') }); return } catch { /* cancelled, save the file instead */ }
      }
      downloadFile(filename, json)
      await markBackupDone()
      const what = countsText(counts)
      setMsg({ at, tone: 'info', text: tr(`Záloha je uložená${what ? ` (${what})` : ''}. Súbor nájdeš v priečinku Stiahnuté. Ulož ho aj mimo telefónu.`, `The backup is saved${what ? ` (${what})` : ''}. You will find the file in the Downloads folder. Also keep it outside the phone.`) })
    } catch (e) {
      setMsg({ at, tone: 'danger', text: errorText(e, tr('Zálohu sa nepodarilo vytvoriť. Dáta v aplikácii ostali bez zmeny. Skús to znova.', 'The backup could not be created. The data in the app stayed unchanged. Try again.')) })
    } finally { setBusy(false) }
  }
  async function onFile(f: File | undefined) {
    if (!f) return
    setPending(null); setArmed(false)
    let text: string
    try { text = await f.text() } catch (e) { setMsg({ at: 'import', tone: 'danger', text: errorText(e, tr('Súbor sa nepodarilo otvoriť. Vyber ho znova.', 'The file could not be opened. Choose it again.')) }); return }
    const r = parseBackup(text)
    if (!r.ok) { setMsg({ at: 'import', tone: 'danger', text: r.error, detail: r.detail }); return }
    setPending({ backup: r.backup, counts: r.counts }); setMsg(null)
  }
  async function doImport(mode: 'replace' | 'merge') {
    if (!pending || busy) return
    setBusy(true); setMsg(null)
    try {
      // the import is one transaction, so a failure leaves the data as they were; a replace first sets aside what the app holds
      try { await (mode === 'replace' ? replaceKeepingCopy(pending.backup, rules.meta?.version) : importBackup(pending.backup, mode)) } catch (e) {
        setMsg({ at: 'import', tone: 'danger', text: errorText(e, tr('Obnova sa nepodarila. Dáta v aplikácii ostali bez zmeny. Skús to znova alebo vyber inú zálohu.', 'The restore failed. The data in the app stayed unchanged. Try again or choose another backup.')) })
        return
      }
      setPending(null); setArmed(false)
      const done = mode === 'replace' ? tr('Záloha je obnovená. Čo bolo v aplikácii predtým, je odložené nižšie a dá sa vrátiť.', 'The backup is restored. What the app held before is set aside below and can be put back.') : tr('Záloha je zlúčená s dátami v aplikácii.', 'The backup is merged with the data in the app.')
      try { await rebuildDerived({ byId, rules, locations }) } catch (e) { // suggestions and records from the imported history
        console.error(e)
        setMsg({ at: 'import', tone: 'warn', text: tr(`${done} Návrhy ďalších váh a rekordy sa z nej nepodarilo prepočítať. Vyber súbor znova a obnovu zopakuj.`, `${done} The suggestions for next weights and the records could not be recalculated from it. Choose the file again and repeat the restore.`) })
        return
      }
      setMsg({ at: 'import', tone: 'info', text: done })
    } finally { setBusy(false) }
  }
  /** Puts back what the last replace removed; what the app holds now takes its place in the copy, so the same button takes it back. */
  async function putBack() {
    if (busy) return
    setBusy(true); setMsg(null)
    try {
      // the copy is a whole state of the app, with its suggestions and records, so nothing has to be recomputed after it
      await restoreSafetyCopy(rules.meta?.version)
      setMsg({ at: 'copy', tone: 'info', text: tr('Odložené dáta sú späť. Čo bolo v aplikácii doteraz, je odložené namiesto nich.', 'The data set aside is back. What the app held until now is set aside in its place.') })
    } catch (e) {
      setMsg({ at: 'copy', tone: 'danger', text: errorText(e, tr('Odložené dáta sa nepodarilo vrátiť. Dáta v aplikácii ostali bez zmeny. Skús to znova.', 'The data set aside could not be put back. The data in the app stayed unchanged. Try again.')) })
    } finally { setBusy(false) }
  }
  async function dropCopy() {
    if (busy) return
    setBusy(true); setMsg(null)
    try {
      await dropSafetyCopy()
      setDropArmed(false)
      setMsg({ at: 'copy', tone: 'info', text: tr('Odložené dáta sú zahodené.', 'The data set aside is discarded.') })
    } catch (e) {
      setMsg({ at: 'copy', tone: 'danger', text: errorText(e, tr('Odložené dáta sa nepodarilo zahodiť. Skús to znova.', 'The data set aside could not be discarded. Try again.')) })
    } finally { setBusy(false) }
  }
  async function protect() {
    const granted = (await navigator.storage?.persist?.().catch(() => false)) ?? false
    await setSetting('persistGranted', granted)
    setPersistNote(granted ? '' : tr('Prehliadač to zatiaľ nepovolil. Skús to znova po nainštalovaní aplikácie.', 'The browser has not allowed it yet. Try again after installing the app.'))
  }

  const exportedAt = pending ? new Date(pending.backup.exportedAt) : null
  const fileWhen = exportedAt && !Number.isNaN(exportedAt.getTime()) ? ` (${exportedAt.toLocaleString(locale(), tr<Intl.DateTimeFormatOptions | undefined>(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))})` : ''
  const fileWhat = pending ? countsText(pending.counts) : ''
  const importMsg = msg?.at === 'import' && <BackupNotice msg={msg} />
  return (
    <>
      <Notice tone="warn">{tr('Všetky dáta sú len v tomto telefóne. Vymazanie dát stránky v Chrome ich zmaže aj v nainštalovanej aplikácii. Záloha je jediná poistka, rob ju pravidelne a ulož aj mimo telefónu.', 'All data is only on this phone. Clearing the site data in Chrome deletes it in the installed app too. A backup is the only safeguard, make one regularly and also keep it outside the phone.')}</Notice>
      <Card className="space-y-2">
        <CardTitle>{tr('Záloha do súboru', 'Backup to a file')}</CardTitle>
        <Muted>{settings.lastBackupAt ? tr(`Posledná záloha: ${fmtDate(settings.lastBackupAt)}`, `Last backup: ${fmtDate(settings.lastBackupAt)}`) : tr('Zálohu zatiaľ nemáš.', 'You do not have a backup yet.')}</Muted>
        {/* while a file waits for a decision, "Zlúčiť" is the one filled action of the screen */}
        <Btn size="lg" variant={pending ? 'secondary' : 'primary'} className="w-full" disabled={busy} onClick={() => void doExport('export')}>{tr('Zálohovať dáta', 'Back up data')}</Btn>
        {msg?.at === 'export' && <BackupNotice msg={msg} />}
      </Card>
      <Card className="space-y-2">
        <CardTitle>{tr('Obnova zo zálohy', 'Restore from a backup')}</CardTitle>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void onFile(f) }} />
        <Btn variant="secondary" size="lg" className="w-full" disabled={busy} onClick={() => fileRef.current?.click()}>{tr('Vybrať súbor zálohy', 'Choose backup file')}</Btn>
        {pending ? (
          <div className="space-y-3 border-t border-line pt-3">
            <p className="text-sm font-medium">{fileWhat ? tr(`V zálohe${fileWhen}: ${fileWhat}.`, `In the backup${fileWhen}: ${fileWhat}.`) : tr(`V zálohe${fileWhen} nie sú tréningy, váženia ani jedlá.`, `The backup${fileWhen} contains no workouts, weigh-ins or meals.`)}</p>
            <Notice tone="warn">{tr('Obnova mení dáta v tomto telefóne. Najprv si zálohuj, čo v ňom je teraz, aby sa k tomu dalo vrátiť.', 'A restore changes the data on this phone. First back up what is on it now, so that you can go back to it.')}</Notice>
            <Btn variant="secondary" className="w-full" disabled={busy} onClick={() => void doExport('import')}>{tr('Najprv zálohovať súčasné dáta', 'Back up current data first')}</Btn>
            {importMsg}
            {!armed && (
              <>
                <Muted>{tr('Zlúčiť pridá záznamy, ktoré v aplikácii chýbajú. Pri rovnakom zázname ostane novší a nastavenia sa nemenia. Nahradiť všetko zmaže, čo je teraz v aplikácii, a nechá len obsah zálohy.', 'Merge adds the records that are missing in the app. Of two versions of the same record the newer one stays, and the settings do not change. Replace everything deletes what is in the app now and keeps only the content of the backup.')}</Muted>
                <Btn size="lg" className="w-full" disabled={busy} onClick={() => void doImport('merge')}>{tr('Zlúčiť', 'Merge')}</Btn>
                <Btn variant="ghost" className="w-full" disabled={busy} onClick={() => { setPending(null); setMsg(null) }}>{tr('Zrušiť', 'Cancel')}</Btn>
              </>
            )}
            <DangerAction label={tr('Nahradiť všetko', 'Replace everything')} question={replaceQuestion(current ?? {}, copy?.counts)} confirm={tr('Nahradiť všetko', 'Replace everything')} disabled={busy || !current}
              direct={!!current && !replaceNeedsQuestion(current, copy?.counts)} /* a fresh install has no records to lose: no question */ armed={armed} onArmedChange={setArmed} onConfirm={() => void doImport('replace')} />
          </div>
        ) : importMsg}
      </Card>
      {copy ? (
        <Card className="space-y-2">
          <CardTitle>{tr('Odložené dáta', 'Data set aside')}</CardTitle>
          <Muted>{safetyCopyText(copy)} {tr('Sú len v tomto telefóne, zálohu do súboru nenahrádzajú.', 'It is only on this phone and does not replace a backup file.')}</Muted>
          {msg?.at === 'copy' && <BackupNotice msg={msg} />}
          {/* putting back swaps the two states, so it can be taken back the same way and needs no question; discarding cannot */}
          {!dropArmed && <Btn variant="secondary" size="lg" className="w-full" disabled={busy} onClick={() => void putBack()}>{tr('Vrátiť odložené dáta', 'Put back the data set aside')}</Btn>}
          <DangerAction label={tr('Zahodiť odložené dáta', 'Discard the data set aside')} question={tr('Zahodiť odložené dáta? K stavu spred posledného nahradenia sa potom už nedá vrátiť.', 'Discard the data set aside? After that the state before the last replace cannot be brought back.')} confirm={tr('Zahodiť', 'Discard')}
            disabled={busy} armed={dropArmed} onArmedChange={setDropArmed} onConfirm={() => void dropCopy()} />
        </Card>
      ) : msg?.at === 'copy' && <BackupNotice msg={msg} />}
      <Card className="space-y-2">
        <ChoiceChips label={tr('Pripomienka zálohy', 'Backup reminder')} options={[7, 14, 30, 0].map((d) => [d, d ? tr(`po ${d} dňoch`, `after ${d} ${pluralEn(d, 'day', 'days')}`) : tr('Vypnutá', 'Off')] as const)} value={settings.backupReminderDays} onChange={(d) => void setSetting('backupReminderDays', d)} />
      </Card>
      <Card className="space-y-2">
        <CardTitle>{tr('Ochrana pred automatickým zmazaním', 'Protection against automatic deletion')}</CardTitle>
        <Muted>{settings.persistGranted ? tr('Prehliadač dáta aplikácie chráni, pri nedostatku miesta ich sám nezmaže.', 'The browser protects the app\'s data, it will not delete it on its own when storage runs low.') : tr('Prehliadač ochranu zatiaľ nepotvrdil. Pri nedostatku miesta by mohol dáta zmazať, preto si rob zálohy.', 'The browser has not confirmed the protection yet. When storage runs low it could delete the data, so make backups.')}{est ? tr(` Využité ${fmtDec(est.used / 1048576)} MB z ${fmtDec(est.quota / 1073741824)} GB.`, ` ${fmtDec(est.used / 1048576)} MB of ${fmtDec(est.quota / 1073741824)} GB used.`) : ''}</Muted>
        {!settings.persistGranted && <Btn variant="secondary" onClick={() => void protect()}>{tr('Chrániť pred zmazaním', 'Protect against deletion')}</Btn>}
        {!settings.persistGranted && persistNote && <p role="status" className="text-sm font-medium text-warn-ink">{persistNote}</p>}
      </Card>
    </>
  )
}

function AboutSection() {
  const { rules } = useApp()
  return (
    <>
      <Card className="space-y-2 text-sm">
        <p>{tr('Workout App je osobná aplikácia pre jedného človeka. Beží offline, dáta sú len v prehliadači a nikam sa neposielajú.', 'Workout App is a personal app for one person. It runs offline, the data is only in the browser and is not sent anywhere.')}</p>
        <p className="text-muted">{tr('Verzia', 'Version')} {__APP_VERSION__} · {tr('dáta cvikov', 'exercise data')} {rules.meta?.version}</p>
        <p><b>{tr('Upozornenie:', 'Notice:')}</b> {tr('aplikácia dáva všeobecné informácie o tréningu. Nie je to lekárska ani výživová rada, nediagnostikuje a nesľubuje nápravu zápästia ani držania tela. Pri bolesti cvičenie preruš a obráť sa na fyzioterapeuta alebo lekára. Výstupy generátora sú návrh, rozhoduješ ty.', 'the app gives general information about training. It is not medical or dietary advice, it does not diagnose and does not promise to fix the wrist or posture. If you feel pain, stop exercising and see a physiotherapist or a doctor. The generator\'s outputs are a suggestion, you decide.')}</p>
      </Card>
      <Card className="space-y-2 text-sm">
        <CardTitle>{tr('Zdroje a licencie', 'Sources and licences')}</CardTitle>
        <ul className="list-disc space-y-1 pl-5">
          <li>{tr('Údaje o cvikoch: free-exercise-db (Unlicense). Pri 110 cvikoch je technika vlastný popis podľa citovaných zdrojov, pri ostatných skrátený preklad inštrukcií datasetu (pri cviku je to uvedené v zdrojoch).', 'Exercise data: free-exercise-db (Unlicense). For 110 exercises the technique is an original description based on the cited sources, for the others a shortened translation of the dataset\'s instructions (the sources of each exercise say so).')}</li>
          <li>{tr('Obrázky cvikov sa načítajú z free-exercise-db ako odkazy. Ich pôvod nie je overený.', 'Exercise images are loaded from free-exercise-db as links. Their origin is not verified.')}</li>
          <li>{tr('Pravidlá tréningu: ACSM 2026 a citované metaanalýzy, zdroje sú v dokumentácii projektu.', 'Training rules: ACSM 2026 and the cited meta-analyses, the sources are in the project documentation.')}</li>
        </ul>
        {/* a row of its own, so the link is a full-size target */}
        <a className="-mx-2 flex min-h-12 items-center rounded-xl px-2 font-medium text-ink underline decoration-edge decoration-1 underline-offset-4 active:bg-well-press" href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer">{tr('Otvoriť free-exercise-db na GitHube', 'Open free-exercise-db on GitHub')}</a>
      </Card>
    </>
  )
}
