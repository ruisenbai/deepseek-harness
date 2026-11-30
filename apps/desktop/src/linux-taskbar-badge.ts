/** Unread completions displayed on the Linux desktop taskbar. */
import type { LinuxTaskbarBadge } from './ipc.ts'

const key = 'dsh.desktop.taskbarCompletions.v1'
type Entry = readonly [lastTurn: number, pending: number]

function natural(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

/**
 * Count completed turns through the Host's reading records.
 * @param storage - document-local persistence for counts between page loads.
 * @param display - publish the absolute count to the native launcher.
 * @returns consumer of the Host's reading records.
 */
export function createTaskbarBadge(storage: () => Storage, display: (count: number) => void): LinuxTaskbarBadge {
  let entries: Map<string, Entry> | undefined
  let published: number | undefined
  function records(): Map<string, Entry> {
    if (entries) return entries
    let saved: unknown
    try {
      saved = JSON.parse(storage().getItem(key) ?? '[]')
    } catch (error) {
      console.warn('[desktop] Could not read saved taskbar counts:', error)
    }
    if (!Array.isArray(saved) || !saved.every(row => Array.isArray(row) && row.length === 3
      && typeof row[0] === 'string' && natural(row[1]) && natural(row[2]) && row[2] <= row[1])) {
      entries = new Map()
      return entries
    }
    entries = new Map(saved.map(([id, turn, pending]) => [id, [turn, pending]]))
    return entries
  }
  function publish(current: Map<string, Entry>, changed: boolean): void {
    if (changed) {
      try {
        storage().setItem(key, JSON.stringify(Array.from(current, ([id, entry]) => [id, ...entry])))
      } catch (error) {
        console.warn('[desktop] Could not save taskbar counts for the next launch:', error)
      }
    }
    const count = Array.from(current.values()).reduce((total, [, pending]) => total + pending, 0)
    if (count !== published) { display(count); published = count }
  }
  return {
    observe(updates, baseline) {
      const current = records()
      let changed = false
      if (baseline) {
        const present = new Set(updates.map(({ sessionId }) => sessionId))
        for (const id of current.keys()) {
          if (present.has(id)) continue
          current.delete(id)
          changed = true
        }
      }
      for (const { sessionId, completedTurn, readTurn } of updates) {
        if (!natural(completedTurn) || !natural(readTurn) || typeof sessionId !== 'string') continue
        const previous = current.get(sessionId)
        // The first observed turn can follow older history that the Host treated as read.
        const observed = previous && completedTurn >= previous[0]
          ? previous[1] + (completedTurn - previous[0])
          : 1
        const unread = Math.max(0, completedTurn - readTurn)
        const pending = Math.min(unread, Math.max(1, observed))
        if (previous?.[0] === completedTurn && previous[1] === pending) continue
        current.set(sessionId, [completedTurn, pending])
        changed = true
      }
      if (changed || published === undefined) publish(current, changed)
    },
  }
}
