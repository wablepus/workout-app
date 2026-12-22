// Colour of a plate by its weight. The colours are the code of the International Weightlifting Federation for barbell discs
// (https://iwf.sport/weightlifting_/equipment/, the table of discs): 25 kg red, 20 kg blue, 15 kg yellow, 10 kg green,
// 5 kg white, and the same order for the small discs: 2,5 kg red, 2 kg blue, 1,5 kg yellow, 1 kg green, 0,5 kg white.
// A weight outside the code (e.g. 1,25 kg) has no colour of its own and is drawn as plain steel.
export type PlateColour = 'red' | 'blue' | 'yellow' | 'green' | 'white' | 'steel'

const CODE: readonly (readonly [number, PlateColour])[] = [
  [25, 'red'], [20, 'blue'], [15, 'yellow'], [10, 'green'], [5, 'white'],
  [2.5, 'red'], [2, 'blue'], [1.5, 'yellow'], [1, 'green'], [0.5, 'white'],
]

export function plateColour(kg: number): PlateColour {
  return CODE.find(([w]) => Math.abs(w - kg) < 1e-6)?.[1] ?? 'steel'
}

/**
 * The plates of one loaded bar from the left end to the right end: the lightest plate is the outermost one, the heaviest sits next
 * to the grip. `perSide` is heaviest first (platesPerSide in weights.ts).
 */
export function mirrored(perSide: readonly number[]): { left: number[]; right: number[] } {
  return { left: [...perSide].reverse(), right: [...perSide] }
}
