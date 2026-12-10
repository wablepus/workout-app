// Zariadenie: displej nezhasne počas tréningu (Screen Wake Lock), zvuk a vibrácia na konci prestávky.
// Obmedzenia (R02): na skrytej stránke Chrome časovače spomaľuje a vibrácia nefunguje, preto je spoľahlivé len upozornenie pri otvorenej aplikácii.
import { useEffect } from 'react'

export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false
    const acquire = async () => {
      try { const l = await navigator.wakeLock.request('screen'); if (cancelled) void l.release(); else lock = l } catch { /* šetrič batérie alebo skrytá stránka */ }
    }
    void acquire()
    const onVis = () => { if (document.visibilityState === 'visible') void acquire() } // po návrate treba zámok vyžiadať znova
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

export const vibrate = (pattern: number | number[]): void => { try { navigator.vibrate?.(pattern) } catch { /* nepodporované */ } }
