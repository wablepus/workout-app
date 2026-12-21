// Settings: exercises and nutrition rows, profile, limitations, locations and equipment, appearance, training, backup and about.
import { lazy, Suspense, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { back, nav } from '../../app/router'
import { db, setSetting } from '../../db/db'
import { downloadFile, exportData, importBackup, markBackupDone, parseBackup, type Backup } from '../../db/backup'
import { count, fmtDate, fmtDec, uid } from '../../core/text'
import { patternLabel } from '../../core/generator'
import { rebuildDerived, unhideExercise } from '../../db/repo'
import { saveWeight } from '../../db/weightRepo'
import type { BanReason, Limitation, Location, Profile } from '../../core/types'
import { ActivityPicker } from '../ActivityPicker'
import { Btn, Card, CardTitle, ChoiceChips, DangerAction, Field, ListRow, Muted, Notice, NumInput, Page, Sheet, Snackbar, Toggle, useBackClose } from '../kit'
import { LocationEditor } from '../LocationEditor'
import { goalSummary } from '../nutrition/texts'
import { WEIGHT_INPUT_KG } from '../../core/nutrition/types'
import { useNutrition } from '../nutrition/useNutrition'

// the nutrition settings and their lists are loaded on their first opening
const NutritionSection = lazy(() => import('./NutritionSettings').then((m) => ({ default: m.NutritionSection })))
const NutritionListPage = lazy(() => import('./NutritionLists').then((m) => ({ default: m.NutritionListPage })))

const EXERCISES_ICON = 'M3 9v6M6 7v10M6 12h12M18 7v10M21 9v6'
const SECTIONS = [
  { id: 'strava', label: 'Strava a cieľ', icon: 'M5 3v6a2 2 0 0 0 4 0V3M7 3v18M17 21V3c-2 1-3 4-3 8h3' },
  { id: 'profil', label: 'Profil a ciele', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0' },
  { id: 'obmedzenia', label: 'Obmedzenia (zápästie, panva)', icon: 'M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z' },
  { id: 'miesta', label: 'Miesta a vybavenie', icon: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z' },
  { id: 'trening', label: 'Tréning, časovač a obrázky', icon: 'M12 8v5l3 2M9 2h6M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z' },
  { id: 'vzhlad', label: 'Vzhľad', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 3v18' },
  { id: 'zaloha', label: 'Záloha a úložisko', icon: 'M12 3v12M7 10l5 5 5-5M4 21h16' },
  { id: 'o-aplikacii', label: 'O aplikácii a zdroje', icon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7.5v.5' },
]
const THEMES = [['system', 'Podľa systému'], ['light', 'Svetlý'], ['dark', 'Tmavý']] as const
const FONT_SCALES = [[1, 'Bežná'], [1.15, 'Väčšia'], [1.3, 'Najväčšia']] as const

/** Settings hub: one row per section with its current state. */
function Hub() {
  const { settings, locations, limitations, profile, prefs } = useApp()
  const nutrition = useNutrition()
  const target = nutrition.target
  const active = limitations.filter((l) => l.status === 'active').map((l) => l.bodyPart)
  const hidden = Object.values(prefs).filter((p) => p.banned).length
  const value: Record<string, string> = {
    // numbers only through visibleTarget (never under 18, in pregnancy or for a blocked lose goal)
    strava: nutrition.loading ? ''
      : nutrition.gates.module === 'under18' || nutrition.gates.module === 'pregnancy' ? 'Nedostupné'
      : nutrition.visibleTarget ? goalSummary(nutrition.visibleTarget, settings.hideCalories)
      : nutrition.targetBlocked ? 'Vyber nový cieľ'
      : target ? 'Najprv doplň profil' : 'Nenastavené',
    profil: profile ? `${count(profile.plannedSessionsPerWeek, 'tréning', 'tréningy', 'tréningov')} týždenne` : '',
    obmedzenia: `${active.length ? `Aktívne: ${active.join(', ')}` : 'Žiadne aktívne'}${hidden ? ` · ${count(hidden, 'neponúkaný cvik', 'neponúkané cviky', 'neponúkaných cvikov')}` : ''}`,
    miesta: locations.map((l) => l.name).join(', '),
    trening: [settings.restSound && 'zvuk', settings.restVibrate && 'vibrácia', settings.showImages && 'obrázky'].filter(Boolean).join(', ') || 'bez zvuku, vibrácie a obrázkov',
    vzhlad: `${THEMES.find(([v]) => v === settings.theme)?.[1] ?? ''} · ${FONT_SCALES.find(([v]) => v === settings.fontScale)?.[1] ?? 'vlastná'} veľkosť`,
    zaloha: settings.lastBackupAt ? `Posledná záloha: ${fmtDate(settings.lastBackupAt)}` : 'Posledná záloha: zatiaľ žiadna',
    'o-aplikacii': `Verzia ${__APP_VERSION__}`,
  }
  return (
    <Page title="Viac">
      <Card className="divide-y divide-slate-200 overflow-hidden p-0 dark:divide-slate-800">
        <ListRow icon={EXERCISES_ICON} label="Cviky" value="Knižnica cvikov, obľúbené a zakázané" onClick={() => nav('/exercises')} />
        {SECTIONS.map((s) => <ListRow key={s.id} icon={s.icon} label={s.label} value={value[s.id]} onClick={() => nav(`/settings/${s.id}`)} />)}
      </Card>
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
      {section === 'strava' && <Suspense fallback={<Muted>Načítavam…</Muted>}><NutritionSection /></Suspense>}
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

function ProfileSection() {
  const { profile, settings } = useApp()
  const [p, setP] = useState<Profile | null>(profile)
  const weight = useLiveQuery(async () => (await db.weightEntries.orderBy('date').last())?.kg, [], undefined)
  if (!p) return null
  const save = (next: Profile) => { setP(next); void db.profile.put({ ...next, updatedAt: new Date().toISOString() }) }
  return (
    <Card className="space-y-3">
      <ChoiceChips label="Pohlavie" options={[['male', 'Muž'], ['female', 'Žena']] as const} value={p.sex} onChange={(v) => save({ ...p, sex: v })} />
      <div className="grid grid-cols-3 gap-2">
        <Field label="Vek"><NumInput className="w-full" min={10} max={100} value={p.ageYears} onChange={(v) => v != null && save({ ...p, ageYears: v })} /></Field>
        <Field label="Výška (cm)"><NumInput className="w-full" min={100} max={250} value={p.heightCm} onChange={(v) => v != null && save({ ...p, heightCm: v })} /></Field>
        <Field label="Hmotnosť (kg)" hint={settings.hideWeight ? "Hmotnosť je skrytá. Nová hodnota sa uloží ako dnešný záznam." : "Uloží sa ako dnešný záznam."}><NumInput className="w-full" step={0.1} min={WEIGHT_INPUT_KG.min} max={WEIGHT_INPUT_KG.max} value={settings.hideWeight ? null : weight ?? null} onChange={(v) => { if (v != null) void saveWeight(v) }} /></Field>
      </div>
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
      {list.length === 0 && <Muted>Zatiaľ žiadne. Cvik skryješ počas tréningu v ponuke ⋯ (Bolí zápästie alebo Vymeniť cvik) alebo v zozname cvikov.</Muted>}
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {list.map((p) => (
          <li key={p.exerciseId} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{byId.get(p.exerciseId)?.nameSk ?? p.exerciseId}</span>
              <span className="block text-sm text-slate-500 dark:text-slate-400">{p.bannedReason ? BAN_REASON[p.bannedReason] : 'Zakázaný v zozname cvikov'}{p.bannedAt ? ` · od ${fmtDate(p.bannedAt)}` : ''}</span>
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
  const upd = (l: Limitation, patch: Partial<Limitation>) => db.limitations.put({ ...l, ...patch, updatedAt: new Date().toISOString(), resolvedAt: patch.status === 'resolved' ? new Date().toISOString() : undefined })
  return (
    <>
      <Notice>Sú to tvoje údaje, nie lekárske diagnózy. Aplikácia nediagnostikuje a nesľubuje nápravu. Pri bolesti sa obráť na fyzioterapeuta alebo lekára.</Notice>
      {limitations.map((l) => (
        <Card key={l.id} className="space-y-2">
          <Toggle label={l.bodyPart.charAt(0).toLocaleUpperCase('sk') + l.bodyPart.slice(1)} hint={l.status === 'active' ? 'Zapnuté: aplikácia ho zohľadňuje' : 'Vypnuté: aplikácia ho nezohľadňuje'} checked={l.status === 'active'} onChange={(v) => void upd(l, { status: v ? 'active' : 'resolved' })} />
          <div className="text-sm"><b>Nejde:</b> {l.cannot}</div>
          <div className="text-sm"><b>Ide:</b> {l.can}</div>
          {l.code === 'pelvic_tilt' && (
            <ChoiceChips label="Typ náklonu panvy" options={[['unknown', 'Neviem'], ['anterior', 'Predný'], ['posterior', 'Zadný']] as const} value={l.pelvicTiltType} onChange={(v) => void upd(l, { pelvicTiltType: v })} />
          )}
          {l.code === 'wrist_extension_load' && (
            <>
              <Muted>Pri aktívnom obmedzení sa nikdy neponúkne cvik s oporou o dlane na rovnej podlahe. Kľuky idú len na podperách, plank na predlaktiach.</Muted>
              <Toggle label="Kľak na štyroch na predlaktiach alebo päsťach zvládam bez bolesti" hint="Až potom sa ponúknu bird dog a mačka-krava. Klinický zdroj pre tieto varianty sa nenašiel, rozhoduješ ty." checked={!!l.quadrupedOk} onChange={(v) => void upd(l, { quadrupedOk: v })} />
            </>
          )}
          {l.code === 'custom' && <Btn variant="ghost" size="sm" onClick={() => void db.limitations.delete(l.id)}>Zmazať</Btn>}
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
      </Card>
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
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 flex gap-2 border-t border-slate-200 bg-slate-50/95 px-4 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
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
      {locations.map((l) => <Card key={l.id}><div className="flex items-center justify-between"><div><b>{l.name}</b><Muted>{count(l.equipment.length, 'položka vybavenia', 'položky vybavenia', 'položiek vybavenia')}</Muted></div><Btn variant="secondary" onClick={() => open(l)}>Upraviť</Btn></div></Card>)}
      {saved && <Snackbar text={saved} ms={3000} onDone={() => setSaved('')} />}
      <Btn size="lg" variant="secondary" className="w-full" onClick={() => open({ id: uid(), name: 'Nové miesto', kind: 'other', equipment: [{ token: 'mat' }], archived: false, updatedAt: new Date().toISOString() })}>+ Pridať miesto</Btn>
    </>
  )
}

function TrainingSection() {
  const { settings } = useApp()
  return (
    <Card>
      <Toggle label="Displej nezhasína počas tréningu" hint="Používa Screen Wake Lock. Pri šetriči batérie nemusí fungovať." checked={settings.keepScreenOn} onChange={(v) => void setSetting('keepScreenOn', v)} />
      <Toggle label="Zvuk na konci prestávky" checked={settings.restSound} onChange={(v) => void setSetting('restSound', v)} />
      <Toggle label="Vibrácia na konci prestávky" checked={settings.restVibrate} onChange={(v) => void setSetting('restVibrate', v)} />
      <Toggle label="Zobrazovať obrázky cvikov" hint="Obrázky sa načítajú z free-exercise-db a uložia do cache prehliadača." checked={settings.showImages} onChange={(v) => void setSetting('showImages', v)} />
      <Notice tone="warn">Časovač upozorní spoľahlivo len pri otvorenej aplikácii a zapnutom displeji. Na pozadí ho Chrome spomaľuje a bez servera sa upozornenie naplánovať nedá. Zvyšný čas sa po návrate vždy prepočíta správne.</Notice>
      {settings.carryOver.length > 0 && (
        <div className="mt-3 text-sm"><b>Doplní sa pri tréningu v posilňovni:</b> {settings.carryOver.map(patternLabel).join(', ')} <Btn size="sm" variant="ghost" onClick={() => void setSetting('carryOver', [])}>Vymazať</Btn></div>
      )}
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

function BackupSection() {
  const { settings, byId, rules, locations } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ backup: Backup; counts: Record<string, number> } | null>(null)
  const [msg, setMsg] = useState<{ tone: 'info' | 'warn' | 'danger'; text: string } | null>(null)
  const est = useLiveQuery(async () => { try { const e = await navigator.storage?.estimate?.(); return e ? { used: e.usage ?? 0, quota: e.quota ?? 0 } : null } catch { return null } }, [], null)

  async function doExport() {
    const { json, filename, counts } = await exportData(rules.meta?.version)
    const file = new File([json], filename, { type: 'application/json' })
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: filename }); await markBackupDone(); setMsg({ tone: 'info', text: 'Záloha odoslaná cez zdieľanie.' }); return } catch { /* cancelled, save the file instead */ }
    }
    downloadFile(filename, json)
    await markBackupDone()
    setMsg({ tone: 'info', text: `Záloha uložená (${count(counts.workoutSessions, 'tréning', 'tréningy', 'tréningov')}, ${count(counts.setLogs, 'séria', 'série', 'sérií')}). Súbor nájdeš v priečinku Stiahnuté. Ulož ho aj mimo telefónu.` })
  }
  async function onFile(f: File | undefined) {
    if (!f) return
    const r = parseBackup(await f.text())
    if (!r.ok) { setMsg({ tone: 'danger', text: r.error }); return }
    setPending({ backup: r.backup, counts: r.counts }); setMsg(null)
  }
  async function doImport(mode: 'replace' | 'merge') {
    if (!pending) return
    await importBackup(pending.backup, mode)
    await rebuildDerived({ byId, rules, locations }) // suggestions and records from the imported history
    setPending(null)
    setMsg({ tone: 'info', text: mode === 'replace' ? 'Záloha je obnovená.' : 'Záloha je zlúčená s existujúcimi dátami.' })
  }

  return (
    <>
      <Notice tone="warn">Všetky dáta sú len v tomto telefóne. Vymazanie dát stránky v Chrome ich zmaže aj v nainštalovanej aplikácii. Záloha je jediná poistka, rob ju pravidelne a ulož aj mimo telefónu.</Notice>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <Card className="space-y-2">
        <CardTitle>Export</CardTitle>
        <Muted>{settings.lastBackupAt ? `Posledná záloha: ${fmtDate(settings.lastBackupAt)}` : 'Zatiaľ bez zálohy.'}</Muted>
        <Btn size="lg" className="w-full" onClick={() => void doExport()}>Exportovať všetky dáta</Btn>
      </Card>
      <Card className="space-y-2">
        <CardTitle>Import</CardTitle>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        <Btn variant="secondary" size="lg" className="w-full" onClick={() => fileRef.current?.click()}>Vybrať súbor zálohy</Btn>
        {pending && (
          <div className="space-y-2 rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800">
            <div>V zálohe ({new Date(pending.backup.exportedAt).toLocaleString('sk-SK')}): {count(pending.counts.workoutSessions, 'tréning', 'tréningy', 'tréningov')}, {count(pending.counts.setLogs, 'séria', 'série', 'sérií')}, {count(pending.counts.locations, 'miesto', 'miesta', 'miest')}.</div>
            <div className="flex gap-2"><Btn variant="danger" className="flex-1" onClick={() => void doImport('replace')}>Nahradiť všetko</Btn><Btn className="flex-1" onClick={() => void doImport('merge')}>Zlúčiť</Btn></div>
            <Muted>Nahradiť zmaže súčasné dáta v tabuľkách, ktoré sú v zálohe. Zlúčiť pridá chýbajúce a pri rovnakom zázname nechá novší.</Muted>
            <Notice tone="warn">Pred nahradením si najprv exportuj súčasné dáta (tlačidlo vyššie), aby sa dalo vrátiť späť.</Notice>
            <Btn variant="ghost" size="sm" onClick={() => setPending(null)}>Zrušiť</Btn>
          </div>
        )}
      </Card>
      <Card className="space-y-2">
        <ChoiceChips label="Pripomienka zálohy" options={[7, 14, 30, 0].map((d) => [d, d ? `po ${d} dňoch` : 'Vypnutá'] as const)} value={settings.backupReminderDays} onChange={(d) => void setSetting('backupReminderDays', d)} />
      </Card>
      <Card className="space-y-2">
        <CardTitle>Ochrana pred automatickým zmazaním</CardTitle>
        <Muted>{settings.persistGranted ? 'Prehliadač dáta aplikácie chráni, pri nedostatku miesta ich sám nezmaže.' : 'Prehliadač ochranu zatiaľ nepotvrdil. Pri nedostatku miesta by mohol dáta zmazať, preto si rob zálohy.'}{est ? ` Využité ${fmtDec(est.used / 1048576)} MB z ${fmtDec(est.quota / 1073741824)} GB.` : ''}</Muted>
        {!settings.persistGranted && <Btn variant="secondary" onClick={async () => setSetting('persistGranted', (await navigator.storage?.persist?.()) ?? false)}>Požiadať o ochranu</Btn>}
      </Card>
    </>
  )
}

function AboutSection() {
  const { rules } = useApp()
  return (
    <>
      <Card className="space-y-2 text-sm">
        <p>Workout App je osobná aplikácia pre jedného používateľa. Beží offline, dáta sú len v prehliadači a nikam sa neposielajú.</p>
        <p className="text-slate-500 dark:text-slate-400">Verzia {__APP_VERSION__} · dáta cvikov {rules.meta?.version}</p>
        <p><b>Upozornenie:</b> aplikácia dáva všeobecné informácie o tréningu. Nie je to lekárska ani výživová rada, nediagnostikuje a nesľubuje nápravu zápästia ani držania tela. Pri bolesti cvičenie preruš a obráť sa na fyzioterapeuta alebo lekára. Výstupy generátora sú návrh, rozhoduješ ty.</p>
      </Card>
      <Card className="space-y-2 text-sm">
        <CardTitle>Zdroje a licencie</CardTitle>
        <ul className="list-disc space-y-1 pl-5">
          <li>Údaje o cvikoch: <a className="text-sky-700 underline dark:text-sky-300" href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer">free-exercise-db</a> (Unlicense). Pri 110 cvikoch je technika vlastný popis podľa citovaných zdrojov, pri ostatných skrátený preklad inštrukcií datasetu (pri cviku je to uvedené v zdrojoch).</li>
          <li>Obrázky cvikov sa načítajú z free-exercise-db ako odkazy. Ich pôvod nie je overený.</li>
          <li>Pravidlá tréningu: ACSM 2026 a citované metaanalýzy, zdroje sú v dokumentácii projektu.</li>
        </ul>
      </Card>
    </>
  )
}
