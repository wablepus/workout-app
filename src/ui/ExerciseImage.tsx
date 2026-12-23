// Exercise images: a large picture with the start and end positions alternating, a small thumbnail and a full-screen viewer.
// Images are links to free-exercise-db; the service worker caches them (CacheFirst), prefetchImages makes them available offline in advance.
// The photos keep their own colours everywhere (the user's decision): the Load Rule of DESIGN.md is about the interface, a photo is content.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../app/context'
import { wristOverlay } from '../core/generator'
import { tr } from '../core/i18n'
import { exName } from '../core/text'
import type { Exercise } from '../core/types'
import { useOnline } from '../hooks/device'
import { cx, useBackClose, useEscape, useModalLayer } from './kit'
import { Icon } from './icons'

const FRAME_MS = 1200
const FRAME_LABEL = tr(['Začiatok', 'Koniec'], ['Start', 'End'])

/**
 * Downloads the images of the given exercises in the background (the service worker stores them for offline use).
 * Resolves with how many of them loaded (from the network or the cache); offline nothing is requested.
 */
export function prefetchImages(exercises: (Exercise | undefined)[]): Promise<{ loaded: number; total: number }> {
  const urls = [...new Set(exercises.flatMap((ex) => ex?.media.images.slice(0, 2) ?? []))]
  if (typeof navigator !== 'undefined' && !navigator.onLine) return Promise.resolve({ loaded: 0, total: urls.length })
  return Promise.all(urls.map((url) => new Promise<boolean>((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous' // same request mode as the <img> elements, so the cached response is reused
    img.onload = () => resolve(true)
    img.onerror = () => resolve(false)
    img.src = url
  }))).then((r) => ({ loaded: r.filter(Boolean).length, total: urls.length }))
}

