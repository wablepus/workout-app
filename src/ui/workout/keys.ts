// localStorage keys shared by the workout screens. Kept out of parts.tsx: a module with components only keeps React fast refresh working.

/** The walkthrough of this workout was seen (in the preview or in the workout), so the "Pred začatím" card is not needed. */
export const walkedKey = (sessionId: string) => `walked:${sessionId}`

/** The general warm-up of this workout was marked done, so its card does not come back when the screen is opened again. */
export const warmKey = (sessionId: string) => `warm:${sessionId}`
