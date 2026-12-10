// Settings: profile, limitations, locations and equipment, appearance, training, backup and about.
import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { db, setSetting } from '../../db/db'
import { downloadFile, exportData, importBackup, markBackupDone, parseBackup, type Backup } from '../../db/backup'
import { fmtDate, todayStr, uid } from '../../core/text'
import { patternLabel } from '../../core/generator'
import { rebuildDerived } from '../../db/repo'
import type { Limitation, Location, Profile } from '../../core/types'
import { Btn, Card, Chip, Field, Muted, Notice, NumInput, Page, Toggle } from '../kit'
import { LocationEditor } from '../LocationEditor'

const SECTIONS = [
  { id: 'profil', label: 'Profil a ciele' },
  { id: 'obmedzenia', label: 'Obmedzenia (zápästie, panva)' },
  { id: 'miesta', label: 'Miesta a vybavenie' },
  { id: 'trening', label: 'Tréning, časovač a obrázky' },
  { id: 'vzhlad', label: 'Vzhľad' },
  { id: 'zaloha', label: 'Záloha a úložisko' },
  { id: 'o-aplikacii', label: 'O aplikácii a zdroje' },
]

export function Settings({ section }: { section?: string }) {
  if (!section) {
    return (
      <Page title="Viac">
        {SECTIONS.map((s) => <Btn key={s.id} variant="secondary" size="lg" className="w-full justify-start text-left" onClick={() => nav(`/settings/${s.id}`)}>{s.label}</Btn>)}
      </Page>
    )
  }
  const title = SECTIONS.find((s) => s.id === section)?.label ?? 'Nastavenia'
  return (
    <Page title={title} onBack={() => nav('/settings')}>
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
  const { profile } = useApp()
  const [p, setP] = useState<Profile | null>(profile)
  const weight = useLiveQuery(async () => (await db.weightEntries.orderBy('date').last())?.kg, [], undefined)
  const saveWeight = async (kg: number) => { const date = todayStr(); const ex = await db.weightEntries.where('date').equals(date).first(); await db.weightEntries.put({ id: ex?.id ?? uid(), date, kg, updatedAt: new Date().toISOString() }) }
  if (!p) return null
  const save = (next: Profile) => { setP(next); void db.profile.put({ ...next, updatedAt: new Date().toISOString() }) }
  return (
    <Card className="space-y-3">
      <div className="flex gap-2"><Chip active={p.sex === 'male'} onClick={() => save({ ...p, sex: 'male' })}>Muž</Chip><Chip active={p.sex === 'female'} onClick={() => save({ ...p, sex: 'female' })}>Žena</Chip></div>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Vek"><NumInput className="w-full" min={10} max={100} value={p.ageYears} onChange={(v) => v != null && save({ ...p, ageYears: v })} /></Field>
        <Field label="Výška (cm)"><NumInput className="w-full" min={100} max={250} value={p.heightCm} onChange={(v) => v != null && save({ ...p, heightCm: v })} /></Field>
        <Field label="Hmotnosť (kg)" hint="Uloží sa ako dnešný záznam."><NumInput className="w-full" step={0.1} min={20} max={400} value={weight ?? null} onChange={(v) => { if (v != null) void saveWeight(v) }} /></Field>
      </div>
      <div><span className="mb-1 block text-sm font-medium">Tréningov týždenne</span><div className="flex gap-2">{([2, 3, 4] as const).map((n) => <Chip key={n} active={p.plannedSessionsPerWeek === n} onClick={() => save({ ...p, plannedSessionsPerWeek: n })}>{n}</Chip>)}</div></div>
      <div>
        <span className="mb-1 block text-sm font-medium">Aktivita mimo tréningu</span>
        <div className="flex flex-wrap gap-2">{([['sedentary', 'Sedavá'], ['default', 'Bežná (2 až 4 tréningy)'], ['active', 'Aktívna'], ['veryActive', 'Veľmi aktívna']] as const).map(([v, l]) => <Chip key={v} active={p.activityLevel === v} onClick={() => save({ ...p, activityLevel: v })}>{l}</Chip>)}</div>
      </div>
      <Muted>Výživa a ciele kalórií prídu v ďalšej etape.</Muted>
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
          <div className="flex items-center justify-between"><b>{l.bodyPart}</b><Chip active={l.status === 'active'} onClick={() => void upd(l, { status: l.status === 'active' ? 'resolved' : 'active' })}>{l.status === 'active' ? 'Aktívne' : 'Vyriešené'}</Chip></div>
          <div className="text-sm"><b>Nejde:</b> {l.cannot}</div>
          <div className="text-sm"><b>Ide:</b> {l.can}</div>
          {l.code === 'pelvic_tilt' && (
            <div className="flex flex-wrap gap-2">{([['unknown', 'Neviem'], ['anterior', 'Predný'], ['posterior', 'Zadný']] as const).map(([v, t]) => <Chip key={v} active={l.pelvicTiltType === v} onClick={() => void upd(l, { pelvicTiltType: v })}>{t}</Chip>)}</div>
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
      <Card className="space-y-2">
        <h3 className="font-semibold">Pridať vlastné obmedzenie</h3>
        <Field label="Časť tela"><input className="w-full" value={form.bodyPart} onChange={(e) => setForm({ ...form, bodyPart: e.target.value })} /></Field>
        <Field label="Čo nejde"><input className="w-full" value={form.cannot} onChange={(e) => setForm({ ...form, cannot: e.target.value })} /></Field>
        <Field label="Čo ide"><input className="w-full" value={form.can} onChange={(e) => setForm({ ...form, can: e.target.value })} /></Field>
        <Muted>Vlastné obmedzenie je len poznámka. Cviky, ktoré ti nevyhovujú, zakáž v zozname cvikov.</Muted>
        <Btn disabled={!form.bodyPart.trim()} onClick={async () => { const t = new Date().toISOString(); await db.limitations.put({ id: uid(), code: 'custom', ...form, pelvicTiltType: null, status: 'active', createdAt: t, updatedAt: t }); setForm({ bodyPart: '', cannot: '', can: '' }) }}>Pridať</Btn>
      </Card>
    </>
  )
}

function LocationsSection() {
  const { locations } = useApp()
  const [editing, setEditing] = useState<Location | null>(null)
  if (editing) {
    return (
      <>
        <LocationEditor value={editing} onChange={setEditing} />
        <Notice>Zmena vybavenia platí od najbližšieho generovania. História ostáva.</Notice>
        <div className="sticky bottom-20 flex gap-2">
          <Btn variant="secondary" size="lg" onClick={() => setEditing(null)}>Zrušiť</Btn>
          <Btn size="lg" className="flex-1" onClick={async () => { await db.locations.put({ ...editing, updatedAt: new Date().toISOString() }); setEditing(null) }}>Uložiť</Btn>
        </div>
        {editing.kind === 'other' && <Btn variant="danger" onClick={async () => { await db.locations.put({ ...editing, archived: true }); setEditing(null) }}>Archivovať miesto</Btn>}
      </>
    )
  }
  return (
    <>
      {locations.map((l) => <Card key={l.id}><div className="flex items-center justify-between"><div><b>{l.name}</b><Muted>{l.equipment.length} položiek vybavenia</Muted></div><Btn variant="secondary" onClick={() => setEditing(l)}>Upraviť</Btn></div></Card>)}
      <Btn size="lg" variant="secondary" className="w-full" onClick={() => setEditing({ id: uid(), name: 'Nové miesto', kind: 'other', equipment: [{ token: 'mat' }], archived: false, updatedAt: new Date().toISOString() })}>+ Pridať miesto</Btn>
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
        <div className="mt-3 text-sm"><b>Čaká na tréning v posilňovni:</b> {settings.carryOver.map(patternLabel).join(', ')} <Btn size="sm" variant="ghost" onClick={() => void setSetting('carryOver', [])}>Vymazať</Btn></div>
      )}
    </Card>
  )
}

function LookSection() {
  const { settings } = useApp()
  return (
    <Card className="space-y-3">
      <div><span className="mb-1 block text-sm font-medium">Režim</span><div className="flex gap-2">{([['system', 'Podľa systému'], ['light', 'Svetlý'], ['dark', 'Tmavý']] as const).map(([v, l]) => <Chip key={v} active={settings.theme === v} onClick={() => void setSetting('theme', v)}>{l}</Chip>)}</div></div>
      <div><span className="mb-1 block text-sm font-medium">Veľkosť textu</span><div className="flex gap-2">{([[1, 'Bežná'], [1.15, 'Väčšia'], [1.3, 'Najväčšia']] as const).map(([v, l]) => <Chip key={v} active={settings.fontScale === v} onClick={() => void setSetting('fontScale', v)}>{l}</Chip>)}</div></div>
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
    setMsg({ tone: 'info', text: `Záloha uložená (${counts.workoutSessions} tréningov, ${counts.setLogs} sérií). Súbor nájdeš v priečinku Stiahnuté. Ulož ho aj mimo telefónu.` })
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
        <h3 className="font-semibold">Export</h3>
        <Muted>{settings.lastBackupAt ? `Posledná záloha: ${fmtDate(settings.lastBackupAt)}` : 'Zatiaľ bez zálohy.'}</Muted>
        <Btn size="lg" className="w-full" onClick={() => void doExport()}>Exportovať všetky dáta</Btn>
      </Card>
      <Card className="space-y-2">
        <h3 className="font-semibold">Import</h3>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        <Btn variant="secondary" size="lg" className="w-full" onClick={() => fileRef.current?.click()}>Vybrať súbor zálohy</Btn>
        {pending && (
          <div className="space-y-2 rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800">
            <div>V zálohe ({new Date(pending.backup.exportedAt).toLocaleString('sk-SK')}): {pending.counts.workoutSessions} tréningov, {pending.counts.setLogs} sérií, {pending.counts.locations} miest.</div>
            <div className="flex gap-2"><Btn variant="danger" className="flex-1" onClick={() => void doImport('replace')}>Nahradiť všetko</Btn><Btn className="flex-1" onClick={() => void doImport('merge')}>Zlúčiť</Btn></div>
            <Muted>Nahradiť zmaže súčasné dáta v tabuľkách, ktoré sú v zálohe. Zlúčiť pridá chýbajúce a pri rovnakom zázname nechá novší.</Muted>
            <Notice tone="warn">Pred nahradením si najprv exportuj súčasné dáta (tlačidlo vyššie), aby sa dalo vrátiť späť.</Notice>
            <Btn variant="ghost" size="sm" onClick={() => setPending(null)}>Zrušiť</Btn>
          </div>
        )}
      </Card>
      <Card className="space-y-2">
        <h3 className="font-semibold">Pripomienka zálohy</h3>
        <div className="flex flex-wrap gap-2">{[7, 14, 30, 0].map((d) => <Chip key={d} active={settings.backupReminderDays === d} onClick={() => void setSetting('backupReminderDays', d)}>{d ? `${d} dní` : 'Vypnutá'}</Chip>)}</div>
      </Card>
      <Card className="space-y-2">
        <h3 className="font-semibold">Trvalé úložisko</h3>
        <Muted>Stav: {settings.persistGranted ? 'chránené pred automatickým mazaním' : 'nepotvrdené'}.{est ? ` Využité ${(est.used / 1048576).toFixed(1)} MB z ${(est.quota / 1073741824).toFixed(1)} GB.` : ''}</Muted>
        <Btn variant="secondary" onClick={async () => setSetting('persistGranted', (await navigator.storage?.persist?.()) ?? false)}>Požiadať o trvalé úložisko</Btn>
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
        <h3 className="font-semibold">Zdroje a licencie</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>Údaje o cvikoch: <a className="text-sky-700 underline dark:text-sky-300" href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer">free-exercise-db</a> (Unlicense). Pri 110 cvikoch je technika vlastný popis podľa citovaných zdrojov, pri ostatných skrátený preklad inštrukcií datasetu (pri cviku je to uvedené v zdrojoch).</li>
          <li>Obrázky cvikov sa načítajú z free-exercise-db ako odkazy. Ich pôvod nie je overený.</li>
          <li>Pravidlá tréningu: ACSM 2026 a citované metaanalýzy, zdroje sú v dokumentácii projektu.</li>
        </ul>
      </Card>
    </>
  )
}
