// Unified food view: conversion of the built-in and custom records, snapshots, amount texts and search.
import { describe, expect, it } from 'vitest'
import { amountText, fromBuiltIn, fromCustom, itemFromEntry, labelHasAmount, portionText, QUICK_NAME, refKey, scaleAmount, scaleSnapshot, searchFoods, snapshotOf, STATE_LABEL, type BuiltInFood, type FoodItem } from './foods'
import type { CustomFood } from './types'

const rice: BuiltInFood = { id: 'ryza', nameSk: 'Ryža biela, varená', category: 'prilohy-strukoviny', state: 'cooked', aliasesSk: ['ryza varena'], per100: 'g', per100g: { kcal: 130, protein: 2.69, carbs: 28.17, fat: 0.28, fiber: 0.4 }, portions: [{ labelSk: '1 šálka', grams: 158 }] }

describe('fromBuiltIn', () => {
  it('usda carbs include fibre, so the fibre is subtracted', () => {
    const r = fromBuiltIn(rice, 'usda')
    expect(r.ref).toEqual({ source: 'usda', id: 'ryza' })
    expect(r.unit).toBe('g')
    expect(r.per100.carbs).toBeCloseTo(27.77, 5)
    expect(r.portions).toEqual([{ label: '1 šálka', grams: 158 }])
    expect(r.aliases).toEqual(['ryza varena'])
  })
  it('off carbs already exclude fibre and stay unchanged', () => {
    expect(fromBuiltIn(rice, 'off').per100.carbs).toBeCloseTo(28.17, 5)
  })
  it('unit comes from per100 and an unknown fibre stays null', () => {
    expect(fromBuiltIn({ ...rice, per100: 'ml', per100g: { ...rice.per100g, fiber: null } }, 'off')).toMatchObject({ unit: 'ml', per100: { fiber: null } })
  })
  it('usda carbs are not reduced when the fibre is unknown and never go below zero', () => {
    expect(fromBuiltIn({ ...rice, per100g: { ...rice.per100g, fiber: null } }, 'usda').per100.carbs).toBe(28.17)
    expect(fromBuiltIn({ ...rice, per100g: { ...rice.per100g, carbs: 1, fiber: 3 } }, 'usda').per100.carbs).toBe(0)
  })
  it('a record without portions gives an empty list', () => {
    expect(fromBuiltIn({ ...rice, portions: [] }, 'usda').portions).toEqual([])
  })
})

describe('QUICK_NAME', () => {
  it('is the name of a quick estimate logged without a name', () => {
    expect(QUICK_NAME).toBe('Rýchly odhad')
  })
})

describe('fromCustom', () => {
  const c: CustomFood = { id: 'c1', origin: 'custom', nameSk: 'Môj jogurt', per100g: { kcal: 60, protein: 10, carbs: 4, fat: 0.4 }, portions: [{ labelSk: '1 pohár', grams: 150 }], favorite: false, updatedAt: '2026-12-20T10:00:00.000Z' }
  it('takes over the values and portions, the source is custom, the unit is g', () => {
    const f = fromCustom(c)
    expect(f.ref).toEqual({ source: 'custom', id: 'c1' })
    expect(f.name).toBe('Môj jogurt')
    expect(f.unit).toBe('g')
    expect(f.per100).toEqual({ kcal: 60, protein: 10, carbs: 4, fat: 0.4, fiber: null })
    expect(f.portions).toEqual([{ label: '1 pohár', grams: 150 }])
  })
  it('keeps a known fibre', () => {
    expect(fromCustom({ ...c, per100g: { ...c.per100g, fiber: 2 } }).per100.fiber).toBe(2)
  })
})

describe('snapshotOf', () => {
  const r = fromBuiltIn(rice, 'usda')
  it('scales the values per 100 and rounds kcal to whole numbers and the rest to one decimal', () => {
    expect(snapshotOf(r, 250)).toEqual({ name: 'Ryža biela, varená', kcal: 325, protein: 6.7, carbs: 69.4, fat: 0.7, fiber: 1 })
  })
  it('omits unknown (null) values instead of writing zero', () => {
    expect(snapshotOf(fromBuiltIn({ ...rice, per100g: { ...rice.per100g, carbs: null, fiber: null } }, 'off'), 100)).toEqual({ name: 'Ryža biela, varená', kcal: 130, protein: 2.7, fat: 0.3 })
  })
})

