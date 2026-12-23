// Unified food view: conversion of the built-in and custom records, snapshots, amount texts and search.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import offJson from '../../../data/foods.off.json'
import usdaJson from '../../../data/foods.usda.json'
import { amountText, fromBuiltIn, fromCustom, isVolumeLabel, itemFromEntry, labelHasAmount, portionLabel, portionText, isQuickName, QUICK_NAME, refKey, scaleAmount, scaleSnapshot, searchFoods, snapshotOf, STATE_LABEL, stateLabel, type BuiltInFood, type FoodItem } from './foods'
import { setLang } from '../i18n'
import { fmtNum } from '../text'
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
    expect(amountText({ grams: 825, portionLabel: 'plechovka 330ml', portionCount: 2.5 }, 'ml')).toBe('2,5 × plechovka 330ml, spolu 825 ml')
    expect(amountText({ grams: 37.5, portionLabel: 'lyžica (12,5 g)', portionCount: 3 }, 'g')).toBe('3 × lyžica (12,5 g), spolu 37,5 g')
  })
})

describe('labelHasAmount and portionText', () => {
  it('a label says its amount when it names exactly the weight of the portion in the unit of the food', () => {
    for (const [l, n, u] of [['1 balenie (250 g)', 250, 'g'], ['kelímok 150g', 150, 'g'], ['pohár 250 ml', 250, 'ml'], ['lyžica (12,5 g)', 12.5, 'g'], ['1 plátok (8.5 g)', 8.5, 'g']] as const) expect(labelHasAmount(l, n, u)).toBe(true)
    for (const l of ['1 ks', 'stredný', '1 hrnček', '100 kg vrece', 'porcia 100 gramáž', '100 gramov', '240 ml', 'z 380 g mäsa']) expect(labelHasAmount(l, 100, 'g')).toBe(false)
  })
  it('the weight joins the brackets a label already has', () => {
    expect(portionText({ label: '1 kus (veľká)', grams: 230 }, 'g')).toBe('1 kus (veľká, 230 g)')
    expect(portionText({ label: '240 ml', grams: 158 }, 'g')).toBe('240 ml (158 g)')
    expect(amountText({ grams: 50, portionLabel: '1 kus (veľká)', portionCount: 1 }, 'g')).toBe('1 kus (veľká, 50 g)')
    expect(amountText({ grams: 100, portionLabel: '1 kus (veľká)', portionCount: 2 }, 'g')).toBe('2 × 1 kus (veľká), spolu 100 g')
  })
  it('a chip shows the grams only when the label does not', () => {
    expect(portionText({ label: '1 ks', grams: 120 }, 'g')).toBe('1 ks (120 g)')
    expect(portionText({ label: '1 pohár', grams: 250 }, 'ml')).toBe('1 pohár (250 ml)')
    expect(portionText({ label: '1 balenie (250 g)', grams: 250 }, 'g')).toBe('1 balenie (250 g)')
  })
})

