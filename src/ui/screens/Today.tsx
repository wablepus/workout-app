import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { db, setSetting } from '../../db/db'
import { fmtDate, fmtKg, todayStr, uid, weekStart } from '../../core/text'
import { Btn, Card, Muted, Notice, Page } from '../kit'

export function Today() {
  const { settings, activeSession, locations, byId, profile } = useApp()
  const [kg, setKg] = useState('')
  const weights = useLiveQuery(() => db.weightEntries.orderBy('date').reverse().limit(7).toArray(), [], [])
  const done = useLiveQuery(() => db.workoutSessions.where('status').equals('done').toArray(), [], [])
  const corr = useLiveQuery(() => db.correctiveLogs.toArray(), [], [])
  const nStates = useLiveQuery(() => db.exerciseState.count(), [], 0)

  const last = [...done].sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? ''))[0]
  const ws = weekStart().getTime()
  const thisWeek = done.filter((s) => new Date(s.startedAt).getTime() >= ws).length
  const corrWeek = corr.filter((c) => new Date(c.date).getTime() >= ws).length
  const avg7 = weights.length ? weights.reduce((s, w) => s + w.kg, 0) / weights.length : null
  const daysSinceBackup = settings.lastBackupAt ? (Date.now() - new Date(settings.lastBackupAt).getTime()) / 864e5 : null
  const backupDue = done.length > 0 && (daysSinceBackup == null || daysSinceBackup >= settings.backupReminderDays)

  async function saveWeight() {
    const v = Number(kg.replace(',', '.'))
    if (!Number.isFinite(v) || v < 20 || v > 400) return
    await db.weightEntries.put({ id: uid(), date: todayStr(), kg: v, updatedAt: new Date().toISOString() })
    setKg('')
  }

  return (
    <Page title="Dnes">
      {activeSession && (
        <Card className="ring-2 ring-sky-500">
          <h2 className="text-lg font-semibold">Rozpracovaný tréning</h2>
          <Muted>{locations.find((l) => l.id === activeSession.locationId)?.name} · začatý {fmtDate(activeSession.startedAt)}</Muted>
          <Btn size="lg" className="mt-3 w-full" onClick={() => nav(`/workout/${activeSession.id}`)}>Pokračovať v tréningu</Btn>
        </Card>
      )}
      <Card>
        <h2 className="text-lg font-semibold">Tréning na teraz</h2>
        <Muted>Vyber miesto, partiu a čas. Aplikácia zloží tréning z cvikov, ktoré tam môžeš urobiť.</Muted>
        <Btn size="lg" className="mt-3 w-full" onClick={() => nav('/generate')}>Vytvoriť tréning</Btn>
      </Card>
      <div className="grid grid-cols-2 gap-3">
        <Card><div className="text-3xl font-bold">{thisWeek}</div><Muted>tréningov tento týždeň (plán: {profile?.plannedSessionsPerWeek ?? '-'})</Muted></Card>
        <Card><div className="text-3xl font-bold">{corrWeek}×</div><Muted>korekčný blok tento týždeň</Muted></Card>
      </div>
      {last && (
        <Card>
          <h2 className="font-semibold">Posledný tréning</h2>
          <Muted>{fmtDate(last.startedAt)} · {locations.find((l) => l.id === last.locationId)?.name} · {last.summary?.durationMin} min · objem {last.summary?.totalVolumeKg} kg</Muted>
          {last.summary?.prs?.length ? <ul className="mt-1 list-disc pl-5 text-sm">{last.summary.prs.slice(0, 3).map((p) => <li key={p}>{p}</li>)}</ul> : null}
          <Btn variant="ghost" size="sm" className="mt-1" onClick={() => nav(`/history/${last.id}`)}>Detail</Btn>
        </Card>
      )}
      <Card>
        <h2 className="mb-2 font-semibold">Hmotnosť</h2>
        <div className="flex gap-2">
          <input inputMode="decimal" placeholder="kg" className="min-w-0 flex-1" value={kg} onChange={(e) => setKg(e.target.value)} aria-label="Hmotnosť v kg" />
          <Btn onClick={saveWeight}>Zapísať</Btn>
        </div>
        <Muted className="mt-2">{weights[0] ? `Posledný zápis: ${fmtKg(weights[0].kg)} (${fmtDate(weights[0].date)})` : 'Zatiaľ bez záznamu.'}{avg7 ? ` · priemer posledných ${weights.length}: ${fmtKg(Math.round(avg7 * 10) / 10)}` : ''}</Muted>
      </Card>
      {backupDue && (
        <Notice tone="warn">
          {daysSinceBackup == null ? 'Zatiaľ si nerobil zálohu.' : `Posledná záloha je stará ${Math.floor(daysSinceBackup)} dní.`} Dáta sú len v tomto telefóne, vymazanie dát prehliadača ich zmaže aj v aplikácii.
          <div className="mt-2 flex gap-2"><Btn size="sm" onClick={() => nav('/settings/backup')}>Zálohovať</Btn><Btn size="sm" variant="secondary" onClick={() => setSetting('lastBackupAt', new Date().toISOString())}>Pripomenúť neskôr</Btn></div>
        </Notice>
      )}
      {settings.persistGranted === false && (
        <Notice tone="warn">Prehliadač zatiaľ nepotvrdil trvalé úložisko. <Btn size="sm" className="ml-1" onClick={async () => setSetting('persistGranted', (await navigator.storage?.persist?.()) ?? false)}>Požiadať znova</Btn> Nainštaluj aplikáciu na plochu a pravidelne zálohuj.</Notice>
      )}
      {nStates === 0 && byId.size > 0 && <Muted>Pri prvom použití každého cviku si vyberieš váhu sám. Od ďalšieho tréningu ju aplikácia navrhne.</Muted>}
    </Page>
  )
}
