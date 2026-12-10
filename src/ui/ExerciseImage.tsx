// Exercise images: a large picture with the start and end positions alternating, a small thumbnail and a full-screen viewer.
// Images are links to free-exercise-db; the service worker caches them (CacheFirst), prefetchImages makes them available offline in advance.
import { useEffect, useState } from 'react'
import { useApp } from '../app/context'
import { wristNote } from '../core/generator'
import type { Exercise } from '../core/types'
import { cx, useBackClose } from './kit'

const FRAME_MS = 1200
const FRAME_LABEL = ['Začiatok', 'Koniec']

/** Downloads the images of the given exercises in the background (the service worker stores them for offline use). */
export function prefetchImages(exercises: (Exercise | undefined)[]): void {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return
  for (const ex of exercises) for (const url of ex?.media.images.slice(0, 2) ?? []) {
    const img = new Image()
    img.crossOrigin = 'anonymous' // same request mode as the <img> elements, so the cached response is reused
    img.src = url
  }
}

function useReducedMotion(): boolean {
  const [r, setR] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)')
    const f = () => setR(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return r
}

/** Images that can be shown: respects the setting and drops links that failed to load. */
function useImages(ex: Exercise): { urls: string[]; off: boolean; markBroken: (u: string) => void } {
  const { settings } = useApp()
  const [broken, setBroken] = useState<string[]>([])
  const urls = settings.showImages ? ex.media.images.filter((u) => !broken.includes(u)).slice(0, 2) : []
  return { urls, off: !settings.showImages, markBroken: (u) => setBroken((b) => (b.includes(u) ? b : [...b, u])) }
}

/** Alternates between the frames (start and end position) unless the user prefers reduced motion. */
function useFrame(count: number, paused: boolean): [number, (i: number) => void] {
  const reduced = useReducedMotion()
  const [frame, setFrame] = useState(0)
  useEffect(() => {
    if (count < 2 || reduced || paused) return
    const t = setInterval(() => setFrame((f) => (f + 1) % count), FRAME_MS)
    return () => clearInterval(t)
  }, [count, reduced, paused])
  return [Math.min(frame, Math.max(0, count - 1)), setFrame]
}

function Frames({ ex, urls, frame, markBroken, fit }: { ex: Exercise; urls: string[]; frame: number; markBroken: (u: string) => void; fit: 'contain' | 'cover' }) {
  return (
    <>
      {urls.map((u, i) => (
        <img key={u} src={u} alt={i === frame ? `${ex.nameSk}: ${FRAME_LABEL[i]?.toLowerCase() ?? 'ukážka'}` : ''} aria-hidden={i !== frame} crossOrigin="anonymous" decoding="async"
          className={cx('absolute inset-0 h-full w-full transition-opacity duration-300', fit === 'contain' ? 'object-contain' : 'object-cover', i === frame ? 'opacity-100' : 'opacity-0')}
          onError={() => markBroken(u)} />
      ))}
    </>
  )
}

function DumbbellIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className={className} aria-hidden="true">
      <path d="M6 7v10M3.5 9v6M18 7v10M20.5 9v6M6 12h12" />
    </svg>
  )
}