describe('portionLabel', () => {
  it.each([
    ['1 ks', '1 kus'],
    ['4 ks (veľké)', '4 kusy (veľké)'],
    ['cca 23 ks', 'cca 23 kusov'],
    ['1/2 ks (priemer cca 9,5 cm)', '1/2 kusa (priemer cca 9,5 cm)'],
    ['1 ks malá (priemer asi 10 cm)', '1 kus (malá, priemer asi 10 cm)'],
    ['1 ks cherry', '1 kus (cherry)'],
    ['1 ks (US large, pribl. veľkosť M)', '1 kus (pribl. veľkosť M)'],
    ['1 ks (US small)', '1 kus (malé)'],
    ['praženica z 1 vajca (US large)', 'praženica z 1 vajca (pribl. veľkosť M)'],
    ['1 lyžica', '1 PL (polievková lyžica)'],
    ['1 polievková lyžica', '1 PL (polievková lyžica)'],
    ['2 lyžice', '2 PL (polievkové lyžice)'],
    ['1 lyžica, nasekaná', '1 PL (polievková lyžica, nasekaná)'],
    ['1 lyžička (utlačená)', '1 ČL (čajová lyžička, utlačená)'],
    ['1 šálka (US cup, 240 ml)', '240 ml'],
    ['šálka (US cup, 240 ml), nasekané', '240 ml, nasekané'],
    ['1 šálka kociek (US cup, 240 ml)', '240 ml kociek'],
    ['1 šálka, nakrájaná (US cup, 240 ml)', '240 ml, nakrájaná'],
    ['0,5 šálky (US cup, 240 ml), kocky', '120 ml, kocky'],
    ['1 šálka (US cup, 240 ml), polovice jadier (50 ks)', '240 ml, polovice jadier (50 kusov)'],
    ['1/4 šálky (US cup, 240 ml)', '60 ml'],
    ['1/3 šálky (US cup, cca 80 ml)', '80 ml'],
    ['1/2 šálky (1/2 US cup, 120 ml)', '120 ml'],
    ['2/3 šálky (US cup, 160 ml; 1 porcia)', '160 ml (1 porcia)'],
    ['1 šálka (6 fl oz, cca 180 ml)', '1 šálka (cca 180 ml)'],
    ['1 fl oz (cca 30 ml)', 'cca 30 ml'],
    ['1 odmerka jigger (1,5 fl oz, cca 44 ml)', '1 odmerka (cca 44 ml)'],
    ['1 konzerva (3,75 oz, odkvapkaný obsah)', '1 konzerva (odkvapkaný obsah)'],
    ['1 plechovka (americká, cca 355 ml)', '1 plechovka (cca 355 ml)'],
    ['1 objednávka (americká porcia, bez prílohy)', '1 objednávka (bez prílohy)'],
    ['1 porcia (z 1/2 lb, cca 227 g surového mäsa)', '1 porcia'],
    ['85 g (3 unce)', '85 g'],
    ['1 plátok (tenký)', '1 plátok (tenký)'],
    ['1 balenie (250 g)', '1 balenie (250 g)'],
  ])('%s -> %s', (from, to) => {
    expect(portionLabel(from)).toBe(to)
    expect(portionLabel(to)).toBe(to) // a label already translated stays
  })

  it('every built-in portion: no American measure, its own weight from the data always shown, no two alike in one food', () => {
    for (const [source, foods] of [['usda', usdaJson.foods], ['off', offJson.foods]] as const) {
      for (const raw of foods as unknown as BuiltInFood[]) {
        const item = fromBuiltIn(raw, source)
        expect(item.portions.map((p) => p.grams)).toEqual(raw.portions.map((p) => p.grams))
        const texts = item.portions.map((p) => portionText(p, item.unit))
        expect(new Set(texts).size, raw.id).toBe(texts.length)
        for (const [k, t] of texts.entries()) {
          expect(t).not.toMatch(/\bUS\b|\boz\b|\bcup\b|\blb\b|unce|americk|OFF|\bks\b|[\u2013\u2014]/)
          expect(t).toContain(`${fmtNum(item.portions[k].grams)} ${item.unit}`)
        }
      }
    }
  })

  it('a volume is not a piece (it is never chosen in advance)', () => {
    for (const l of ['240 ml', '120 ml, kocky', 'cca 30 ml']) expect(isVolumeLabel(l)).toBe(true)
    for (const l of ['1 kus', '1 pohár (200 ml)', '1 PL (polievková lyžica)']) expect(isVolumeLabel(l)).toBe(false)
  })

  it('an entry logged with an old label is shown without the American measure; the person\'s own label is not touched', () => {
    expect(amountText({ grams: 158, portionLabel: '1 šálka (US cup, 240 ml)', portionCount: 1 }, 'g')).toBe('240 ml (158 g)')
    expect(amountText({ grams: 100, portionLabel: '1 ks (US large, pribl. veľkosť M)', portionCount: 2 }, 'g')).toBe('2 × 1 kus (pribl. veľkosť M), spolu 100 g')
    expect(amountText({ grams: 30, portionLabel: 'moja lyžica', portionCount: 1 }, 'g')).toBe('moja lyžica (30 g)')
    const item = itemFromEntry({ ref: { source: 'usda', id: 'r' }, amount: { grams: 158, portionLabel: '1 šálka (US cup, 240 ml)', portionCount: 1 }, snapshot: { name: 'Ryža', kcal: 205, protein: 4 } })
    expect(item?.portions).toEqual([{ label: '240 ml', grams: 158 }])
  })
})

