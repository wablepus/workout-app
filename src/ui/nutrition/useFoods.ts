// All foods for the search: the built-in ones (loaded lazily the first time `enabled` is true) and the person's own foods (live).
import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { tr } from '../../core/i18n'
import { db } from '../../db/db'
import { loadFoods } from '../../data/foods'
import { fromCustom, type FoodItem } from '../../core/nutrition/foods'
import type { CustomFood } from '../../core/nutrition/types'

const NO_CUSTOM: CustomFood[] = []

export function useFoods(enabled: boolean): { items: FoodItem[]; loading: boolean; error: string | null; retry: () => void } {
  const [built, setBuilt] = useState<FoodItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const custom = useLiveQuery(() => (enabled ? db.customFoods.toArray() : NO_CUSTOM), [enabled], undefined)
  useEffect(() => {
    if (!enabled || built) return
    let live = true
    setError(null)
    loadFoods().then((f) => { if (live) setBuilt(f) }).catch(() => { if (live) setError(tr('Potraviny sa nepodarilo načítať.', 'The foods could not be loaded.')) })
    return () => { live = false }
  }, [enabled, built, attempt])
  const items = useMemo(() => [...(custom ?? NO_CUSTOM).map(fromCustom), ...(built ?? [])], [custom, built])
  return { items, loading: enabled && (built == null || custom === undefined) && !error, error, retry: () => setAttempt((a) => a + 1) }
}