/** Large image (full width, 3:2). Tap opens the full-screen viewer. Without an image it offers a video search. */
export function ExerciseHero({ ex, className }: { ex: Exercise; className?: string }) {
  const { limitations } = useApp()
  const { urls, off, markBroken } = useImages(ex)
  const [open, setOpen] = useState(false)
  const [frame, setFrame] = useFrame(urls.length, open)
  const reduced = useReducedMotion()
  const baseVariantNote = ex.wrist.palmsOnFloor && wristNote(ex, limitations)

  if (!urls.length) {
    return (
      <div className={cx('flex aspect-[3/2] w-full flex-col items-center justify-center gap-3 rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400', className)}>
        <DumbbellIcon className="h-10 w-10" />
        <span className="text-sm">{off ? 'Obrázky sú vypnuté v nastaveniach.' : 'Obrázok k tomuto cviku nie je.'}</span>
        {ex.media.video && <a className="inline-flex min-h-12 items-center rounded-xl bg-sky-600 px-4 font-semibold text-white active:bg-sky-700" href={ex.media.video} target="_blank" rel="noreferrer">▶ Nájsť video</a>}
      </div>
    )
  }
  return (
    <figure className={className}>
      <button type="button" className="relative block aspect-[3/2] w-full overflow-hidden rounded-xl bg-white ring-1 ring-slate-200 dark:ring-slate-800" onClick={() => setOpen(true)} aria-label={`${ex.nameSk}: zväčšiť obrázok`}>
        <Frames ex={ex} urls={urls} frame={frame} markBroken={markBroken} fit="contain" />
        {urls.length > 1 && <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white">{FRAME_LABEL[frame]}</span>}
        <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">⤢</span>
      </button>
      {urls.length > 1 && reduced && (
        <div className="mt-2 flex gap-2">{urls.map((u, i) => <button key={u} type="button" aria-pressed={i === frame} className={cx('min-h-12 flex-1 rounded-xl text-sm font-medium ring-1', i === frame ? 'bg-sky-600 text-white ring-sky-600' : 'ring-slate-300 dark:ring-slate-700')} onClick={() => setFrame(i)}>{FRAME_LABEL[i]}</button>)}</div>
      )}
      {(baseVariantNote || ex.media.video) && (
        <figcaption className="mt-1 flex items-start justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{baseVariantNote ? 'Obrázok ukazuje základný variant. Rob ho podľa poznámky k zápästiu.' : ''}</span>
          {ex.media.video && <a className="shrink-0 py-1 text-sky-700 underline dark:text-sky-300" href={ex.media.video} target="_blank" rel="noreferrer">▶ Video</a>}
        </figcaption>
      )}
      {open && <ImageViewer ex={ex} urls={urls} start={frame} onClose={() => setOpen(false)} />}
    </figure>
  )
}

/** Small square thumbnail (first frame). */
export function ExerciseThumb({ ex, size = 'md', onClick }: { ex: Exercise; size?: 'sm' | 'md'; onClick?: () => void }) {
  const { urls, markBroken } = useImages(ex)
  const box = size === 'sm' ? 'h-14 w-14' : 'h-[72px] w-[72px]'
  const inner = urls.length
    ? <img src={urls[0]} alt="" crossOrigin="anonymous" decoding="async" loading="lazy" className="h-full w-full object-cover" onError={() => markBroken(urls[0])} />
    : <DumbbellIcon className="h-7 w-7 text-slate-400" />
  const cls = cx(box, 'grid shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700')
  return onClick ? <button type="button" className={cls} onClick={onClick} aria-label={`${ex.nameSk}: ukážka`}>{inner}</button> : <div className={cls}>{inner}</div>
}

/** Full-screen viewer: frames side by side via buttons, closes with the back gesture too. */
export function ImageViewer({ ex, urls, start = 0, onClose }: { ex: Exercise; urls: string[]; start?: number; onClose: () => void }) {
  const [frame, setFrame] = useState(start)
  useBackClose(true, onClose)
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o } }, [])
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={`${ex.nameSk}: obrázok`}>
      <div className="flex items-center justify-between gap-2 p-3">
        <span className="min-w-0 truncate font-semibold">{ex.nameSk}</span>
        <button type="button" className="min-h-12 rounded-xl px-4 font-semibold active:bg-white/10" onClick={onClose}>Zavrieť</button>
      </div>
      <button type="button" className="relative flex-1" onClick={() => setFrame((f) => (f + 1) % urls.length)} aria-label="Ďalší obrázok">
        <img src={urls[frame]} alt={`${ex.nameSk}: ${FRAME_LABEL[frame]?.toLowerCase() ?? 'ukážka'}`} crossOrigin="anonymous" className="absolute inset-0 h-full w-full object-contain" />
      </button>
      {urls.length > 1 && (
        <div className="flex gap-2 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {urls.map((u, i) => <button key={u} type="button" aria-pressed={i === frame} className={cx('min-h-12 flex-1 rounded-xl font-semibold', i === frame ? 'bg-white text-black' : 'bg-white/15')} onClick={() => setFrame(i)}>{FRAME_LABEL[i]}</button>)}
        </div>
      )}
    </div>
  )
}
