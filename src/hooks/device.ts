// Device: the screen stays on during a workout (Screen Wake Lock), sound and vibration at the end of a rest, online state.
// Limitations (R02): on a hidden page Chrome throttles timers and vibration does not work, so only an alert with the app open is reliable.
import { useEffect, useState } from 'react'

export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false
    const acquire = async () => {
      try { const l = await navigator.wakeLock.request('screen'); if (cancelled) void l.release(); else lock = l } catch { /* battery saver or hidden page */ }
    }
    void acquire()
    const onVis = () => { if (document.visibilityState === 'visible') void acquire() } // the lock must be requested again after returning
    document.addEventListener('visibilitychange', onVis)
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onVis); void lock?.release() }
  }, [enabled])
}

export function beep(ctx: AudioContext, times = 2): void {
  const t0 = ctx.currentTime
  for (let i = 0; i < times; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'sine'; o.frequency.value = 880
    g.gain.setValueAtTime(0.0001, t0 + i * 0.3)
    g.gain.exponentialRampToValueAtTime(0.4, t0 + i * 0.3 + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.3 + 0.2)
    o.connect(g).connect(ctx.destination)
    o.start(t0 + i * 0.3); o.stop(t0 + i * 0.3 + 0.22)
  }
}

export const vibrate = (pattern: number | number[]): void => { try { navigator.vibrate?.(pattern) } catch { /* not supported */ } }

/** Whether the browser reports a network connection (links such as the video search need it). */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return online
}
