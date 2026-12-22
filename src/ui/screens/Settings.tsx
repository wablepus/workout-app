// Settings: exercises and nutrition rows, profile, limitations, locations and equipment, appearance, training, backup and about.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { back, nav } from '../../app/router'
import { db, setSetting } from '../../db/db'
import { countsText, currentCounts, downloadFile, exportData, importBackup, markBackupDone, parseBackup, replaceQuestion, type Backup } from '../../db/backup'
import { count, fmtDate, fmtDec, uid } from '../../core/text'
import { patternLabel } from '../../core/generator'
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
const GROUPS = ['Nastavenia', 'Dáta'] as const
const SECTIONS: { id: string; label: string; group: (typeof GROUPS)[number]; icon: string }[] = [
  { id: 'strava', label: 'Strava a cieľ', group: 'Nastavenia', icon: 'M5 3v6a2 2 0 0 0 4 0V3M7 3v18M17 21V3c-2 1-3 4-3 8h3' },
  { id: 'profil', label: 'Profil', group: 'Nastavenia', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0' },
  { id: 'obmedzenia', label: 'Obmedzenia (zápästie, panva)', group: 'Nastavenia', icon: 'M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z' },
  { id: 'miesta', label: 'Miesta a vybavenie', group: 'Nastavenia', icon: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z' },
  { id: 'trening', label: 'Tréning, časovač a obrázky', group: 'Nastavenia', icon: 'M12 8v5l3 2M9 2h6M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z' },
  { id: 'vzhlad', label: 'Vzhľad', group: 'Nastavenia', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 3v18' },
  { id: 'zaloha', label: 'Záloha a úložisko', group: 'Dáta', icon: 'M12 3v12M7 10l5 5 5-5M4 21h16' },
  { id: 'o-aplikacii', label: 'O aplikácii a zdroje', group: 'Dáta', icon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7.5v.5' },
]
const THEMES = [['system', 'Podľa systému'], ['light', 'Svetlý'], ['dark', 'Tmavý']] as const
const FONT_SCALES = [[1, 'Bežná'], [1.15, 'Väčšia'], [1.3, 'Najväčšia']] as const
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
      : nutrition.gates.module === 'under18' || nutrition.gates.module === 'pregnancy' ? 'Nedostupné'
      : nutrition.visibleTarget ? GOAL_SHORT[nutrition.visibleTarget.goal]
      : nutrition.targetBlocked ? 'Vyber nový cieľ'
      : target ? 'Najprv doplň profil' : 'Nenastavené',
    profil: profile ? `${count(profile.plannedSessionsPerWeek, 'tréning', 'tréningy', 'tréningov')} týždenne` : '',
    obmedzenia: active ? count(active, 'aktívne', 'aktívne', 'aktívnych') : 'Žiadne aktívne',
    miesta: count(locations.length, 'miesto', 'miesta', 'miest'),
    trening: settings.restSound && settings.restVibrate ? 'Zvuk a vibrácia' : settings.restSound ? 'Len zvuk' : settings.restVibrate ? 'Len vibrácia' : 'Bez upozornenia',
    vzhlad: THEMES.find(([v]) => v === settings.theme)?.[1] ?? '',
    zaloha: settings.lastBackupAt ? `Naposledy ${fmtDate(settings.lastBackupAt)}` : 'Zatiaľ žiadna',
    'o-aplikacii': `Verzia ${__APP_VERSION__}`,
  }
  return (
    <Page title="Viac">
      <Section lead title="Knižnica">
        <RowList><ListRow icon={EXERCISES_ICON} label="Cviky" value={count(exercises.length, 'cvik', 'cviky', 'cvikov')} onClick={() => nav('/exercises')} /></RowList>
      </Section>
      {GROUPS.map((g) => (
        <Section key={g} title={g}>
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
  const title = SECTIONS.find((s) => s.id === section)?.label ?? 'Nastavenia'
  return (
    <Page title={title} onBack={() => back('/settings')}>
      {section === 'strava' && <Suspense fallback={<Muted>Načítava sa…</Muted>}><NutritionSection /></Suspense>}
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
    }, (e: unknown) => { setSaved(null); setError(errorText(e, 'Zmena sa neuložila. Skús to znova.')) })
  }
  const save = (next: Profile, field?: typeof saved) => { setP(next); stored(db.profile.put({ ...next, updatedAt: new Date().toISOString() }), field) }
  /** An empty field or a number out of range stores nothing, so the "Uložené" of the previous value goes away. */
  const typed = (apply: (v: number) => void) => (v: number | null) => { if (v == null) setSaved(null); else apply(v) }
  const weightHint = `${settings.hideWeight ? 'Hmotnosť je skrytá. ' : ''}${saved === 'weight' ? 'Uložené ako dnešný záznam.' : settings.hideWeight ? 'Nová hodnota sa uloží ako dnešný záznam.' : 'Uloží sa ako dnešný záznam.'}`
  return (
    <Card className="space-y-3">
      <ChoiceChips label="Pohlavie" options={[['male', 'Muž'], ['female', 'Žena']] as const} value={p.sex} onChange={(v) => save({ ...p, sex: v })} />
      <div className="grid grid-cols-3 gap-2">
        <Field label="Vek" hint={saved === 'age' ? 'Uložené' : undefined}><NumInput className="w-full" min={10} max={100} unit="rokov" ariaLabel="Vek" value={p.ageYears} onChange={typed((v) => save({ ...p, ageYears: v }, 'age'))} /></Field>
        <Field label="Výška (cm)" hint={saved === 'height' ? 'Uložené' : undefined}><NumInput className="w-full" min={100} max={250} unit="cm" ariaLabel="Výška v cm" value={p.heightCm} onChange={typed((v) => save({ ...p, heightCm: v }, 'height'))} /></Field>
        <Field label="Hmotnosť (kg)" hint={weightHint}><NumInput className="w-full" step={0.1} min={WEIGHT_INPUT_KG.min} max={WEIGHT_INPUT_KG.max} unit="kg" ariaLabel="Hmotnosť v kg" value={settings.hideWeight ? null : weight ?? null} onChange={typed((v) => stored(saveWeight(v), 'weight'))} /></Field>
      </div>
      {/* the same confirmation for a screen reader, which does not see the line under the field change */}
      <p role="status" className="sr-only">{saved ? 'Uložené' : ''}</p>
      {error && <div role="alert"><Notice tone="danger">{error}</Notice></div>}
      <ChoiceChips label="Koľkokrát týždenne chceš trénovať" options={[[2, '2'], [3, '3'], [4, '4']] as const} value={p.plannedSessionsPerWeek} onChange={(n) => save({ ...p, plannedSessionsPerWeek: n })} hint="Podľa toho Dnes ukazuje, koľko tréningov máš tento týždeň za sebou." />
      <ActivityPicker value={p.activityLevel} onChange={(v) => save({ ...p, activityLevel: v })} />
    </Card>
  )
}

const BAN_REASON: Record<BanReason, string> = { wrist_pain: 'Bolelo pri ňom zápästie', swap: 'Skrytý pri výmene cviku' }

/** Exercises that are not offered (hidden in a workout or banned in the exercise list), each with "Zrušiť". */
function HiddenExercises() {
  const { prefs, byId } = useApp()
  const list = Object.values(prefs).filter((p) => p.banned).sort((a, b) => (b.bannedAt ?? b.updatedAt).localeCompare(a.bannedAt ?? a.updatedAt))
  return (
    <Card className="space-y-2">
      <CardTitle>Neponúkané cviky</CardTitle>
      <Muted>Nedostanú sa do tréningu ani medzi náhrady, kým to nezrušíš.</Muted>
      {list.length === 0 && <Muted>Zatiaľ žiadne. Cvik skryješ počas tréningu v ďalších možnostiach cviku (Bolí zápästie alebo Vymeniť cvik) alebo v zozname cvikov.</Muted>}
      <ul className="divide-y divide-line">
        {list.map((p) => (
          <li key={p.exerciseId} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">{byId.get(p.exerciseId)?.nameSk ?? p.exerciseId}</span>
              <span className="block text-sm text-muted">{p.bannedReason ? BAN_REASON[p.bannedReason] : 'Zakázaný v zozname cvikov'}{p.bannedAt ? ` · od ${fmtDate(p.bannedAt)}` : ''}</span>
            </span>
            <Btn size="sm" variant="secondary" onClick={() => void unhideExercise(p.exerciseId)}>Zrušiť</Btn>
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
      <Notice>Sú to tvoje údaje, nie lekárske diagnózy. Aplikácia nediagnostikuje a nesľubuje nápravu. Pri bolesti sa obráť na fyzioterapeuta alebo lekára.</Notice>
      {limitations.map((l) => (
        <Card key={l.id} className="space-y-2">
          <Toggle label={l.bodyPart.charAt(0).toLocaleUpperCase('sk') + l.bodyPart.slice(1)} hint={l.status === 'active' ? 'Zapnuté: aplikácia ho zohľadňuje' : 'Vypnuté: aplikácia ho nezohľadňuje'} checked={l.status === 'active'} onChange={(v) => void upd(l, { status: v ? 'active' : 'resolved' })} />
          <div className="break-words text-sm"><b>Nejde:</b> {l.cannot}</div>
          <div className="break-words text-sm"><b>Ide:</b> {l.can}</div>
          {l.code === 'pelvic_tilt' && (
            <ChoiceChips label="Typ náklonu panvy" options={[['unknown', 'Neviem'], ['anterior', 'Predný'], ['posterior', 'Zadný']] as const} value={l.pelvicTiltType} onChange={(v) => void upd(l, { pelvicTiltType: v })} />
          )}
          {l.code === 'wrist_extension_load' && (
            <>
              <Muted>Pri aktívnom obmedzení sa nikdy neponúkne cvik s oporou o dlane na rovnej podlahe. Kľuky idú len na podperách, plank na predlaktiach.</Muted>
              <Toggle label="Kľak na štyroch na predlaktiach alebo päsťach zvládam bez bolesti" hint="Až potom sa ponúknu bird dog a mačka-krava. Klinický zdroj pre tieto varianty sa nenašiel, rozhoduješ ty." checked={!!l.quadrupedOk} onChange={(v) => void upd(l, { quadrupedOk: v })} />
            </>
          )}
          {/* deleted at once, with "Vrátiť" in the snackbar */}
          {l.code === 'custom' && <Btn variant="danger-ghost" size="sm" className="-ml-3" aria-label={`Zmazať obmedzenie: ${l.bodyPart}`} onClick={() => void remove(l)}>Zmazať</Btn>}
        </Card>
      ))}
      <HiddenExercises />
      <Card className="space-y-2">
        <CardTitle>Pridať vlastné obmedzenie</CardTitle>
        <Field label="Časť tela"><input className="w-full" value={form.bodyPart} onChange={(e) => setForm({ ...form, bodyPart: e.target.value })} /></Field>
        <Field label="Čo nejde"><input className="w-full" value={form.cannot} onChange={(e) => setForm({ ...form, cannot: e.target.value })} /></Field>
        <Field label="Čo ide"><input className="w-full" value={form.can} onChange={(e) => setForm({ ...form, can: e.target.value })} /></Field>
        <Muted>Vlastné obmedzenie je len poznámka. Cviky, ktoré ti nevyhovujú, skry počas tréningu alebo zakáž v zozname cvikov.</Muted>
        <Btn disabled={!form.bodyPart.trim()} onClick={async () => { const t = new Date().toISOString(); await db.limitations.put({ id: uid(), code: 'custom', ...form, pelvicTiltType: null, status: 'active', createdAt: t, updatedAt: t }); setForm({ bodyPart: '', cannot: '', can: '' }) }}>Pridať</Btn>
        {!form.bodyPart.trim() && <Muted>Najprv vyplň časť tela.</Muted>}
      </Card>
      {undo && <Snackbar text={`Obmedzenie ${undo.bodyPart} je zmazané.`} action="Vrátiť" onAction={() => { void db.limitations.put(undo).catch((e: unknown) => setMessage(errorText(e))); setUndo(null) }} onDone={() => setUndo(null)} />}
      {/* an error is not a snackbar: it stays until it is closed */}
      {message && <Notice tone="danger"><span className="flex items-start gap-2"><span className="min-w-0 flex-1" role="alert">{message}</span><Btn variant="ghost" size="sm" className="-my-2 shrink-0" onClick={() => setMessage('')}>Zavrieť</Btn></span></Notice>}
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
  const save = async () => { if (!editing) return; await db.locations.put({ ...editing, updatedAt: new Date().toISOString() }); setSaved(`Uložené: ${editing.name}`); close() }
  const leave = () => { if (dirty) setConfirm(true); else close() }
  // the editor has its own history entry: Back from the header (history.back) and the Android back gesture both come here first,
  // and unsaved changes are never dropped without asking
  useBackClose(editing != null && !confirm, leave)

  if (editing) {
    return (
      <>
        <LocationEditor value={editing} onChange={setEditing} />
        <Notice>Zmena vybavenia platí od najbližšieho generovania. História ostáva.</Notice>
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 flex gap-2 border-t border-line bg-ground px-4 py-2">
          <Btn variant="secondary" size="lg" onClick={leave}>Zrušiť</Btn>
          <Btn size="lg" className="flex-1" onClick={() => void save()}>Uložiť</Btn>
        </div>
        {editing.kind === 'other' && (
          <DangerAction label="Archivovať miesto" question={`Archivovať miesto ${editing.name}? Z ponuky miest zmizne, jeho tréningy v histórii ostanú.`} confirm="Archivovať"
            onConfirm={async () => { await db.locations.put({ ...editing, archived: true, updatedAt: new Date().toISOString() }); close() }} />
        )}
        <Sheet open={confirm} onClose={() => setConfirm(false)} title="Zahodiť zmeny?">
          <Muted className="mb-3">Zmeny miesta {editing.name} ešte nie sú uložené.</Muted>
          <div className="space-y-2">
            <Btn size="lg" className="w-full" onClick={() => void save()}>Uložiť</Btn>
            <Btn size="lg" variant="danger-ghost" className="w-full" onClick={close}>Zahodiť</Btn>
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
            <div className="min-w-0"><b className="break-words">{l.name}</b><Muted>{count(l.equipment.length, 'položka vybavenia', 'položky vybavenia', 'položiek vybavenia')}</Muted></div>
            {/* the name tells the two buttons apart for a screen reader */}
            <Btn variant="secondary" className="shrink-0" aria-label={`Upraviť: ${l.name}`} onClick={() => open(l)}>Upraviť</Btn>
          </div>
        </Card>
      ))}
      {saved && <Snackbar text={saved} ms={3000} onDone={() => setSaved('')} />}
      <Btn size="lg" variant="secondary" className="w-full" onClick={() => open({ id: uid(), name: 'Nové miesto', kind: 'other', equipment: [{ token: 'mat' }], archived: false, updatedAt: new Date().toISOString() })}><Icon name="plus" className="mr-1.5 h-5 w-5 align-[-0.2em]" />Pridať miesto</Btn>
    </>
  )
}

function TrainingSection() {
  const { settings } = useApp()
  const [undo, setUndo] = useState<string[] | null>(null) // the carried-over movements cleared a moment ago
  return (
    <Card>
      <Toggle label="Displej nezhasína počas tréningu" hint="Počas tréningu ostane displej zapnutý. Šetrič batérie tomu môže zabrániť." checked={settings.keepScreenOn} onChange={(v) => void setSetting('keepScreenOn', v)} />
      <Toggle label="Zvuk na konci prestávky" checked={settings.restSound} onChange={(v) => void setSetting('restSound', v)} />
      <Toggle label="Vibrácia na konci prestávky" checked={settings.restVibrate} onChange={(v) => void setSetting('restVibrate', v)} />
      <Toggle label="Zobrazovať obrázky cvikov" hint="Obrázky sa sťahujú z internetu a po prvom zobrazení ostanú uložené v telefóne." checked={settings.showImages} onChange={(v) => void setSetting('showImages', v)} />
      <Notice tone="warn">Koniec prestávky ohlási aplikácia spoľahlivo len vtedy, keď je otvorená a displej je zapnutý. Keď telefón zamkneš alebo prepneš do inej aplikácie, upozornenie môže meškať alebo neprísť. Zvyšný čas sa po návrate vždy prepočíta správne.</Notice>
      {settings.carryOver.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="break-words text-sm"><b>Doplní sa pri tréningu v posilňovni:</b> {settings.carryOver.map(patternLabel).join(', ')}</p>
          <Muted className="mt-1">Pre tieto pohyby sa pri tréningu mimo posilňovne nenašiel vhodný cvik, preto ich aplikácia pridá do tréningu v posilňovni (partia Celé telo, Horná časť alebo Ťah).</Muted>
          {/* cleared at once, with "Vrátiť" in the snackbar */}
          <Btn size="sm" variant="danger-ghost" className="-ml-3" onClick={() => { const old = settings.carryOver; void setSetting('carryOver', []).then(() => setUndo(old)) }}>Vymazať zoznam</Btn>
        </div>
      )}
      {undo && <Snackbar text="Zoznam na doplnenie je vymazaný." action="Vrátiť" onAction={() => { void setSetting('carryOver', undo); setUndo(null) }} onDone={() => setUndo(null)} />}
    </Card>
  )
}

function LookSection() {
  const { settings } = useApp()
  return (
    <Card className="space-y-4">
      <ChoiceChips label="Režim" options={THEMES} value={settings.theme} onChange={(v) => void setSetting('theme', v)} />
      <ChoiceChips label="Veľkosť textu" options={FONT_SCALES} value={settings.fontScale as (typeof FONT_SCALES)[number][0]} onChange={(v) => void setSetting('fontScale', v)} />
    </Card>
  )
}

/** The result of a backup action, shown next to the button that started it. `detail`: the technical reason, under the plain sentence. */
interface BackupMsg { at: 'export' | 'import'; tone: 'info' | 'warn' | 'danger'; text: string; detail?: string }

const BackupNotice = ({ msg }: { msg: BackupMsg }) => (
  <div role={msg.tone === 'info' ? 'status' : 'alert'}>
    <Notice tone={msg.tone}>{msg.text}{msg.detail && <span className="mt-1 block break-words">Podrobnosť: {msg.detail}</span>}</Notice>
  </div>
)

function BackupSection() {
  const { settings, byId, rules, locations } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ backup: Backup; counts: Record<string, number> } | null>(null)
  const [armed, setArmed] = useState(false) // the question before "Nahradiť všetko" is shown
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<BackupMsg | null>(null)
  const [persistNote, setPersistNote] = useState('')
  const est = useLiveQuery(async () => { try { const e = await navigator.storage?.estimate?.(); return e ? { used: e.usage ?? 0, quota: e.quota ?? 0 } : null } catch { return null } }, [], null)
  // what the app holds now in the tables of the chosen file: the question before a replace names it
  const current = useLiveQuery(() => (pending ? currentCounts(pending.backup) : undefined), [pending])

  /** `at`: where the result is shown (the backup card, or the restore card for "Najprv zálohovať súčasné dáta"). */
  async function doExport(at: BackupMsg['at']) {
    if (busy) return
    setBusy(true); setMsg(null)
    try {
      const { json, filename, counts } = await exportData(rules.meta?.version)
      const file = new File([json], filename, { type: 'application/json' })
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: filename }); await markBackupDone(); setMsg({ at, tone: 'info', text: 'Záloha odoslaná cez zdieľanie.' }); return } catch { /* cancelled, save the file instead */ }
      }
      downloadFile(filename, json)
      await markBackupDone()
      const what = countsText(counts)
      setMsg({ at, tone: 'info', text: `Záloha je uložená${what ? ` (${what})` : ''}. Súbor nájdeš v priečinku Stiahnuté. Ulož ho aj mimo telefónu.` })
    } catch (e) {
      setMsg({ at, tone: 'danger', text: errorText(e, 'Zálohu sa nepodarilo vytvoriť. Dáta v aplikácii ostali bez zmeny. Skús to znova.') })
    } finally { setBusy(false) }
  }
  async function onFile(f: File | undefined) {
    if (!f) return
    setPending(null); setArmed(false)
    let text: string
    try { text = await f.text() } catch (e) { setMsg({ at: 'import', tone: 'danger', text: errorText(e, 'Súbor sa nepodarilo otvoriť. Vyber ho znova.') }); return }
    const r = parseBackup(text)
    if (!r.ok) { setMsg({ at: 'import', tone: 'danger', text: r.error, detail: r.detail }); return }
    setPending({ backup: r.backup, counts: r.counts }); setMsg(null)
  }
  async function doImport(mode: 'replace' | 'merge') {
    if (!pending || busy) return
    setBusy(true); setMsg(null)
    try {
      // the import is one transaction, so a failure leaves the data as they were
      try { await importBackup(pending.backup, mode) } catch (e) {
        setMsg({ at: 'import', tone: 'danger', text: errorText(e, 'Obnova sa nepodarila. Dáta v aplikácii ostali bez zmeny. Skús to znova alebo vyber inú zálohu.') })
        return
      }
      setPending(null); setArmed(false)
      const done = mode === 'replace' ? 'Záloha je obnovená.' : 'Záloha je zlúčená s dátami v aplikácii.'
      try { await rebuildDerived({ byId, rules, locations }) } catch (e) { // suggestions and records from the imported history
        console.error(e)
        setMsg({ at: 'import', tone: 'warn', text: `${done} Návrhy ďalších váh a rekordy sa z nej nepodarilo prepočítať. Vyber súbor znova a obnovu zopakuj.` })
        return
      }
      setMsg({ at: 'import', tone: 'info', text: done })
    } finally { setBusy(false) }
  }
  async function protect() {
    const granted = (await navigator.storage?.persist?.().catch(() => false)) ?? false
    await setSetting('persistGranted', granted)
    setPersistNote(granted ? '' : 'Prehliadač to zatiaľ nepovolil. Skús to znova po nainštalovaní aplikácie.')
  }

  const exportedAt = pending ? new Date(pending.backup.exportedAt) : null
  const fileWhen = exportedAt && !Number.isNaN(exportedAt.getTime()) ? ` (${exportedAt.toLocaleString('sk-SK')})` : ''
  const fileWhat = pending ? countsText(pending.counts) : ''
  const importMsg = msg?.at === 'import' && <BackupNotice msg={msg} />
  return (
    <>
      <Notice tone="warn">Všetky dáta sú len v tomto telefóne. Vymazanie dát stránky v Chrome ich zmaže aj v nainštalovanej aplikácii. Záloha je jediná poistka, rob ju pravidelne a ulož aj mimo telefónu.</Notice>
      <Card className="space-y-2">
        <CardTitle>Záloha do súboru</CardTitle>
        <Muted>{settings.lastBackupAt ? `Posledná záloha: ${fmtDate(settings.lastBackupAt)}` : 'Zálohu zatiaľ nemáš.'}</Muted>
        {/* while a file waits for a decision, "Zlúčiť" is the one filled action of the screen */}
        <Btn size="lg" variant={pending ? 'secondary' : 'primary'} className="w-full" disabled={busy} onClick={() => void doExport('export')}>Zálohovať dáta</Btn>
        {msg?.at === 'export' && <BackupNotice msg={msg} />}
      </Card>
      <Card className="space-y-2">
        <CardTitle>Obnova zo zálohy</CardTitle>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void onFile(f) }} />
        <Btn variant="secondary" size="lg" className="w-full" disabled={busy} onClick={() => fileRef.current?.click()}>Vybrať súbor zálohy</Btn>
        {pending ? (
          <div className="space-y-3 border-t border-line pt-3">
            <p className="text-sm font-medium">{fileWhat ? `V zálohe${fileWhen}: ${fileWhat}.` : `V zálohe${fileWhen} nie sú tréningy, váženia ani jedlá.`}</p>
            <Notice tone="warn">Obnova mení dáta v tomto telefóne. Najprv si zálohuj, čo v ňom je teraz, aby sa k tomu dalo vrátiť.</Notice>
            <Btn variant="secondary" className="w-full" disabled={busy} onClick={() => void doExport('import')}>Najprv zálohovať súčasné dáta</Btn>
            {importMsg}
            {!armed && (
              <>
                <Muted>Zlúčiť pridá záznamy, ktoré v aplikácii chýbajú. Pri rovnakom zázname ostane novší a nastavenia sa nemenia. Nahradiť všetko zmaže, čo je teraz v aplikácii, a nechá len obsah zálohy.</Muted>
                <Btn size="lg" className="w-full" disabled={busy} onClick={() => void doImport('merge')}>Zlúčiť</Btn>
                <Btn variant="ghost" className="w-full" disabled={busy} onClick={() => { setPending(null); setMsg(null) }}>Zrušiť</Btn>
              </>
            )}
            <DangerAction label="Nahradiť všetko" question={replaceQuestion(current ?? {})} confirm="Nahradiť všetko" disabled={busy || !current}
              direct={!!current && !countsText(current)} /* a fresh install has no records to lose: no question */ armed={armed} onArmedChange={setArmed} onConfirm={() => void doImport('replace')} />
          </div>
        ) : importMsg}
      </Card>
      <Card className="space-y-2">
        <ChoiceChips label="Pripomienka zálohy" options={[7, 14, 30, 0].map((d) => [d, d ? `po ${d} dňoch` : 'Vypnutá'] as const)} value={settings.backupReminderDays} onChange={(d) => void setSetting('backupReminderDays', d)} />
      </Card>
      <Card className="space-y-2">
        <CardTitle>Ochrana pred automatickým zmazaním</CardTitle>
        <Muted>{settings.persistGranted ? 'Prehliadač dáta aplikácie chráni, pri nedostatku miesta ich sám nezmaže.' : 'Prehliadač ochranu zatiaľ nepotvrdil. Pri nedostatku miesta by mohol dáta zmazať, preto si rob zálohy.'}{est ? ` Využité ${fmtDec(est.used / 1048576)} MB z ${fmtDec(est.quota / 1073741824)} GB.` : ''}</Muted>
        {!settings.persistGranted && <Btn variant="secondary" onClick={() => void protect()}>Chrániť pred zmazaním</Btn>}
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
        <p>Workout App je osobná aplikácia pre jedného človeka. Beží offline, dáta sú len v prehliadači a nikam sa neposielajú.</p>
        <p className="text-muted">Verzia {__APP_VERSION__} · dáta cvikov {rules.meta?.version}</p>
        <p><b>Upozornenie:</b> aplikácia dáva všeobecné informácie o tréningu. Nie je to lekárska ani výživová rada, nediagnostikuje a nesľubuje nápravu zápästia ani držania tela. Pri bolesti cvičenie preruš a obráť sa na fyzioterapeuta alebo lekára. Výstupy generátora sú návrh, rozhoduješ ty.</p>
      </Card>
      <Card className="space-y-2 text-sm">
        <CardTitle>Zdroje a licencie</CardTitle>
        <ul className="list-disc space-y-1 pl-5">
          <li>Údaje o cvikoch: free-exercise-db (Unlicense). Pri 110 cvikoch je technika vlastný popis podľa citovaných zdrojov, pri ostatných skrátený preklad inštrukcií datasetu (pri cviku je to uvedené v zdrojoch).</li>
          <li>Obrázky cvikov sa načítajú z free-exercise-db ako odkazy. Ich pôvod nie je overený.</li>
          <li>Pravidlá tréningu: ACSM 2026 a citované metaanalýzy, zdroje sú v dokumentácii projektu.</li>
        </ul>
        {/* a row of its own, so the link is a full-size target */}
        <a className="-mx-2 flex min-h-12 items-center rounded-xl px-2 font-medium text-ink underline decoration-edge decoration-1 underline-offset-4 active:bg-well-press" href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer">Otvoriť free-exercise-db na GitHube</a>
      </Card>
    </>
  )
}
