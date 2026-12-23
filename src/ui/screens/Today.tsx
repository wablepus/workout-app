// Today. The lead is the next step: the workout in progress or a new one, then the intake of the day as large numerals (with "+ Jedlo"
// and its add sheet). Once a workout was finished today the lead is that, said calmly ("Dnešný tréning je hotový" with its sets, its
// duration and the way to its summary); another proposal stays one tap away as a secondary action, so the screen does not ask for a
// new workout right after one.
// Under it the weekly check-in when due (framed: it needs a decision), and without frames: the workouts of this
// week (a count against the plan, no streak), the last workout (one row that opens) and the body weight.
// After the setup a one-time card says the storage result; after the first workout one calm card asks to protect the data (install, backup).
// Only the first step of the screen is filled with coal; the actions of the data card are secondary.
import { type ReactNode, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/context'
import { nav } from '../../app/router'
import { db, setSetting } from '../../db/db'
import { closeStaleSession, endedToday, lastActivity, loadExerciseStates, loadHistory } from '../../db/repo'
import { CORRECTIVE_FOCUS, FOCUS_LABEL, correctiveOnly, focusLabel, generate } from '../../core/generator'
import { suggestWorkout } from '../../core/suggest'
import { count, fmtDate, fmtNum, fromCount, todayStr, weekStart } from '../../core/text'
import { avg7 } from '../../core/nutrition/trend'
import { weekStreak, weekStrip } from '../../core/week'
import { weekCells, type WeekWords } from '../../core/weekCells'
import { DEFAULT_TIME_MIN, openDraft, readLast, saveLast, sensitiveToday } from '../generateStore'
import { errorText } from '../errors'
import { STALE_HOURS, isStale } from '../../core/session'
import { Btn, Card, CardTitle, ListRow, Muted, Notice, NoWrapParts, Page } from '../kit'
import { Icon } from '../icons'
import { Disclosure, HAIRLINE, RowList, Section } from '../Section'
import { WeekStrip } from '../WeekStrip'
import { repeatWorkout } from '../repeatWorkout'
import { VolumeHelp } from './History'
import { useNutrition } from '../nutrition/useNutrition'
import { WeightQuickAdd } from '../nutrition/WeightQuickAdd'
import { NutritionTodayCard } from '../nutrition/TodayCard'
import { useCheckin } from '../nutrition/CheckinCard'
import { AddMealSheet } from '../nutrition/AddMealSheet'
import { ErrorNotice, UndoBar, useUndo } from '../nutrition/useUndo'
import { fmtAvgWeight, fmtDayMonth, fmtWeight, hiddenWeightText } from '../nutrition/texts'

const SNOOZE_DAYS = 3
/** The facts of the week strip on Today; a standalone corrective block is only a dot, it does not count as a workout. */
const WEEK_WORDS: WeekWords = { done: 'tréning', open: 'bez tréningu', mark: 'korekčný blok' }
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
  // the workout that ended today (the local day of its end), unless another one is in progress: the lead of the screen says it is done
  const doneToday = !activeSession && last && endedToday(last, todayStr(now)) ? last : null
  const doneTodaySets = useLiveQuery(async () => (doneToday ? await db.setLogs.where('sessionId').equals(doneToday.id).filter((l) => l.kind === 'work').count() : null), [doneToday?.id], null)
  const days = weekStrip(done, now)
  const cells = weekCells({
    monday: days[0].date, today: todayStr(now), words: WEEK_WORDS,
    done: new Set(days.filter((d) => d.workout).map((d) => d.date)), marked: new Set(days.filter((d) => d.corrective).map((d) => d.date)),
  })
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
  const stale = staleFrom ? isStale(staleFrom, Date.now()) : false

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
    } catch (e) { setSuggestError(errorText(e)) } finally { setSuggestBusy(false) }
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
    try { await repeatWorkout(last.id, { exercises, rules, locations, limitations, prefs }) } catch (e) { setRepeatError(errorText(e)) } finally { setRepeatBusy(false) }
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
    text: `${daysSinceBackup == null ? 'Zálohu zatiaľ nemáš.' : `Posledná je stará ${count(Math.floor(daysSinceBackup), 'deň', 'dni', 'dní')}.`} Súbor si ulož aj mimo telefónu.`,
    action: <Btn size="sm" variant="secondary" onClick={() => nav('/settings/zaloha')}>Zálohovať dáta</Btn>,
  })

  // what leads the screen sits on the dark top bar: the workout in progress, the one done today, or the next one
  const lead = (
    <>
    {activeSession && (
      <section aria-labelledby="today-workout">
        <h2 id="today-workout" className="text-2xl font-bold leading-tight">Rozpracovaný tréning</h2>
        <Muted>{locations.find((l) => l.id === activeSession.locationId)?.name} · začatý {fmtDate(activeSession.startedAt)}</Muted>
        <Btn size="lg" className="mt-3 w-full" onClick={() => nav(`/workout/${activeSession.id}`)}>Pokračovať v tréningu</Btn>
        {stale && (
          <>
            <Muted className="mt-2">Posledná séria bola pred viac ako {STALE_HOURS} hodinami. Ak už necvičíš, ukonči tréning k času poslednej série, aby sedelo jeho trvanie.</Muted>
            {closeArmed ? (
              // on the surface, so the well of "Ukončiť" reads as a button; the one coal fill of the screen stays on "Pokračovať v tréningu"
              <div className="mt-2 space-y-2 rounded-xl bg-surface p-3 ring-1 ring-line">
                {/* a workout that ends today can be continued until the end of the day (reopenSession in db/repo.ts) */}
                <p className="text-sm">Tréning sa uloží s časom poslednej série. {lastSet && todayStr(new Date(lastSet)) === todayStr(now) ? 'Do konca dňa sa v ňom dá pokračovať z jeho detailu v Histórii.' : 'Vrátiť sa to nedá.'}</p>
                <div className="flex gap-2">
                  <Btn variant="ghost" className="flex-1" onClick={() => setCloseArmed(false)}>Nechať</Btn>
                  <Btn variant="secondary" className="flex-1" onClick={async () => {
                    setCloseError(''); setCloseArmed(false)
                    try { await closeStaleSession(activeSession.id, { byId, rules, locations }) } catch (e) { setCloseError(errorText(e)) }
                  }}>Ukončiť</Btn>
                </div>
              </div>
            ) : (
              <Btn variant="secondary" className="mt-2 w-full" onClick={() => { if (!lastSet) nav(`/workout/${activeSession.id}`); else setCloseArmed(true) }}>Ukončiť k času poslednej série</Btn>
            )}
            {closeError && <Notice tone="danger">{closeError}</Notice>}
          </>
        )}
      </section>
    )}
    {!activeSession && (
      <section aria-labelledby="today-workout">
        {doneToday ? (
          <>
            <h2 id="today-workout" className="text-2xl font-bold leading-tight">Dnešný tréning je hotový</h2>
            {/* the sets come once they are counted, so the line never says "0 sérií" while they load */}
            <p className="mt-1 text-lg font-semibold tabular-nums"><NoWrapParts text={[doneTodaySets != null ? count(doneTodaySets, 'séria', 'série', 'sérií') : '', doneToday.summary ? `${doneToday.summary.durationMin} min` : ''].filter(Boolean).join(' · ')} /></p>
            <Muted>{focusLabel(doneToday.focus)} · {locations.find((l) => l.id === doneToday.locationId)?.name ?? 'archivované miesto'}</Muted>
            <div className="-mx-4 mt-3 border-y border-line"><ListRow label="Súhrn tréningu" onClick={() => nav(`/summary/${doneToday.id}`)} /></div>
            {/* another workout today stays possible, but it is not what the screen asks for: a secondary button, not the filled one */}
            <Btn variant="secondary" className="mt-3 w-full" disabled={!suggestion || !suggestLoc || suggestBusy} onClick={() => void suggestNow()}>{suggestBusy ? 'Skladá sa…' : 'Navrhnúť ďalší tréning'}</Btn>
          </>
        ) : (
          <>
            {suggestion && suggestLoc ? (
              <>
                <h2 id="today-workout" className="text-2xl font-bold leading-tight"><span className="sr-only">Tréning na teraz: </span><NoWrapParts text={`${FOCUS_LABEL[suggestion.focus]} · ${suggestion.budgetMin ? `${suggestion.budgetMin} min` : 'bez časového limitu'}`} /></h2>
                <p className="mt-1 font-medium">{suggestLoc.name}</p>
                <Muted>{suggestion.reason}</Muted>
              </>
            ) : (
              <>
                <h2 id="today-workout" className="text-2xl font-bold leading-tight">Tréning na teraz</h2>
                <Muted className="mt-1">Vyber miesto, partiu a čas. Aplikácia zloží tréning z cvikov, ktoré tam môžeš urobiť.</Muted>
              </>
            )}
            <Btn size="lg" className="mt-3 w-full" disabled={!suggestion || !suggestLoc || suggestBusy} onClick={() => void suggestNow()}>{suggestBusy ? 'Skladá sa…' : 'Navrhni mi tréning'}</Btn>
          </>
        )}
        <div className="mt-1 flex flex-wrap gap-x-2">
          <Btn variant="ghost" className="flex-1 whitespace-nowrap" onClick={() => nav('/generate')}>Vybrať ručne</Btn>
          {pelvisActive && <Btn variant="ghost" className="flex-1 whitespace-nowrap" disabled={!suggestLoc} onClick={correctiveNow}>Len korekčný blok</Btn>}
        </div>
        {suggestError && <Notice tone="danger">{suggestError}</Notice>}
      </section>
    )}
    </>
  )

  return (
    <Page title="Dnes" right={<span className="pr-2 text-sm text-muted">{fmtDate(now.toISOString())}</span>} board={lead}>
      {settings.welcomePending && (
        <Card>
          <CardTitle>Všetko je nastavené</CardTitle>
          <Muted>{settings.persistGranted ? 'Prehliadač chráni dáta aplikácie pred automatickým zmazaním.' : 'Prehliadač zatiaľ nepotvrdil, že dáta ochráni pred automatickým zmazaním. Po prvom tréningu ti aplikácia ukáže, ako ich ochrániť.'} Údaje z nastavenia kedykoľvek zmeníš v časti Viac.</Muted>
          <Btn size="sm" variant="secondary" className="mt-2" onClick={() => void setSetting('welcomePending', false)}>Rozumiem</Btn>
        </Card>
      )}
      <NutritionTodayCard n={nutrition} onAddMeal={() => setAddMeal(true)} onLogged={mealUndo.show} />
      {checkin.card && <div className="mt-6">{checkin.card}</div>}
      {/* the filled circle of this strip is a workout (on Strava the same strip shows logged food), so the title says which */}
      <Section title="Tréningy tento týždeň" right={<span className="text-sm text-muted"><b className="text-lg tabular-nums text-ink">{week.thisWeek}</b> {fromCount(planned)} {planned} tréningov</span>}>
        <WeekStrip cells={cells} words={WEEK_WORDS} />
        {/* the plan of this week only: no count of weeks in a row (PRODUCT.md: no streaks) */}
        {week.met && <p className="mt-2 text-sm font-medium text-ink">Týždeň splnený</p>}
        {pelvisActive && <Muted className="mt-1">Korekčný blok tento týždeň: {corrWeek}×</Muted>}
      </Section>
      {last && (
        <div className={`mt-6 pt-1 ${HAIRLINE}`}>
          <Disclosure heading label="Posledný tréning" value={`${fmtDate(last.startedAt)} · ${locations.find((l) => l.id === last.locationId)?.name ?? 'archivované miesto'}`}>
            {last.summary && (last.summary.totalVolumeKg ? (
              // the help button is 3rem high: the negative margin keeps the line where a plain line of text would be
              <div className="-my-2 flex items-center gap-1">
                <p className="tabular-nums">{last.summary.durationMin} min · objem {fmtNum(last.summary.totalVolumeKg)} kg</p>
                <VolumeHelp />
              </div>
            ) : <p className="tabular-nums">{last.summary.durationMin} min</p>)}
            {last.summary?.prs?.length ? <ul className="mt-1 text-sm">{last.summary.prs.slice(0, 3).map((p) => <li key={p} className="flex gap-1.5"><Icon name="star" solid className="mt-0.5 h-4 w-4" /><span>{p}</span></li>)}</ul> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {!activeSession && locations.some((l) => l.id === last.locationId) && (
                <Btn variant="secondary" className="flex-1 whitespace-nowrap" disabled={repeatBusy} onClick={() => void repeatLast()}>{repeatBusy ? 'Skladá sa…' : 'Zopakovať tréning'}</Btn>
              )}
              <Btn variant="ghost" className="flex-1" onClick={() => nav(`/history/${last.id}`)}>Detail</Btn>
            </div>
            {repeatError && <div className="mt-2"><Notice tone="danger">{repeatError}</Notice></div>}
          </Disclosure>
        </div>
      )}
      <Section title="Hmotnosť">
        <WeightQuickAdd />
        {nutrition.loading ? null : settings.hideWeight
          ? <Muted className="mt-2">{hiddenWeightText(settings.nutritionSafety?.edHistory ?? false)}</Muted>
          : <Muted className="mt-2">{lastWeight ? `Posledný zápis: ${fmtWeight(lastWeight.kg)} (${fmtDayMonth(lastWeight.date)})${weekAvg ? ` · priemer za ${rules.nutrition.trend.averageDays} dní: ${fmtAvgWeight(weekAvg.kg)}` : ''}` : 'Zatiaľ bez záznamu.'}</Muted>}
        {/* the trend belongs to the nutrition module, which is not offered under 18 or in pregnancy (design doc 13, section 6.3) */}
        {nutrition.gates.module !== 'under18' && nutrition.gates.module !== 'pregnancy' && <div className="mt-3"><RowList><ListRow label="Trend a história" onClick={() => nav('/hmotnost')} /></RowList></div>}
      </Section>
      {protect && steps.length > 0 && (
        <Card className="mt-6 ring-2 ring-warn-line">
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
      {nStates === 0 && byId.size > 0 && <Muted>Pri prvom použití každého cviku vyberáš váhu ty. Od ďalšieho tréningu ju aplikácia navrhne.</Muted>}
      <AddMealSheet open={addMeal} date={nutrition.today} onClose={() => setAddMeal(false)} onLogged={mealUndo.show} />
      {checkin.sheet}
      {/* an error stays in the page until it is closed; only the undo offer floats */}
      {mealUndo.error && <ErrorNotice text={mealUndo.error} onClose={mealUndo.clear} />}
      <UndoBar offer={mealUndo.offer} onDone={mealUndo.clear} errorInPage />
    </Page>
  )
}