describe('stateLabel', () => {
  it('is left out when the name already says the state', () => {
    for (const [name, state] of [['Ryža biela, varená', 'cooked'], ['Kuracie prsia bez kože, grilované', 'cooked'], ['Zemiaky, surové', 'raw'], ['Banán, čerstvý (bez šupky)', 'raw'], ['Cícer, suchý', 'dry'], ['Sušené figy', 'dry'], ['Kakao prášok nesladené', 'dry'], ['Puding, uvarený z mlieka', 'prepared']] as const) expect(stateLabel({ name, state })).toBeNull()
  })
  it('stays when the name does not say it', () => {
    expect(stateLabel({ name: 'Omeleta (z vajec, bez prísad)', state: 'cooked' })).toBe('tepelne upravené')
    expect(stateLabel({ name: 'Vlašské orechy, lúpané', state: 'raw' })).toBe('surové')
    expect(stateLabel({ name: 'Chia semienka', state: 'dry' })).toBe('v suchom stave')
    expect(stateLabel({ name: 'Lasagne s mäsom', state: 'prepared' })).toBe('hotové jedlo')
    expect(stateLabel({ name: 'Rožok', state: 'as_sold' })).toBeNull()
    expect(stateLabel({ name: 'Moja potravina' })).toBeNull()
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
  it('among the forms of one food the cooked one comes before the raw or dry one, whatever the names sort like', () => {
    const form = (name: string, state: FoodItem['state']): FoodItem => ({ ...mk(name, 'usda'), state })
    const forms = [form('Ryža biela, surová', 'raw'), form('Ryža biela, varená', 'cooked'), form('Cestoviny, suché', 'dry'), form('Cestoviny, varené', 'cooked')]
    expect(names(searchFoods(forms, 'ryza'))).toEqual(['Ryža biela, varená', 'Ryža biela, surová'])
    expect(names(searchFoods(forms, 'cest'))).toEqual(['Cestoviny, varené', 'Cestoviny, suché']) // the dry name is the shorter one
  })
  it('the forms of one food stay together and another food keeps its place by the length of its name', () => {
    const form = (name: string, state: FoodItem['state']): FoodItem => ({ ...mk(name, 'usda'), state })
    const mixed = [form('Ryža basmati, surová', 'raw'), form('Ryžový nákyp s ovocím, pečený', 'cooked'), form('Ryža basmati, varená', 'cooked'), mk('Ryžové chlebíčky', 'usda')]
    expect(names(searchFoods(mixed, 'ryz'))).toEqual(['Ryžové chlebíčky', 'Ryža basmati, varená', 'Ryža basmati, surová', 'Ryžový nákyp s ovocím, pečený'])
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

describe('foods in English', () => {
  beforeEach(() => setLang('en'))
  afterEach(() => setLang('sk'))
  const mk = (name: string, state: FoodItem['state'], aliases: string[] = []): FoodItem => ({ ref: { source: 'usda', id: name }, name, state, aliases, unit: 'g', per100: { kcal: 100, protein: 5, carbs: 10, fat: 2, fiber: null }, portions: [] })
  const names = (r: FoodItem[]) => r.map((x) => x.name)
  it('the total of several portions and the decimal point', () => {
    expect(amountText({ grams: 500, portionLabel: '1 pack (250 g)', portionCount: 2 }, 'g')).toBe('2 × 1 pack (250 g), 500 g in total')
    expect(amountText({ grams: 60, portionLabel: '1 pc', portionCount: 0.5 }, 'g')).toBe('0.5 × 1 pc (60 g)')
    expect(portionText({ label: '1 tbsp', grams: 12.5 }, 'g')).toBe('1 tbsp (12.5 g)')
    expect(portionText({ label: '1 tbsp (12.5 g)', grams: 12.5 }, 'g')).toBe('1 tbsp (12.5 g)')
  })
  it('the state is left out when the English name says it', () => {
    for (const [name, state] of [['Basmati rice, cooked', 'cooked'], ['Chicken breast, grilled', 'cooked'], ['Potatoes, baked', 'cooked'], ['Egg, fried', 'cooked'], ['Almonds, roasted', 'cooked'], ['Beef, stewed', 'cooked'], ['Pork, braised', 'cooked'], ['Egg, boiled', 'cooked'],
      ['Potatoes, raw', 'raw'], ['Banana, fresh', 'raw'], ['Pasta, dry', 'dry'], ['Figs, dried', 'dry'], ['Desiccated coconut, unsweetened', 'dry'], ['Prunes, pitted', 'dry'],
      ['Vanilla pudding, made with whole milk', 'prepared'], ['Porridge made with water, unsalted', 'cooked']] as const) expect(stateLabel({ name, state })).toBeNull()
  })
  it('the state is said when the name does not say it', () => {
    expect(stateLabel({ name: 'Omelette', state: 'cooked' })).toBe('cooked')
    expect(stateLabel({ name: 'Walnuts', state: 'raw' })).toBe('raw')
    expect(stateLabel({ name: 'Strawberries', state: 'raw' })).toBe('raw') // "raw" inside a word is not the state
    expect(stateLabel({ name: 'Chia seeds', state: 'dry' })).toBe('dry')
    expect(stateLabel({ name: 'Lasagne with meat', state: 'prepared' })).toBe('ready meal')
    expect(stateLabel({ name: 'Bread roll', state: 'as_sold' })).toBeNull()
  })
  it('the forms of one food stay together, the cooked one first; a Slovak alias still finds the food', () => {
    const items = [mk('Rice, raw', 'raw'), mk('Rice pudding with fruit, baked', 'cooked'), mk('Rice, cooked', 'cooked', ['Ryža, varená']), mk('Rice cakes', 'as_sold')]
    expect(names(searchFoods(items, 'rice'))).toEqual(['Rice, cooked', 'Rice, raw', 'Rice cakes', 'Rice pudding with fruit, baked'])
    expect(names(searchFoods([mk('Pasta, dry', 'dry'), mk('Pasta, cooked', 'cooked')], 'pasta'))).toEqual(['Pasta, cooked', 'Pasta, dry'])
    expect(names(searchFoods(items, 'ryza'))).toEqual(['Rice, cooked'])
  })
  it('the Slovak names keep working', () => {
    expect(stateLabel({ name: 'Ryža biela, varená', state: 'cooked' })).toBeNull()
    expect(names(searchFoods([mk('Cestoviny, suché', 'dry'), mk('Cestoviny, varené', 'cooked')], 'cest'))).toEqual(['Cestoviny, varené', 'Cestoviny, suché'])
  })
  it('a volume with an English "about" is not a piece', () => {
    for (const l of ['240 ml', 'about 30 ml', 'approx. 30 ml']) expect(isVolumeLabel(l)).toBe(true)
  })
  it('the default name of an estimate is known in both languages (the log keeps the one it was written with)', () => {
    for (const n of ['Rýchly odhad', 'rychly odhad', 'Quick estimate', 'QUICK ESTIMATE']) expect(isQuickName(n)).toBe(true)
    expect(isQuickName('Obed v jedálni')).toBe(false)
  })
  it('the constants of a module started in English', async () => {
    vi.resetModules()
    ;(await import('../i18n')).setLang('en')
    const m = await import('./foods')
    expect(m.QUICK_NAME).toBe('Quick estimate')
    expect(m.STATE_LABEL).toEqual({ raw: 'raw', cooked: 'cooked', dry: 'dry', prepared: 'ready meal', as_sold: null })
    vi.resetModules()
  })
})
