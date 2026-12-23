import { describe, expect, it } from 'vitest'
import { areaOf } from './area'

describe('areaOf', () => {
  it('counts a workout from its proposal to its summary as training', () => {
    expect(areaOf('/generate')).toBe('training')
    expect(areaOf('/workout/abc')).toBe('training')
    expect(areaOf('/summary/abc')).toBe('training')
  })
  it('counts the day of food, its setup and the weight as food', () => {
    expect(areaOf('/strava')).toBe('food')
    expect(areaOf('/strava/nastavenie')).toBe('food')
    expect(areaOf('/hmotnost')).toBe('food')
  })
  it('leaves Dnes, História and Viac without an area', () => {
    for (const p of ['/', '/history', '/history/abc', '/settings', '/settings/strava', '/settings/strava/jedla', '/exercises', '/exercises/abc']) expect(areaOf(p)).toBeNull()
  })
  it('does not take a path that only starts like an area path', () => {
    expect(areaOf('/stravax')).toBeNull()
    expect(areaOf('/generate/x')).toBeNull()
  })
})
