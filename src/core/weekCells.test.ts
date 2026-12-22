import { describe, expect, it } from 'vitest'
import { weekCells } from './weekCells'

const base = { monday: '2026-12-21', today: '2026-12-22', words: { done: 'tréning', open: 'bez tréningu', mark: 'korekčný blok' } }

describe('the cells of the shared week strip', () => {
  it('Monday to Sunday with the date, today and the future, across the end of a month', () => {
    const cells = weekCells({ ...base, done: new Set() })
    expect(cells.map((c) => c.weekday)).toEqual(['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'])
    expect(cells.map((c) => c.day)).toEqual([21, 22, 23, 24, 25, 26, 27])
    expect(cells.map((c) => c.state)).toEqual(['open', 'open', 'future', 'future', 'future', 'future', 'future'])
    expect(cells.filter((c) => c.today).map((c) => c.date)).toEqual(['2026-12-22'])
    expect(weekCells({ ...base, monday: '2026-12-28', done: new Set() }).map((c) => c.day)).toEqual([28, 29, 30, 31, 1, 2, 3])
  })
  it('a done day is filled, the second fact is a mark and never fills the day', () => {
    const cells = weekCells({ ...base, done: new Set(['2026-12-22']), marked: new Set(['2026-12-21']) })
    expect(cells.slice(0, 2).map((c) => [c.state, c.marked])).toEqual([['open', true], ['done', false]])
  })
  it('names every day in words, with the same sentence for any pair of facts', () => {
    const cells = weekCells({ ...base, done: new Set(['2026-12-22']), marked: new Set(['2026-12-21', '2026-12-22']) })
    expect(cells[0].label).toBe('pondelok 21. 12.: bez tréningu, korekčný blok')
    expect(cells[1].label).toBe('utorok 22. 12. (dnes): tréning, korekčný blok')
    expect(cells[2].label).toBe('streda 23. 12.: budúci deň')
    const food = weekCells({ ...base, words: { done: 'zapísané jedlo', open: 'nič nezapísané', mark: 'tréning' }, done: new Set(['2026-12-21']), marked: new Set(['2026-12-21']) })
    expect(food[0].label).toBe('pondelok 21. 12.: zapísané jedlo, tréning')
    expect(food[1].label).toBe('utorok 22. 12. (dnes): nič nezapísané')
  })
})
