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
import { count, countEn, fmtDate, fmtNum, fromCount, todayStr, weekStart } from '../../core/text'
import { pluralEn, tr } from '../../core/i18n'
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
const WEEK_WORDS: WeekWords = tr({ done: 'tréning', open: 'bez tréningu', mark: 'korekčný blok' }, { done: 'workout', open: 'no workout', mark: 'corrective block' })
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
    setPersistMsg(granted
      ? tr('Hotovo, dáta sú chránené pred automatickým zmazaním.', 'Done, your data is protected from automatic deletion.')
      : tr('Prehliadač to zatiaľ nepovolil. Skús to znova po nainštalovaní aplikácie.', 'The browser has not allowed it yet. Try again after you install the app.'))
  }

  const steps: { title: string; text: string; action: ReactNode }[] = []
  if (protect && needInstall) steps.push({
    title: tr('Nainštaluj aplikáciu na plochu', 'Install the app on your home screen'),
    text: tr('V menu prehliadača zvoľ Inštalovať aplikáciu alebo Pridať na plochu. Nainštalovanej aplikácii prehliadač ľahšie povolí chrániť dáta pred automatickým zmazaním.', 'In the browser menu, choose Install app or Add to Home screen. The browser is more likely to let an installed app protect its data from automatic deletion.'),
    action: <Btn size="sm" variant="secondary" onClick={() => void requestPersist()}>{tr('Chrániť pred zmazaním', 'Protect from deletion')}</Btn>,
  })
  if (protect && backupDue) steps.push({
    title: tr('Urob si zálohu', 'Make a backup'),
    text: `${daysSinceBackup == null
      ? tr('Zálohu zatiaľ nemáš.', 'You do not have a backup yet.')
      : tr(`Posledná je stará ${count(Math.floor(daysSinceBackup), 'deň', 'dni', 'dní')}.`, `The last one is ${countEn(Math.floor(daysSinceBackup), 'day', 'days')} old.`)} ${tr('Súbor si ulož aj mimo telefónu.', 'Keep a copy of the file outside your phone too.')}`,
    action: <Btn size="sm" variant="secondary" onClick={() => nav('/settings/zaloha')}>{tr('Zálohovať dáta', 'Back up data')}</Btn>,
  })

  // what leads the screen sits on the dark top bar: the workout in progress, the one done today, or the next one
  const lead = (
    <>
    {activeSession && (
      <section aria-labelledby="today-workout">
        <h2 id="today-workout" className="text-2xl font-bold leading-tight">{tr('Rozpracovaný tréning', 'Workout in progress')}</h2>
        <Muted>{locations.find((l) => l.id === activeSession.locationId)?.name} · {tr('začatý', 'started')} {fmtDate(activeSession.startedAt)}</Muted>
        <Btn size="lg" className="mt-3 w-full" onClick={() => nav(`/workout/${activeSession.id}`)}>{tr('Pokračovať v tréningu', 'Continue workout')}</Btn>
        {stale && (
          <>
            <Muted className="mt-2">{tr(`Posledná séria bola pred viac ako ${STALE_HOURS} hodinami. Ak už necvičíš, ukonči tréning k času poslednej série, aby sedelo jeho trvanie.`, `The last set was more than ${countEn(STALE_HOURS, 'hour', 'hours')} ago. If you are no longer training, finish the workout at the time of the last set, so its duration is right.`)}</Muted>
            {closeArmed ? (
              // on the surface, so the well of "Ukončiť" reads as a button; the one coal fill of the screen stays on "Pokračovať v tréningu"
              <div className="mt-2 space-y-2 rounded-xl bg-surface p-3 ring-1 ring-line">
                {/* a workout that ends today can be continued until the end of the day (reopenSession in db/repo.ts) */}
                <p className="text-sm">{tr('Tréning sa uloží s časom poslednej série.', 'The workout is saved with the time of the last set.')} {lastSet && todayStr(new Date(lastSet)) === todayStr(now)
                  ? tr('Do konca dňa sa v ňom dá pokračovať z jeho detailu v Histórii.', 'Until the end of the day you can continue it from its detail in History.')
                  : tr('Vrátiť sa to nedá.', 'This cannot be undone.')}</p>
                <div className="flex gap-2">
                  <Btn variant="ghost" className="flex-1" onClick={() => setCloseArmed(false)}>{tr('Nechať', 'Keep')}</Btn>
                  <Btn variant="secondary" className="flex-1" onClick={async () => {
                    setCloseError(''); setCloseArmed(false)
                    try { await closeStaleSession(activeSession.id, { byId, rules, locations }) } catch (e) { setCloseError(errorText(e)) }
                  }}>{tr('Ukončiť', 'Finish')}</Btn>
                </div>
              </div>
            ) : (
              <Btn variant="secondary" className="mt-2 w-full" onClick={() => { if (!lastSet) nav(`/workout/${activeSession.id}`); else setCloseArmed(true) }}>{tr('Ukončiť k času poslednej série', 'Finish at the last set')}</Btn>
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
            <h2 id="today-workout" className="text-2xl font-bold leading-tight">{tr('Dnešný tréning je hotový', "Today's workout is done")}</h2>
            {/* the sets come once they are counted, so the line never says "0 sérií" while they load */}
            <p className="mt-1 text-lg font-semibold tabular-nums"><NoWrapParts text={[doneTodaySets != null ? tr(count(doneTodaySets, 'séria', 'série', 'sérií'), countEn(doneTodaySets, 'set', 'sets')) : '', doneToday.summary ? `${doneToday.summary.durationMin} min` : ''].filter(Boolean).join(' · ')} /></p>
            <Muted>{focusLabel(doneToday.focus)} · {locations.find((l) => l.id === doneToday.locationId)?.name ?? tr('archivované miesto', 'archived place')}</Muted>
            <div className="-mx-4 mt-3 border-y border-line"><ListRow label={tr('Súhrn tréningu', 'Workout summary')} onClick={() => nav(`/summary/${doneToday.id}`)} /></div>
            {/* another workout today stays possible, but it is not what the screen asks for: a secondary button, not the filled one */}
            <Btn variant="secondary" className="mt-3 w-full" disabled={!suggestion || !suggestLoc || suggestBusy} onClick={() => void suggestNow()}>{suggestBusy ? tr('Skladá sa…', 'Building…') : tr('Navrhnúť ďalší tréning', 'Suggest another workout')}</Btn>
          </>
        ) : (
          <>
            {suggestion && suggestLoc ? (
              <>
                <h2 id="today-workout" className="text-2xl font-bold leading-tight"><span className="sr-only">{tr('Tréning na teraz: ', 'Workout for now: ')}</span><NoWrapParts text={`${FOCUS_LABEL[suggestion.focus]} · ${suggestion.budgetMin ? `${suggestion.budgetMin} min` : tr('bez časového limitu', 'no time limit')}`} /></h2>
                <p className="mt-1 font-medium">{suggestLoc.name}</p>
                <Muted>{suggestion.reason}</Muted>
              </>
            ) : (
              <>
                <h2 id="today-workout" className="text-2xl font-bold leading-tight">{tr('Tréning na teraz', 'Workout for now')}</h2>
                <Muted className="mt-1">{tr('Vyber miesto, partiu a čas. Aplikácia zloží tréning z cvikov, ktoré tam môžeš urobiť.', 'Choose a place, focus and time. The app builds a workout from the exercises you can do there.')}</Muted>
              </>
            )}
            <Btn size="lg" className="mt-3 w-full" disabled={!suggestion || !suggestLoc || suggestBusy} onClick={() => void suggestNow()}>{suggestBusy ? tr('Skladá sa…', 'Building…') : tr('Navrhni mi tréning', 'Suggest a workout')}</Btn>
          </>
        )}
        <div className="mt-1 flex flex-wrap gap-x-2">
          <Btn variant="ghost" className="flex-1 whitespace-nowrap" onClick={() => nav('/generate')}>{tr('Vybrať ručne', 'Choose manually')}</Btn>
          {pelvisActive && <Btn variant="ghost" className="flex-1 whitespace-nowrap" disabled={!suggestLoc} onClick={correctiveNow}>{tr('Len korekčný blok', 'Corrective block only')}</Btn>}
        </div>
        {suggestError && <Notice tone="danger">{suggestError}</Notice>}
      </section>
    )}
    </>
  )

  return (
    <Page title={tr('Dnes', 'Today')} right={<span className="pr-2 text-sm text-muted">{fmtDate(now.toISOString())}</span>} board={lead}>
      {settings.welcomePending && (
        <Card>
          <CardTitle>{tr('Všetko je nastavené', 'Everything is set up')}</CardTitle>
          <Muted>{settings.persistGranted
            ? tr('Prehliadač chráni dáta aplikácie pred automatickým zmazaním.', "The browser protects the app's data from automatic deletion.")
            : tr('Prehliadač zatiaľ nepotvrdil, že dáta ochráni pred automatickým zmazaním. Po prvom tréningu ti aplikácia ukáže, ako ich ochrániť.', 'The browser has not yet confirmed that it will protect the data from automatic deletion. After your first workout the app shows you how to protect it.')} {tr('Údaje z nastavenia kedykoľvek zmeníš v časti Viac.', 'You can change your setup details at any time under More.')}</Muted>
          <Btn size="sm" variant="secondary" className="mt-2" onClick={() => void setSetting('welcomePending', false)}>{tr('Rozumiem', 'Got it')}</Btn>
        </Card>
      )}
      <NutritionTodayCard n={nutrition} onAddMeal={() => setAddMeal(true)} onLogged={mealUndo.show} />
      {checkin.card && <div className="mt-6">{checkin.card}</div>}
      {/* the filled circle of this strip is a workout (on Strava the same strip shows logged food), so the title says which */}
      <Section title={tr('Tréningy tento týždeň', 'Workouts this week')} right={<span className="text-sm text-muted"><b className="text-lg tabular-nums text-ink">{week.thisWeek}</b> {tr(fromCount(planned), 'of')} {planned} {tr('tréningov', pluralEn(planned, 'workout', 'workouts'))}</span>}>
        <WeekStrip cells={cells} words={WEEK_WORDS} />
        {/* the plan of this week only: no count of weeks in a row (PRODUCT.md: no streaks) */}
        {week.met && <p className="mt-2 text-sm font-medium text-ink">{tr('Týždeň splnený', 'Week complete')}</p>}
        {pelvisActive && <Muted className="mt-1">{tr('Korekčný blok tento týždeň:', 'Corrective block this week:')} {corrWeek}×</Muted>}
      </Section>
      {last && (
        <div className={`mt-6 pt-1 ${HAIRLINE}`}>
          <Disclosure heading label={tr('Posledný tréning', 'Last workout')} value={`${fmtDate(last.startedAt)} · ${locations.find((l) => l.id === last.locationId)?.name ?? tr('archivované miesto', 'archived place')}`}>
            {last.summary && (last.summary.totalVolumeKg ? (
              // the help button is 3rem high: the negative margin keeps the line where a plain line of text would be
              <div className="-my-2 flex items-center gap-1">
                <p className="tabular-nums">{last.summary.durationMin} min · {tr('objem', 'volume')} {fmtNum(last.summary.totalVolumeKg)} kg</p>
                <VolumeHelp />
              </div>
            ) : <p className="tabular-nums">{last.summary.durationMin} min</p>)}
            {last.summary?.prs?.length ? <ul className="mt-1 text-sm">{last.summary.prs.slice(0, 3).map((p) => <li key={p} className="flex gap-1.5"><Icon name="star" solid className="mt-0.5 h-4 w-4" /><span>{p}</span></li>)}</ul> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {!activeSession && locations.some((l) => l.id === last.locationId) && (
                <Btn variant="secondary" className="flex-1 whitespace-nowrap" disabled={repeatBusy} onClick={() => void repeatLast()}>{repeatBusy ? tr('Skladá sa…', 'Building…') : tr('Zopakovať tréning', 'Repeat workout')}</Btn>
              )}
              <Btn variant="ghost" className="flex-1" onClick={() => nav(`/history/${last.id}`)}>{tr('Detail', 'Details')}</Btn>
            </div>
            {repeatError && <div className="mt-2"><Notice tone="danger">{repeatError}</Notice></div>}
          </Disclosure>
        </div>
      )}
      <Section title={tr('Hmotnosť', 'Weight')}>
        <WeightQuickAdd />
        {nutrition.loading ? null : settings.hideWeight
          ? <Muted className="mt-2">{hiddenWeightText(settings.nutritionSafety?.edHistory ?? false)}</Muted>
          : <Muted className="mt-2">{lastWeight
              ? tr(
                `Posledný zápis: ${fmtWeight(lastWeight.kg)} (${fmtDayMonth(lastWeight.date)})${weekAvg ? ` · priemer za ${rules.nutrition.trend.averageDays} dní: ${fmtAvgWeight(weekAvg.kg)}` : ''}`,
                `Last weigh-in: ${fmtWeight(lastWeight.kg)} (${fmtDayMonth(lastWeight.date)})${weekAvg ? ` · ${rules.nutrition.trend.averageDays}-day average: ${fmtAvgWeight(weekAvg.kg)}` : ''}`)
              : tr('Zatiaľ bez záznamu.', 'No entry yet.')}</Muted>}
        {/* the trend belongs to the nutrition module, which is not offered under 18 or in pregnancy (design doc 13, section 6.3) */}
        {nutrition.gates.module !== 'under18' && nutrition.gates.module !== 'pregnancy' && <div className="mt-3"><RowList><ListRow label={tr('Trend a história', 'Trend and history')} onClick={() => nav('/hmotnost')} /></RowList></div>}
      </Section>
      {protect && steps.length > 0 && (
        <Card className="mt-6 ring-2 ring-warn-line">
          <CardTitle>{tr('Ochráň svoje dáta', 'Protect your data')}</CardTitle>
          <Muted>{tr('Tréningy sú uložené len v tomto telefóne. Keď vymažeš dáta prehliadača, zmiznú aj z aplikácie.', 'Your workouts are stored only on this phone. If you clear the browser data, they disappear from the app too.')}</Muted>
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
          <Btn variant="ghost" size="sm" className="mt-1" onClick={() => void setSetting('backupSnoozedUntil', new Date(Date.now() + SNOOZE_DAYS * 864e5).toISOString())}>{tr(`Pripomenúť o ${SNOOZE_DAYS} dni`, `Remind me in ${countEn(SNOOZE_DAYS, 'day', 'days')}`)}</Btn>
        </Card>
      )}
      {nStates === 0 && byId.size > 0 && <Muted>{tr('Pri prvom použití každého cviku vyberáš váhu ty. Od ďalšieho tréningu ju aplikácia navrhne.', 'The first time you do an exercise, you choose the weight. From the next workout the app suggests it.')}</Muted>}
      <AddMealSheet open={addMeal} date={nutrition.today} onClose={() => setAddMeal(false)} onLogged={mealUndo.show} />
      {checkin.sheet}
      {/* an error stays in the page until it is closed; only the undo offer floats */}
      {mealUndo.error && <ErrorNotice text={mealUndo.error} onClose={mealUndo.clear} />}
      <UndoBar offer={mealUndo.offer} onDone={mealUndo.clear} errorInPage />
    </Page>
  )
}
