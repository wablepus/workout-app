// Database operations of the weigh-ins: one entry per day, a delete with its undo and the list for the trend.
import { todayStr, uid } from '../core/text'
import { db, type WeightEntry } from './db'

/** One entry per day: updates the entry of that date or creates one (the average is computed over days). */
export async function saveWeight(kg: number, date = todayStr()): Promise<void> {
  await db.transaction('rw', db.weightEntries, async () => {
    const existing = await db.weightEntries.where('date').equals(date).first()
    await db.weightEntries.put({ ...existing, id: existing?.id ?? uid(), date, kg, updatedAt: new Date().toISOString() })
  })
}

export const deleteWeight = (id: string): Promise<void> => db.weightEntries.delete(id)

/** Undo of a delete: puts the entry back, keeping one entry per day (a newer entry of that day takes the restored value). */
export async function restoreWeight(entry: WeightEntry): Promise<void> {
  await db.transaction('rw', db.weightEntries, async () => {
    const existing = await db.weightEntries.where('date').equals(entry.date).first()
    await db.weightEntries.put({ ...entry, id: existing?.id ?? entry.id, updatedAt: new Date().toISOString() })
  })
}

/** All weigh-ins, oldest first. */
export const loadWeighIns = (): Promise<WeightEntry[]> => db.weightEntries.orderBy('date').toArray()