describe('amountText', () => {
  it('formats grams, portions, millilitres and a missing amount', () => {
    expect(amountText({ grams: 250 }, 'g')).toBe('250 g')
    expect(amountText({ grams: 240, portionLabel: '1 ks', portionCount: 2 }, 'g')).toBe('2 × 1 ks (240 g)')
    expect(amountText({ grams: 330 }, 'ml')).toBe('330 ml')
    expect(amountText(undefined, 'g')).toBe('')
  })
  it('never prints undefined or NaN for an amount without grams', () => {
    expect(amountText({}, 'g')).toBe('')
  })
  it('one portion is the label with its amount: "1 ks (120 g)", not "1 × 1 ks (120 g)"', () => {
    expect(amountText({ grams: 120, portionLabel: '1 ks', portionCount: 1 }, 'g')).toBe('1 ks (120 g)')
    expect(amountText({ grams: 60, portionLabel: '1 ks', portionCount: 0.5 }, 'g')).toBe('0,5 × 1 ks (60 g)')
    expect(amountText({ grams: 250, portionLabel: '1 pohár', portionCount: 1 }, 'ml')).toBe('1 pohár (250 ml)')
  })
  it('a label that already says its amount is not followed by the grams again', () => {
    expect(amountText({ grams: 250, portionLabel: '1 balenie (250 g)', portionCount: 1 }, 'g')).toBe('1 balenie (250 g)')
    expect(amountText({ grams: 500, portionLabel: '1 balenie (250 g)', portionCount: 2 }, 'g')).toBe('2 × 1 balenie (250 g), spolu 500 g')
    expect(amountText({ grams: 750, portionLabel: 'plechovka 330ml', portionCount: 2.5 }, 'ml')).toBe('2,5 × plechovka 330ml, spolu 750 ml')
    expect(amountText({ grams: 37.5, portionLabel: 'lyžica (12,5 g)', portionCount: 3 }, 'g')).toBe('3 × lyžica (12,5 g), spolu 37,5 g')
  })
})

describe('labelHasAmount and portionText', () => {
  it('a label has an amount when a number is followed by g or ml', () => {
    for (const l of ['1 balenie (250 g)', 'kelímok 150g', 'pohár 250 ml', 'lyžica (12,5 g)', '1 plátok (8.5 g)']) expect(labelHasAmount(l)).toBe(true)
    for (const l of ['1 ks', 'stredný', '1 hrnček', '2 kg vrece', 'porcia 1 gramáž', '100 gramov']) expect(labelHasAmount(l)).toBe(false)
  })
  it('a chip shows the grams only when the label does not', () => {
    expect(portionText({ label: '1 ks', grams: 120 }, 'g')).toBe('1 ks (120 g)')
    expect(portionText({ label: '1 pohár', grams: 250 }, 'ml')).toBe('1 pohár (250 ml)')
    expect(portionText({ label: '1 balenie (250 g)', grams: 250 }, 'g')).toBe('1 balenie (250 g)')
  })
})

describe('itemFromEntry', () => {
  const rice: FoodItem = { ref: { source: 'custom', id: 'r' }, name: 'Ryža', aliases: [], unit: 'g', per100: { kcal: 130, protein: 2.69, carbs: 28, fat: 0.28, fiber: null }, portions: [] }
  it('the same amount gives back the values of the entry, another amount scales them', () => {
    const snapshot = snapshotOf(rice, 250)
    const item = itemFromEntry({ ref: rice.ref, amount: { grams: 250 }, snapshot })
    expect(item).not.toBeNull()
    expect(snapshotOf(item as FoodItem, 250)).toEqual(snapshot)
    expect(snapshotOf(item as FoodItem, 500)).toMatchObject({ kcal: 650, protein: 13.4 })
    expect(item?.per100.fiber).toBeNull()
  })
  it('keeps the portion and the unit of the entry', () => {
    const item = itemFromEntry({ ref: { source: 'off', id: 'm' }, amount: { grams: 500, portionLabel: '1 pohár', portionCount: 2, unit: 'ml' }, snapshot: { name: 'Mlieko', kcal: 240, protein: 17 } })
    expect(item).toMatchObject({ unit: 'ml', portions: [{ label: '1 pohár', grams: 250 }] })
    expect(item?.per100).toMatchObject({ kcal: 48, protein: 3.4, carbs: null, fat: 0 })
  })
  it('is null without a food, without grams or without a known energy', () => {
    expect(itemFromEntry({ amount: { grams: 100 }, snapshot: { name: 'x', kcal: 100, protein: 1 } })).toBeNull()
    expect(itemFromEntry({ ref: rice.ref, snapshot: { name: 'x', kcal: 100, protein: 1 } })).toBeNull()
    expect(itemFromEntry({ ref: rice.ref, amount: { grams: 0 }, snapshot: { name: 'x', kcal: 100, protein: 1 } })).toBeNull()
    expect(itemFromEntry({ ref: rice.ref, amount: { grams: 100 }, snapshot: { name: 'x', kcal: null, protein: 1 } })).toBeNull()
  })
})

