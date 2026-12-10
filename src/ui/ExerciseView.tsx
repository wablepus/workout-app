// Detail cviku: technika po krokoch, časté chyby, svaly, obrázky, poznámka k zápästiu a panve, zdroje.
import { useState } from 'react'
import { useApp } from '../app/context'
import { MUSCLE_SK, PATTERN_SK, TIER_SK } from '../core/text'
import { wristActive } from '../core/generator'
import type { Exercise } from '../core/types'
import { Btn, Muted, Notice } from './kit'

export function ExerciseView({ ex, onOpen }: { ex: Exercise; onOpen?: (id: string) => void }) {
  const { settings, limitations, byId } = useApp()
  const [broken, setBroken] = useState<Record<string, boolean>>({})
  const wrist = wristActive(limitations)
  const restricted = ex.restrictions.find((r) => r.limitation === 'wrist_extension_load')
  const muscles = (m: string[]) => m.map((x) => MUSCLE_SK[x] ?? x).join(', ')
  const imgs = settings.showImages ? ex.media.images.filter((u) => !broken[u]).slice(0, 2) : []
  const link = (id: string | null, label: string) => {
    const e = id ? byId.get(id) : null
    return e ? <Btn size="sm" variant="secondary" onClick={() => onOpen?.(e.id)}>{label}: {e.nameSk}</Btn> : null
  }
  return (
    <div className="space-y-3">
      <div>
        <div className="text-lg font-bold">{ex.nameSk}</div>
        <div className="text-sm text-slate-500">{ex.nameEn}{ex.aliases.length ? ` · ${ex.aliases.slice(0, 3).join(', ')}` : ''}</div>
        <div className="mt-1 flex flex-wrap gap-1 text-xs">
          {[PATTERN_SK[ex.pattern] ?? ex.pattern, ex.mechanic === 'compound' ? 'viackĺbový' : 'izolovaný', TIER_SK[ex.tier], ex.unilateral ? 'jednostranný' : ''].filter(Boolean).map((t) => <span key={t} className="rounded-full bg-slate-200 px-2 py-0.5 dark:bg-slate-700">{t}</span>)}
        </div>
      </div>
      {wrist && (ex.wrist.note || restricted) && <Notice tone="warn"><b>Zápästie:</b> {ex.wrist.note ?? restricted?.note}{ex.wrist.palmsOnFloor ? ' Nikdy nie s dlaňami na rovnej podlahe.' : ''}</Notice>}
      {ex.pelvisNote && <Notice><b>Panva a trup:</b> {ex.pelvisNote}</Notice>}
      {imgs.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">
          {imgs.map((u) => <img key={u} src={u} alt={`${ex.nameSk}: ukážka`} loading="lazy" className="h-40 rounded-xl bg-slate-200 object-cover" onError={() => setBroken((b) => ({ ...b, [u]: true }))} />)}
        </div>
      )}
      <div className="text-sm"><b>Hlavné svaly:</b> {muscles(ex.primaryMuscles) || '-'}<br /><b>Pomocné:</b> {muscles(ex.secondaryMuscles) || '-'}</div>
      <section><h3 className="mb-1 font-semibold">Technika</h3><ol className="list-decimal space-y-1 pl-5">{ex.technique.map((s, i) => <li key={i}>{s}</li>)}</ol></section>
      {ex.commonMistakes.length > 0 && <section><h3 className="mb-1 font-semibold">Časté chyby</h3><ul className="list-disc space-y-1 pl-5">{ex.commonMistakes.map((s, i) => <li key={i}>{s}</li>)}</ul></section>}
      {ex.safety.length > 0 && <section><h3 className="mb-1 font-semibold">Bezpečnosť</h3><ul className="list-disc space-y-1 pl-5">{ex.safety.map((s, i) => <li key={i}>{s}</li>)}</ul></section>}
      {(ex.progression.easier || ex.progression.harder) && <div className="flex flex-wrap gap-2">{link(ex.progression.easier, 'Ľahší')}{link(ex.progression.harder, 'Ťažší')}</div>}
      {ex.media.video && <a className="inline-block text-sky-700 underline dark:text-sky-300" href={ex.media.video} target="_blank" rel="noreferrer">Nájsť video na YouTube</a>}
      <Muted>Pri bolesti cvik ukonči a obráť sa na fyzioterapeuta alebo lekára. Popisy sú všeobecné a nenahrádzajú odborné vedenie.</Muted>
      <details className="text-sm">
        <summary className="cursor-pointer text-slate-500">Zdroje</summary>
        <ul className="mt-1 space-y-1">{ex.sources.map((s, i) => <li key={i}><a className="text-sky-700 underline dark:text-sky-300" href={s.url} target="_blank" rel="noreferrer">{s.title}</a>{s.licence ? ` (${s.licence})` : ''}</li>)}</ul>
        {ex.media.images.length > 0 && <Muted className="mt-1">Obrázky: free-exercise-db, pôvod nie je overený, len odkazy.</Muted>}
      </details>
    </div>
  )
}
