// Today: the workout in progress or a new one, this week, the weekly check-in when due, the nutrition card (with "+ Jedlo" and its
// add sheet), the last workout, body weight.
// After the setup a one-time card says the storage result; after the first workout one calm card asks to protect the data (install, backup).
import { type ReactNode, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { db, setSetting } from '../../db/db'
import { closeStaleSession, lastActivity, loadExerciseStates, loadHistory } from '../../db/repo'
import { CORRECTIVE_FOCUS, FOCUS_LABEL, correctiveOnly, generate } from '../../core/generator'
import { suggestWorkout } from '../../core/suggest'
import { count, fmtDate, fmtNum, weekStart } from '../../core/text'
import { avg7 } from '../../core/nutrition/trend'
import { WEEKDAY_NAME, WEEKDAY_SHORT, weekStreak, weekStrip } from '../../core/week'
import { DEFAULT_TIME_MIN, openDraft, readLast, saveLast, sensitiveToday } from '../generateStore'
import { Btn, Card, CardTitle, Muted, Notice, Page, cx } from '../kit'
import { repeatWorkout } from '../repeatWorkout'
import { useNutrition } from '../nutrition/useNutrition'
import { WeightQuickAdd } from '../nutrition/WeightQuickAdd'
import { CardLink } from '../nutrition/WeightTrendCard'
import { NutritionTodayCard } from '../nutrition/TodayCard'
import { useCheckin } from '../nutrition/CheckinCard'
import { AddMealSheet } from '../nutrition/AddMealSheet'
import { UndoBar, useUndo } from '../nutrition/useUndo'
import { fmtAvgWeight, fmtDayMonth, fmtWeight, hiddenWeightText } from '../nutrition/texts'

const STALE_HOURS = 3
const SNOOZE_DAYS = 3
const standalone = () => typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches

export function Today() {
  const { settings, activeSession, locations, byId, rules, limitations, profile, exercises, prefs } = useApp()
  const [suggestBusy, setSuggestBusy] = useState(false)
  const [suggestError, setSuggestError] = useState('')
  const history = useLiveQuery(() => loadHistory(), [], null)
  const [closeError, setCloseError] = useState('')
  const [closeArmed, setCloseArmed] = useState(false)
  const [persistMsg, setPersistMsg] = useState('')
  const [repeatBusy, setRepeatBusy] = useState(false)
  const [repeatError, setRepeatError] = useState('')
  const nutrition = useNutrition()
  const [addMeal, setAddMeal] = useState(false)
  const mealUndo = useUndo()
  const checkin = useCheckin(nutrition, mealUndo.show)
  const done = useLiveQuery(() => db.workoutSessions.where('status').equals('done').toArray(), [], [])
  const corr = useLiveQuery(() => db.correctiveLogs.toArray(), [], [])
  const nStates = useLiveQuery(() => db.exerciseState.count(), [], 0)
  const lastSet = useLiveQuery(async () => (activeSession ? await lastActivity(activeSession.id) : null), [activeSession?.id], null)

  // a standalone corrective block counts to the corrective block of the week, not to the workouts (nor as the last workout)
  const last = [...done].filter((s) => s.focus !== CORRECTIVE_FOCUS).sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? ''))[0]
  const ws = weekStart().getTime()
  const planned = profile?.plannedSessionsPerWeek ?? rules.defaults.plannedSessionsPerWeek
  const now = new Date()
  const days = weekStrip(done, now)
  const week = weekStreak(done, planned, now)
  const pelvisActive = limitations.some((l) => l.code === 'pelvic_tilt' && l.status === 'active')
  const corrWeek = corr.filter((c) => new Date(c.date).getTime() >= ws).length
  const lastWeight = nutrition.weighIns.at(-1)
  const weekAvg = avg7(nutrition.weighIns, nutrition.today, rules.nutrition.trend) // the 7-day average of the trend, not of the last 7 entries
  const daysSinceBackup = settings.lastBackupAt ? (Date.now() - new Date(settings.lastBackupAt).getTime()) / 864e5 : null
  const snoozed = settings.backupSnoozedUntil && new Date(settings.backupSnoozedUntil).getTime() > Date.now()
  const backupDue = settings.backupReminderDays > 0 && (daysSinceBackup == null || daysSinceBackup >= settings.backupReminderDays)
  const needInstall = settings.persistGranted !== true && !standalone()
  // shown only after the first workout (before that there is nothing to lose), one card for both steps
  const protect = done.length > 0 && !snoozed && (backupDue || needInstall)
  const staleFrom = activeSession ? lastSet ?? activeSession.startedAt : null
  const stale = staleFrom ? (Date.now() - new Date(staleFrom).getTime()) / 36e5 >= STALE_HOURS : false

  // "Navrhni mi tréning": last location and time, the body part by the recovery rule (core/suggest.ts)
  const lastChoice = readLast()
  const suggestion = history ? suggestWorkout({ history, locations, last: lastChoice, defaultBudgetMin: DEFAULT_TIME_MIN, now: new Date(), rules }) : null
  const suggestLoc = suggestion ? locations.find((l) => l.id === suggestion.locationId) : undefined

  /** Builds the suggested workout and opens it in the preview (the generator form remembers the same choice). */
  async function suggestNow() {
    if (!suggestion || !suggestLoc || suggestBusy) return
    setSuggestBusy(true); setSuggestError('')
    try {
      const [hist, states] = await Promise.all([loadHistory(), loadExerciseStates()])
      const sensitiveWrist = sensitiveToday(lastChoice)
      const w = generate({ exercises, rules, location: suggestLoc, focus: suggestion.focus, budgetMin: suggestion.budgetMin, warmupGeneral: lastChoice.warmup ?? true, corrective: lastChoice.corrective ?? false, limitations, prefs, states, history: hist, carryOver: settings.carryOver, sensitiveWrist })
      saveLast({ ...lastChoice, locId: suggestLoc.id, focus: suggestion.focus, time: suggestion.budgetMin })
      openDraft({ ...w, reason: suggestion.reason })
      nav('/generate')
    } catch (e) { setSuggestError(String((e as Error).message ?? e)) } finally { setSuggestBusy(false) }
  }
  /** "Len korekčný blok": the corrective block on its own, in the preview. */
  function correctiveNow() {
    if (!suggestLoc) return
    openDraft(correctiveOnly({ exercises, rules, location: suggestLoc, limitations, prefs, sensitiveWrist: sensitiveToday(lastChoice) }))
    nav('/generate')
  }

  /** "Zopakovať tréning": the same plan as the last workout with today's prescriptions, in the preview. */
  async function repeatLast() {
    if (!last || repeatBusy) return
    setRepeatBusy(true); setRepeatError('')
    try { await repeatWorkout(last.id, { exercises, rules, locations, limitations, prefs }) } catch (e) { setRepeatError(String((e as Error).message ?? e)) } finally { setRepeatBusy(false) }
  }
  async function requestPersist() {
    const granted = (await navigator.storage?.persist?.().catch(() => false)) ?? false
    await setSetting('persistGranted', granted)
    setPersistMsg(granted ? 'Hotovo, dáta sú chránené pred automatickým zmazaním.' : 'Prehliadač to zatiaľ nepovolil. Skús to znova po nainštalovaní aplikácie.')
  }

  const steps: { title: string; text: string; action: ReactNode }[] = []
  if (protect && needInstall) steps.push({
    title: 'Nainštaluj aplikáciu na plochu',
    text: 'V menu prehliadača zvoľ Inštalovať aplikáciu alebo Pridať na plochu. Nainštalovanej aplikácii prehliadač ľahšie povolí chrániť dáta pred automatickým zmazaním.',
    action: <Btn size="sm" variant="secondary" onClick={() => void requestPersist()}>Chrániť pred zmazaním</Btn>,
  })
  if (protect && backupDue) steps.push({
    title: 'Urob si zálohu',
    text: `${daysSinceBackup == null ? 'Zatiaľ si ju nerobil.' : `Posledná je stará ${count(Math.floor(daysSinceBackup), 'deň', 'dni', 'dní')}.`} Súbor si ulož aj mimo telefónu.`,
    action: <Btn size="sm" onClick={() => nav('/settings/zaloha')}>Zálohovať</Btn>,
  })

  return (
    <Page title="Dnes">
      {settings.welcomePending && (
        <Card>
          <CardTitle>Všetko je nastavené</CardTitle>
          <Muted>{settings.persistGranted ? 'Prehliadač chráni dáta aplikácie pred automatickým zmazaním.' : 'Prehliadač zatiaľ nepotvrdil, že dáta ochráni pred automatickým zmazaním. Po prvom tréningu ti ukážeme, ako ich ochrániť.'} Údaje z nastavenia kedykoľvek zmeníš v časti Viac.</Muted>
          <Btn size="sm" variant="secondary" className="mt-2" onClick={() => void setSetting('welcomePending', false)}>Rozumiem</Btn>
        </Card>
      )}
      {activeSession && (
        <Card className="ring-2 ring-sky-600">
          <CardTitle className="text-lg">Rozpracovaný tréning</CardTitle>
          <Muted>{locations.find((l) => l.id === activeSession.locationId)?.name} · začatý {fmtDate(activeSession.startedAt)}</Muted>
          <Btn size="lg" className="mt-3 w-full" onClick={() => nav(`/workout/${activeSession.id}`)}>Pokračovať v tréningu</Btn>
          {stale && (
            <>
              <Muted className="mt-2">Posledná séria bola pred viac ako {STALE_HOURS} hodinami. Ak si tréning zabudol ukončiť, ukonči ho k času poslednej série, aby sedelo jeho trvanie.</Muted>
              {closeArmed ? (
                <div className="mt-2 space-y-2 rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
                  <p className="text-sm">Tréning sa uloží s časom poslednej série. Vrátiť sa to nedá.</p>
                  <div className="flex gap-2">
                    <Btn variant="secondary" className="flex-1" onClick={() => setCloseArmed(false)}>Nechať</Btn>
                    <Btn className="flex-1" onClick={async () => {
                      setCloseError(''); setCloseArmed(false)
                      try { await closeStaleSession(activeSession.id, { byId, rules, locations }) } catch (e) { setCloseError(String((e as Error).message ?? e)) }
                    }}>Ukončiť</Btn>
                  </div>
                </div>
              ) : (
                <Btn variant="secondary" className="mt-2 w-full" onClick={() => { if (!lastSet) nav(`/workout/${activeSession.id}`); else setCloseArmed(true) }}>Ukončiť k času poslednej série</Btn>
              )}
              {closeError && <Notice tone="danger">{closeError}</Notice>}
            </>
          )}
        </Card>
      )}
      {!activeSession && (
        <Card>
          <CardTitle className="text-lg">Tréning na teraz</CardTitle>
          {suggestion && suggestLoc ? (
            <>
              <p className="mt-1 font-medium">{suggestLoc.name} · {FOCUS_LABEL[suggestion.focus]} · {suggestion.budgetMin ? `${suggestion.budgetMin} min` : 'bez časového limitu'}</p>
              <Muted>{suggestion.reason}</Muted>
            </>
          ) : <Muted>Vyber miesto, partiu a čas. Aplikácia zloží tréning z cvikov, ktoré tam môžeš urobiť.</Muted>}
          <Btn size="lg" className="mt-3 w-full" disabled={!suggestion || !suggestLoc || suggestBusy} onClick={() => void suggestNow()}>{suggestBusy ? 'Skladám…' : 'Navrhni mi tréning'}</Btn>
          <Btn size="lg" variant="secondary" className="mt-2 w-full" onClick={() => nav('/generate')}>Vybrať sám</Btn>
          {pelvisActive && <Btn variant="ghost" className="mt-1 w-full" disabled={!suggestLoc} onClick={correctiveNow}>Len korekčný blok</Btn>}
          {suggestError && <Notice tone="danger">{suggestError}</Notice>}
        </Card>
      )}
      <Card>
        <div className="flex items-baseline justify-between gap-2">
          <CardTitle>Tento týždeň</CardTitle>
          <span className="text-sm text-slate-600 dark:text-slate-300"><b className="text-lg text-slate-900 dark:text-slate-100">{week.thisWeek}</b> z {planned} tréningov</span>
        </div>
        {/* Monday to Sunday: a filled dot = a workout, a violet ring = only the corrective block (it does not count as a workout) */}
        <ol className="mt-2 grid grid-cols-7 gap-1" aria-label="Dni tohto týždňa">
          {days.map((d, i) => (
            <li key={d.date} className="flex flex-col items-center gap-1">
              <span className={cx('text-xs', d.today ? 'font-bold text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400')}>{WEEKDAY_SHORT[i]}</span>
              <span className={cx('grid h-8 w-8 place-items-center rounded-full', d.workout ? 'bg-sky-700 text-white dark:bg-sky-500 dark:text-slate-950' : d.corrective ? 'ring-2 ring-inset ring-violet-500 dark:ring-violet-400' : d.future ? 'bg-slate-100 dark:bg-slate-800/60' : 'bg-slate-200 dark:bg-slate-800', d.today && !d.workout && 'outline outline-2 outline-offset-1 outline-sky-600')}>
                {d.workout && <span aria-hidden="true" className="text-sm font-bold">✓</span>}
              </span>
              <span className="sr-only">{WEEKDAY_NAME[i]}{d.today ? ' (dnes)' : ''}: {d.workout ? 'tréning' : d.corrective ? 'korekčný blok' : 'bez tréningu'}</span>
            </li>
          ))}
        </ol>
        {(week.met || week.streak >= 2) && (
          <p className="mt-2 text-sm font-medium text-emerald-800 dark:text-emerald-300">
            {week.met ? `Týždeň splnený${week.streak >= 2 ? ` · ${count(week.streak, 'týždeň', 'týždne', 'týždňov')} po sebe` : ''}` : `Plán splnený ${count(week.streak, 'týždeň', 'týždne', 'týždňov')} po sebe`}
          </p>
        )}
        {pelvisActive && <Muted className="mt-1">Korekčný blok tento týždeň: {corrWeek}×</Muted>}
      </Card>
      {checkin.card}
      <NutritionTodayCard n={nutrition} onAddMeal={() => setAddMeal(true)} onLogged={mealUndo.show} />
      {last && (
        // the whole card is the link to the detail (no padding of its own: the button and the row below carry it)
        <div className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          <button type="button" className="flex w-full items-center gap-3 rounded-2xl p-4 text-left active:bg-slate-100 dark:active:bg-slate-800" onClick={() => nav(`/history/${last.id}`)}>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold leading-snug">Posledný tréning</span>
              <span className="block text-sm text-slate-500 dark:text-slate-400">{fmtDate(last.startedAt)} · {locations.find((l) => l.id === last.locationId)?.name ?? 'archivované miesto'} · {last.summary?.durationMin} min{last.summary?.totalVolumeKg ? ` · objem ${fmtNum(last.summary.totalVolumeKg)} kg` : ''}</span>
              {last.summary?.prs?.length ? <span className="mt-1 block text-sm">{last.summary.prs.slice(0, 3).map((p) => <span key={p} className="block">★ {p}</span>)}</span> : null}
            </span>
            <span aria-hidden="true" className="shrink-0 text-2xl text-slate-400 dark:text-slate-500">›</span>
          </button>
          {!activeSession && locations.some((l) => l.id === last.locationId) && (
            <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
              <Btn variant="secondary" className="w-full" disabled={repeatBusy} onClick={() => void repeatLast()}>{repeatBusy ? 'Skladám…' : 'Zopakovať tréning'}</Btn>
              {repeatError && <Notice tone="danger">{repeatError}</Notice>}
            </div>
          )}
        </div>
      )}
      <Card>
        <CardTitle className="mb-2">Hmotnosť</CardTitle>
        <WeightQuickAdd />
        {nutrition.loading ? null : settings.hideWeight
          ? <Muted className="mt-2">{hiddenWeightText(settings.nutritionSafety?.edHistory ?? false)}</Muted>
          : <Muted className="mt-2">{lastWeight ? `Posledný zápis: ${fmtWeight(lastWeight.kg)} (${fmtDayMonth(lastWeight.date)})${weekAvg ? ` · priemer za ${rules.nutrition.trend.averageDays} dní: ${fmtAvgWeight(weekAvg.kg)}` : ''}` : 'Zatiaľ bez záznamu.'}</Muted>}
        {/* the trend belongs to the nutrition module, which is not offered under 18 or in pregnancy (design doc 13, section 6.3) */}
        {nutrition.gates.module !== 'under18' && nutrition.gates.module !== 'pregnancy' && <CardLink label="Trend a história" onClick={() => nav('/hmotnost')} />}
      </Card>
      {protect && steps.length > 0 && (
        <Card className="ring-2 ring-amber-300 dark:ring-amber-800">
          <CardTitle>Ochráň svoje dáta</CardTitle>
          <Muted>Tréningy sú uložené len v tomto telefóne. Keď vymažeš dáta prehliadača, zmiznú aj z aplikácie.</Muted>
          <ol className="mt-2 space-y-3">
            {steps.map((st, i) => (
              <li key={st.title}>
                <div className="font-medium">{steps.length > 1 ? `${i + 1}. ` : ''}{st.title}</div>
                <Muted>{st.text}</Muted>
                <div className="mt-1">{st.action}</div>
              </li>
            ))}
          </ol>
          {persistMsg && <p className="mt-2 text-sm">{persistMsg}</p>}
          <Btn variant="ghost" size="sm" className="mt-1" onClick={() => void setSetting('backupSnoozedUntil', new Date(Date.now() + SNOOZE_DAYS * 864e5).toISOString())}>Pripomenúť o {SNOOZE_DAYS} dni</Btn>
        </Card>
      )}
      {nStates === 0 && byId.size > 0 && <Muted>Pri prvom použití každého cviku si vyberieš váhu sám. Od ďalšieho tréningu ju aplikácia navrhne.</Muted>}
      <AddMealSheet open={addMeal} date={nutrition.today} onClose={() => setAddMeal(false)} onLogged={mealUndo.show} />
      {checkin.sheet}
      <UndoBar offer={mealUndo.offer} onDone={mealUndo.clear} />
    </Page>
  )
}