it('refKey joins the source and the id', () => {
  expect(refKey({ source: 'usda', id: 'ryza' })).toBe('usda:ryza')
})

it('every state label is Slovak text or null for as_sold', () => {
  expect(STATE_LABEL).toEqual({ raw: 'surové', cooked: 'tepelne upravené', dry: 'v suchom stave', prepared: 'hotové jedlo', as_sold: null })
})

describe('searchFoods', () => {
  const mk = (name: string, source: 'usda' | 'custom', aliases: string[] = []): FoodItem => ({ ref: { source, id: name }, name, aliases, unit: 'g', per100: { kcal: 100, protein: 5, carbs: 10, fat: 2, fiber: null }, portions: [] })
  const items = [
    mk('Ryža biela, varená', 'usda', ['ryza varena']),
    mk('Ryžové chlebíčky', 'usda'),
    mk('Kuracie prsia s ryžou', 'usda'),
    mk('Rizoto', 'usda', ['ryža so zeleninou']),
    mk('Ryža basmati z Lidla', 'custom'),
  ]
  const names = (r: FoodItem[]) => r.map((x) => x.name)
  it('orders by match quality, then custom first, then shorter name', () => {
    // group 0 (name starts with the query): custom first, then the shorter name; group 1: word start; group 3: alias only
    expect(names(searchFoods(items, 'ryz'))).toEqual(['Ryža basmati z Lidla', 'Ryžové chlebíčky', 'Ryža biela, varená', 'Kuracie prsia s ryžou', 'Rizoto'])
  })
  it('ignores case and diacritics and matches words in any order', () => {
    expect(names(searchFoods(items, 'RYŽA varena'))).toEqual(['Ryža biela, varená'])
    expect(names(searchFoods(items, 'prsia kurac'))).toEqual(['Kuracie prsia s ryžou'])
  })
  it('an empty or blank query returns nothing and the limit applies', () => {
    expect(searchFoods(items, '')).toEqual([])
    expect(searchFoods(items, '   ')).toEqual([])
    expect(searchFoods(items, 'ryz', 2)).toHaveLength(2)
  })
  it('a word that matches nothing returns nothing', () => {
    expect(searchFoods(items, 'pizza')).toEqual([])
  })
})

describe('scaleSnapshot and scaleAmount', () => {
  it('multiplies kcal and macros, rounds like snapshotOf and keeps an unknown energy null', () => {
    expect(scaleSnapshot({ name: 'x', kcal: 400, protein: 30.5, carbs: 80.25, fat: 2 }, 2)).toEqual({ name: 'x', kcal: 800, protein: 61, carbs: 160.5, fat: 4 })
    expect(scaleSnapshot({ name: 'x', kcal: null, protein: 1 }, 3)).toEqual({ name: 'x', kcal: null, protein: 3 })
    expect(scaleSnapshot({ name: 'x', kcal: 101, protein: 1 }, 0.5).kcal).toBe(51)
  })
  it('multiplies grams and portion count and leaves a missing amount alone', () => {
    expect(scaleAmount({ grams: 200, portionLabel: '1 šálka', portionCount: 1 }, 2)).toEqual({ grams: 400, portionLabel: '1 šálka', portionCount: 2 })
    expect(scaleAmount({ grams: 100 }, 1.5)).toEqual({ grams: 150 })
    expect(scaleAmount(undefined, 2)).toBeUndefined()
  })
})
