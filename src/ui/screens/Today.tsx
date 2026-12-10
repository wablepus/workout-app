import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { db, setSetting } from '../../db/db'
import { closeStaleSession, lastActivity } from '../../db/repo'
import { fmtDate, fmtKg, fmtNum, todayStr, uid, weekStart } from '../../core/text'
import { Btn, Card, Muted, Notice, Page } from '../kit'

const STALE_HOURS = 3

export function Today() {
  const { settings, activeSession, locations, byId, rules, limitations, profile } = useApp()
  const [kg, setKg] = useState('')
  const [kgError, setKgError] = useState('')
  const [closeError, setCloseError] = useState('')
  const weights = useLiveQuery(() => db.weightEntries.orderBy('date').reverse().limit(7).toArray(), [], [])
  const done = useLiveQuery(() => db.workoutSessions.where('status').equals('done').toArray(), [], [])
  const corr = useLiveQuery(() => db.correctiveLogs.toArray(), [], [])
  const nStates = useLiveQuery(() => db.exerciseState.count(), [], 0)
  const lastSet = useLiveQuery(async () => (activeSession ? await lastActivity(activeSession.id) : null), [activeSession?.id], null)

  const last = [...done].sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? ''))[0]
  const ws = weekStart().getTime()
  const thisWeek = done.filter((s) => new Date(s.startedAt).getTime() >= ws).length
  const pelvisActive = limitations.some((l) => l.code === 'pelvic_tilt' && l.status === 'active')
  const corrWeek = corr.filter((c) => new Date(c.date).getTime() >= ws).length
  const avg7 = weights.length ? weights.reduce((s, w) => s + w.kg, 0) / weights.length : null
  const daysSinceBackup = settings.lastBackupAt ? (Date.now() - new Date(settings.lastBackupAt).getTime()) / 864e5 : null
  const snoozed = settings.backupSnoozedUntil && new Date(settings.backupSnoozedUntil).getTime() > Date.now()
  const backupDue = settings.backupReminderDays > 0 && !snoozed && done.length > 0 && (daysSinceBackup == null || daysSinceBackup >= settings.backupReminderDays)
  const staleFrom = activeSession ? lastSet ?? activeSession.startedAt : null
  const stale = staleFrom ? (Date.now() - new Date(staleFrom).getTime()) / 36e5 >= STALE_HOURS : false

  async function saveWeight() {
    const v = Number(kg.replace(',', '.'))
    if (!Number.isFinite(v) || v < 20 || v > 400) { setKgError('Zadaj hmotnosť v kg, napríklad 82,5.'); return }
    const date = todayStr()
    const existing = await db.weightEntries.where('date').equals(date).first() // one entry per day, the average is computed over days
    await db.weightEntries.put({ id: existing?.id ?? uid(), date, kg: v, updatedAt: new Date().toISOString() })
    setKg(''); setKgError('')
  }

  return (
    <Page title="Dnes">
      {activeSession && (
        <Card className="ring-2 ring-sky-500">
          <h2 className="text-lg font-semibold">Rozpracovaný tréning</h2>
          <Muted>{locations.find((l) => l.id === activeSession.locationId)?.name} · začatý {fmtDate(activeSession.startedAt)}</Muted>
          <Btn size="lg" className="mt-3 w-full" onClick={() => nav(`/workout/${activeSession.id}`)}>Pokračovať v tréningu</Btn>
          {stale && (
            <>
              <Muted className="mt-2">Posledná séria bola pred viac ako {STALE_HOURS} hodinami. Ak si tréning zabudol ukončiť, ukonči ho k času poslednej série, aby sedelo jeho trvanie.</Muted>
              <Btn variant="secondary" className="mt-2 w-full" onClick={async () => {
                if (!lastSet) { nav(`/workout/${activeSession.id}`); return }
                setCloseError('')
                try { await closeStaleSession(activeSession.id, { byId, rules, locations }) } catch (e) { setCloseError(String((e as Error).message ?? e)) }
              }}>Ukončiť k času poslednej série</Btn>
              {closeError && <Notice tone="danger">{closeError}</Notice>}
            </>
          )}
        </Card>
      )}
      <Card>
        <h2 className="text-lg font-semibold">Tréning na teraz</h2>
        <Muted>Vyber miesto, partiu a čas. Aplikácia zloží tréning z cvikov, ktoré tam môžeš urobiť.</Muted>
        <Btn size="lg" className="mt-3 w-full" onClick={() => nav('/generate')}>Vytvoriť tréning</Btn>
      </Card>
      <div className="grid grid-cols-2 gap-3">
        <Card><div className="text-3xl font-bold">{thisWeek}</div><Muted>tréningov tento týždeň (plán: {profile?.plannedSessionsPerWeek ?? '-'})</Muted></Card>
        {pelvisActive && <Card><div className="text-3xl font-bold">{corrWeek}×</div><Muted>korekčný blok tento týždeň</Muted></Card>}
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
          <input inputMode="decimal" placeholder="kg" className="min-w-0 flex-1" value={kg} onChange={(e) => setKg(e.target.value)} aria-label="Hmotnosť v kg" aria-invalid={!!kgError} />
          <Btn onClick={saveWeight}>Zapísať</Btn>
        </div>
        {kgError && <p className="mt-1 text-sm text-red-700 dark:text-red-300">{kgError}</p>}
        <Muted className="mt-2">{weights[0] ? `Posledný zápis: ${fmtKg(weights[0].kg)} (${fmtDate(weights[0].date)})` : 'Zatiaľ bez záznamu.'}{avg7 && weights.length > 1 ? ` · priemer posledných ${weights.length} dní: ${fmtNum(avg7)} kg` : ''}</Muted>
      </Card>
      {backupDue && (
        <Notice tone="warn">
          {daysSinceBackup == null ? 'Zatiaľ si nerobil zálohu.' : `Posledná záloha je stará ${Math.floor(daysSinceBackup)} dní.`} Dáta sú len v tomto telefóne, vymazanie dát prehliadača ich zmaže aj v aplikácii.
          <div className="mt-2 flex gap-2"><Btn size="sm" onClick={() => nav('/settings/zaloha')}>Zálohovať</Btn><Btn size="sm" variant="secondary" onClick={() => setSetting('backupSnoozedUntil', new Date(Date.now() + 3 * 864e5).toISOString())}>Pripomenúť o 3 dni</Btn></div>
        </Notice>
      )}
      {settings.persistGranted === false && (
        <Notice tone="warn">
          Prehliadač zatiaľ nepotvrdil trvalé úložisko. Nainštaluj aplikáciu na plochu a pravidelne zálohuj.
          <div className="mt-2"><Btn size="sm" onClick={async () => setSetting('persistGranted', (await navigator.storage?.persist?.()) ?? false)}>Požiadať znova</Btn></div>
        </Notice>
      )}
      {nStates === 0 && byId.size > 0 && <Muted>Pri prvom použití každého cviku si vyberieš váhu sám. Od ďalšieho tréningu ju aplikácia navrhne.</Muted>}
    </Page>
  )
}
