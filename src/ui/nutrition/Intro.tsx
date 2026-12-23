// "Ako funguje strava": a short walkthrough over the whole screen, five cards with one idea each and a small preview of the real
// element (design doc 13, section 6.10). The texts are pure (introView.ts). Closing it in any way (Preskočiť, Rozumiem, the back
// gesture) marks the shown cards as seen.
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useApp } from '../../app/context'
import { markIntroSeen } from '../../db/targetRepo'
import { tr } from '../../core/i18n'
import type { IntroCardId } from '../../core/nutrition/intro'
import type { NutritionTarget } from '../../core/nutrition/types'
import { fromCount } from '../../core/text'
import { Btn, cx, Toggle, useBackClose, useEscape } from '../kit'
import { CheckinRowList } from './CheckinSheet'
import { MealRowText } from './DayView'
import { introCardCopy, introCheckinRows } from './introView'
import { SampleRow } from './rows'
import { energyProteinParts, INCOMPLETE_DAY, listValueText } from './texts'
import { GoalNumbers } from './TargetView'

/** Decorative chart: dots that jump around and a calm line through them. */
function MiniChart() {
  const dots = [62, 48, 70, 55, 44, 60, 50, 38, 52, 41, 47, 33]
  const trend = [60, 58, 59, 58, 56, 56, 55, 53, 53, 51, 50, 48]
  const x = (i: number) => 12 + i * 25
  return (
    <svg viewBox="0 0 300 100" className="block h-auto w-full" aria-hidden="true">
      {dots.map((v, i) => <circle key={i} cx={x(i)} cy={v} r="4" className="fill-muted " />)}
      <path d={trend.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${v}`).join(' ')} fill="none" className="stroke-ink " strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

const Preview = ({ children }: { children: ReactNode }) => (
  <div className="rounded-2xl bg-surface p-4 shadow-card ring-1 ring-card-edge">{children}</div>
)

export function NutritionIntro({ cards, target, onClose }: { cards: IntroCardId[]; target: NutritionTarget | null; onClose: () => void }) {
  const { settings, rules } = useApp()
  const [i, setI] = useState(0)
  const closed = useRef(false)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const close = () => {
    if (closed.current) return
    closed.current = true
    void markIntroSeen(cards)
    onClose()
  }
  useBackClose(true, close)
  useEscape(true, close) // like Sheet: only the overlay opened last reacts to Escape
  // focus moves into the dialog on open and back to where it was on close (as Sheet does)
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    dialog.current?.focus()
    return () => prev?.focus?.()
  }, [])
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o } }, [])

  const id = cards[Math.min(i, cards.length - 1)]
  if (!id) return null
  const last = i >= cards.length - 1
  const go = (d: number) => setI((x) => Math.min(cards.length - 1, Math.max(0, x + d)))
  const hide = settings.hideCalories
  const ctx = { hideCalories: hide, hideWeight: settings.hideWeight, edHistory: settings.nutritionSafety?.edHistory ?? false, mode: settings.nutritionMode, target, rules: rules.nutrition }
  const copy = introCardCopy(id, ctx)

  let preview: ReactNode = null
  if (id === 'goal') preview = target ? <Preview><GoalNumbers target={target} hideCalories={hide} /></Preview> : null
  else if (id === 'log') {
    const search = settings.nutritionMode === 'full'
    preview = (
      <Preview>
        <div className="divide-y divide-line">
          <SampleRow title={tr('Raňajky: vločky s tvarohom', 'Breakfast: oats with quark')} sub={tr('moje jedlo', 'my meal')} value={listValueText({ kcal: 720, protein: 44 }, hide)} />
          {search && <SampleRow title={tr('Ovsené vločky', 'Rolled oats')} sub="80 g" value={listValueText({ kcal: 300, protein: 10.6 }, hide)} />}
          <SampleRow title={tr('Obed v jedálni', 'Canteen lunch')} sub={tr('rýchly odhad', 'quick estimate')} value={listValueText({ kcal: 650, protein: 35 }, hide)} />
        </div>
        {/* the real switch of the day view, only to look at (inert: no tap, not read twice) */}
        <div inert aria-hidden="true" className="mt-2 border-t border-line pt-1">
          <Toggle label={INCOMPLETE_DAY.label} hint={INCOMPLETE_DAY.hint} checked onChange={() => undefined} />
        </div>
      </Preview>
    )
  } else if (id === 'weight') preview = <Preview><MiniChart /></Preview>
  else if (id === 'checkin') {
    // a sample of the sheet (a sample profile), only to look at: no kcal with hidden calories, no kg with hidden weight
    preview = (
      <Preview>
        <div inert aria-hidden="true" className="space-y-3">
          <CheckinRowList rows={introCheckinRows(ctx)} />
          <div className="space-y-2">
            {(copy.buttons ?? []).map((b, k) => <Btn key={b} variant={k === 0 ? 'primary' : 'secondary'} className="w-full">{b}</Btn>)}
          </div>
        </div>
      </Preview>
    )
  } else {
    // a meal row as on the day, with its label (only to look at)
    preview = (
      <Preview>
        <div className="py-1">
          <MealRowText time="19:40" name={tr('Večera', 'Dinner')} training="post" items={tr('Kuracie prsia 200 g · Ryža 250 g', 'Chicken breast 200 g · Rice 250 g')} values={energyProteinParts({ kcal: 650, protein: 42 }, hide)} />
        </div>
      </Preview>
    )
  }

  return (
    <div ref={dialog} tabIndex={-1} className="fixed inset-0 z-50 flex flex-col bg-ground outline-none" role="dialog" aria-modal="true" aria-labelledby="nutrition-intro-title">
      <header className="mx-auto w-full max-w-xl px-4 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 font-semibold">{tr('Ako funguje strava', 'How Food works')}</span>
          <Btn variant="ghost" size="sm" onClick={close}>{tr('Preskočiť', 'Skip')}</Btn>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col overflow-y-auto px-4 py-4"
        onTouchStart={(ev) => { const p = ev.touches[0]; touch.current = { x: p.clientX, y: p.clientY } }}
        onTouchEnd={(ev) => {
          const s = touch.current; touch.current = null
          if (!s) return
          const p = ev.changedTouches[0], dx = p.clientX - s.x, dy = p.clientY - s.y
          if (Math.abs(dx) > 60 && Math.abs(dy) < 50) go(dx < 0 ? 1 : -1) // horizontal swipe
        }}>
        {/* my-auto centres the card and still lets a tall card (large text) scroll from its top */}
        <div key={id} className="my-auto space-y-4" aria-live="polite">
          {preview}
          <h2 id="nutrition-intro-title" className="text-2xl font-bold leading-tight">{copy.title}</h2>
          <p className="text-lg leading-relaxed">{copy.text}</p>
        </div>
      </div>
      <footer className="border-t border-line bg-surface/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
        {cards.length > 1 && (
          <div className="mb-3 flex justify-center gap-2" role="img" aria-label={tr(`Karta ${i + 1} ${fromCount(cards.length)} ${cards.length}`, `Card ${i + 1} of ${cards.length}`)}>
            {cards.map((c, k) => <span key={c} className={cx('h-2.5 w-2.5 rounded-full', k === i ? 'bg-coal' : 'bg-well-press')} />)}
          </div>
        )}
        <div className="mx-auto flex max-w-xl gap-2">
          {cards.length > 1 && <Btn size="lg" variant="secondary" disabled={i === 0} onClick={() => go(-1)}>{tr('Späť', 'Back')}</Btn>}
          {last ? <Btn size="lg" className="flex-1" onClick={close}>{tr('Rozumiem', 'Got it')}</Btn> : <Btn size="lg" className="flex-1" onClick={() => go(1)}>{tr('Ďalej', 'Next')}</Btn>}
        </div>
      </footer>
    </div>
  )
}
