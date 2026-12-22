import { describe, expect, it } from 'vitest'
import { mirrored, plateColour } from './plates'

describe('plate colours (IWF code)', () => {
  it('large discs: 25 red, 20 blue, 15 yellow, 10 green, 5 white', () => {
    expect([25, 20, 15, 10, 5].map(plateColour)).toEqual(['red', 'blue', 'yellow', 'green', 'white'])
  })
  it('small discs repeat the order: 2,5 red, 2 blue, 1,5 yellow, 1 green, 0,5 white', () => {
    expect([2.5, 2, 1.5, 1, 0.5].map(plateColour)).toEqual(['red', 'blue', 'yellow', 'green', 'white'])
  })
  it('a weight outside the code is plain steel', () => {
    expect([1.25, 3, 7.5, 12.5].map(plateColour)).toEqual(['steel', 'steel', 'steel', 'steel'])
  })
})

describe('plates of a loaded bar from end to end', () => {
  it('the heaviest plate sits next to the grip on both sides', () => {
    expect(mirrored([2.5, 2.5, 1.25])).toEqual({ left: [1.25, 2.5, 2.5], right: [2.5, 2.5, 1.25] })
  })
  it('the bare handle has no plates', () => {
    expect(mirrored([])).toEqual({ left: [], right: [] })
  })
})