/** "Nájsť video" ("Find a video") style link: secondary (not a second primary button), marked when there is no connection. */
function VideoLink({ href, big }: { href: string; big?: boolean }) {
  const online = useOnline()
  return (
    <a href={href} target="_blank" rel="noreferrer" aria-disabled={!online || undefined}
      className={big ? 'inline-flex min-h-12 items-center gap-2 rounded-xl bg-well px-4 font-semibold text-ink active:bg-well-press' : 'inline-flex min-h-12 shrink-0 items-center gap-1.5 text-ink underline decoration-edge decoration-1 underline-offset-4'}>
      <Icon name="play" solid className="h-4 w-4" />{big ? tr('Nájsť video', 'Find a video') : tr('Video', 'Video')}{online ? '' : tr(' (potrebuje internet)', ' (needs internet)')}
    </a>
  )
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
        <img key={u} src={u} alt={i === frame ? `${exName(ex)}: ${FRAME_LABEL[i]?.toLowerCase() ?? tr('ukážka', 'preview')}` : ''} aria-hidden={i !== frame} crossOrigin="anonymous" decoding="async"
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

/**
 * Large image (full width, 3:2; `compact` caps the height so controls below stay on screen). Tap opens the full-screen
 * viewer, which shows the photo in colour. Without an image it offers a video search.
 */
export function ExerciseHero({ ex, className, compact }: { ex: Exercise; className?: string; compact?: boolean }) {
  const { limitations } = useApp()
  const { urls, off, markBroken } = useImages(ex)
  const [open, setOpen] = useState(false)
  const [frame, setFrame] = useFrame(urls.length, open)
  const reduced = useReducedMotion()
  // the picture shows the usual way; when the wrist limitation changes it, say so on the picture itself (safety, not small print)
  const overlay = wristOverlay(ex, limitations)
  const overlayBox = overlay ? <span className="flex gap-1.5 rounded-lg bg-warn-solid px-2 py-1 text-left text-sm font-semibold leading-snug text-on-warn"><Icon name="alert" className="mt-0.5 h-4 w-4" />{overlay}</span> : null

  if (!urls.length) {
    return (
      <div className={cx('flex aspect-[3/2] w-full flex-col items-center justify-center gap-3 rounded-xl bg-well p-2 text-muted', compact && 'max-h-40', className)}>
        {overlayBox}
        <DumbbellIcon className="h-10 w-10" />
        <span className="text-sm">{off ? tr('Obrázky sú vypnuté v nastaveniach.', 'Pictures are turned off in Settings.') : tr('Obrázok k tomuto cviku nie je.', 'There is no picture for this exercise.')}</span>
        {ex.media.video && <VideoLink href={ex.media.video} big />}
      </div>
    )
  }
  return (
    <figure className={className}>
      {/* dark background in the dark theme: no white bars next to portrait pictures */}
      <button type="button" className={cx('relative block aspect-[3/2] w-full overflow-hidden rounded-xl bg-surface ring-1 ring-line', compact && 'max-h-40')} onClick={() => setOpen(true)} aria-label={tr(`${ex.nameSk}: zväčšiť obrázok`, `${exName(ex)}: enlarge the picture`)}>
        <Frames ex={ex} urls={urls} frame={frame} markBroken={markBroken} fit="contain" />
        {overlayBox && <span className="absolute inset-x-2 top-2">{overlayBox}</span>}
        {urls.length > 1 && <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white">{FRAME_LABEL[frame]}</span>}
        <span className="absolute bottom-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white"><Icon name="expand" className="h-4 w-4" /></span>
      </button>
      {urls.length > 1 && reduced && (
        <div className="mt-2 flex gap-2">{urls.map((u, i) => <button key={u} type="button" aria-pressed={i === frame} className={cx('min-h-12 flex-1 rounded-xl text-sm font-medium ring-1', i === frame ? 'bg-coal text-on-coal ring-coal' : 'ring-edge')} onClick={() => setFrame(i)}>{FRAME_LABEL[i]}</button>)}</div>
      )}
      {ex.media.video && (
        <figcaption className="mt-1 flex justify-end text-sm">
          <VideoLink href={ex.media.video} />
        </figcaption>
      )}
      {open && <ImageViewer ex={ex} urls={urls} start={frame} onClose={() => setOpen(false)} />}
    </figure>
  )
}

/**
 * Small thumbnail (first frame). One square frame and a centred crop for every photo: the picture lies over the frame
 * (absolute), so its own proportions never move the crop. The icon on the neutral ground shows while it loads and when it fails.
 */
export function ExerciseThumb({ ex, size = 'md', onClick }: { ex: Exercise; size?: 'sm' | 'md'; onClick?: () => void }) {
  const { urls, markBroken } = useImages(ex)
  const box = size === 'sm' ? 'h-14 w-14' : 'h-[72px] w-[72px]'
  const inner = (
    <>
      <DumbbellIcon className="h-7 w-7 text-muted" />
      {urls.length > 0 && <img src={urls[0]} alt="" crossOrigin="anonymous" decoding="async" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-center" onError={() => markBroken(urls[0])} />}
    </>
  )
  const cls = cx(box, 'relative grid shrink-0 place-items-center overflow-hidden rounded-lg bg-well ring-1 ring-line')
  return onClick ? <button type="button" className={cls} onClick={onClick} aria-label={tr(`${ex.nameSk}: ukážka`, `${exName(ex)}: preview`)}>{inner}</button> : <span className={cls}>{inner}</span>
}

/**
 * Full-screen viewer, the one place where the photo is shown in colour: frames side by side via buttons. It closes with "Zavrieť",
 * Escape and the back gesture. Rendered at the end of the body with the rest of the page inert, so keyboard focus and a screen
 * reader stay inside it; on close the focus returns to the picture that opened it.
 */
export function ImageViewer({ ex, urls, start = 0, onClose }: { ex: Exercise; urls: string[]; start?: number; onClose: () => void }) {
  const { limitations } = useApp()
  const overlay = wristOverlay(ex, limitations)
  const [frame, setFrame] = useState(start)
  const root = useRef<HTMLDivElement>(null)
  // read on the first render, before the page goes inert and the control that opened the viewer loses the focus
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement as HTMLElement | null))
  useBackClose(true, onClose)
  useEscape(true, onClose)
  // before the focus effect below: on close the page is switched back on first, then the focus returns to the opener
  useModalLayer(root, true)
  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden' // the page behind does not scroll
    root.current?.focus()
    return () => { document.body.style.overflow = overflow; opener?.focus?.() }
  }, [opener])
  // the viewer is black in both themes, so its colours are fixed and the focus ring is white
  return createPortal(
    <div ref={root} tabIndex={-1} className="fixed inset-0 z-[60] flex flex-col bg-black text-white outline-none [--focus:#ffffff]" role="dialog" aria-modal="true" aria-label={tr(`${ex.nameSk}: obrázok`, `${exName(ex)}: picture`)}>
      <div className="flex items-center justify-between gap-2 p-3">
        <span className="min-w-0 break-words font-semibold">{exName(ex)}</span>
        <button type="button" className="min-h-12 shrink-0 rounded-xl px-4 font-semibold underline decoration-1 underline-offset-4 active:bg-white/10" onClick={onClose}>{tr('Zavrieť', 'Close')}</button>
      </div>
      <button type="button" className="relative flex-1 focus-visible:-outline-offset-2" onClick={() => setFrame((f) => (f + 1) % urls.length)} aria-label={tr('Ďalší obrázok', 'Next picture')}>
        <img src={urls[frame]} alt={`${exName(ex)}: ${FRAME_LABEL[frame]?.toLowerCase() ?? tr('ukážka', 'preview')}`} crossOrigin="anonymous" className="absolute inset-0 h-full w-full object-contain" />
        {overlay && <span className="absolute inset-x-3 top-3 flex gap-2 rounded-lg bg-warn-solid px-3 py-2 text-left text-base font-semibold text-on-warn"><Icon name="alert" className="mt-0.5 h-5 w-5" />{overlay}</span>}
      </button>
      {urls.length > 1 && (
        <div className="flex gap-2 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {urls.map((u, i) => <button key={u} type="button" aria-pressed={i === frame} className={cx('min-h-12 flex-1 rounded-xl font-semibold', i === frame ? 'bg-white text-black' : 'bg-white/15 text-white')} onClick={() => setFrame(i)}>{FRAME_LABEL[i]}</button>)}
        </div>
      )}
    </div>,
    document.body,
  )
}
