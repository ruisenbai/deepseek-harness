/** Reading acknowledgements for Sessions displayed in a focused window. */
import type { Context } from '@deepseek-ai/cordis'
import type { ISessions, SessionBinding } from '@deepseek-ai/dsh-api-session-controller/client'
// Type-only: declares the mainView reference source.
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionReadModel } from './model.ts'

interface ReadingView {
  binding: SessionBinding
  entered: boolean
  attemptedTurn: number | undefined
  release: () => void
}

/**
 * Confirm received turns after a frame in a focused window. Multiple visible views of a Session share one request.
 * @param ctx - owning Client plugin Context.
 * @param sessions - Session catalog and binding owner.
 * @param reading - shared Host-confirmed reading state.
 * @returns register a displayed embedded Session until its occurrence is hidden or removed.
 */
export function installReadingAcknowledgements(
  ctx: Context,
  sessions: Pick<ISessions, 'list' | 'binding'>,
  reading: Pick<SessionReadModel, 'state' | 'acknowledge'>,
): (sessionId: SessionId, visible: () => boolean) => () => void {
  if (typeof document === 'undefined') return () => () => {}
  const embedded = new Map<SessionId, Set<{ visible: () => boolean }>>()
  const views = new Map<SessionId, ReadingView>()
  const pending = new Map<SessionId, Promise<void>>()
  let main: SessionId | undefined
  let frame: number | undefined
  let active = true
  const focused = (): boolean => document.visibilityState === 'visible' && document.hasFocus()
  const schedule = (): void => {
    if (!active || frame !== undefined || !focused()) return
    frame = requestAnimationFrame(() => {
      frame = undefined
      if (!focused()) return
      const snapshot = reading.state.getSnapshot()
      if (!snapshot.ready) return
      for (const [id, view] of views) {
        const record = snapshot.items[id]
        if (!record || pending.has(id) || view.attemptedTurn === record.completedTurn) continue
        if (!view.entered && record.completedTurn <= record.readTurn) continue
        if (view.binding.session.getSnapshot().openState !== 'open') continue
        if (id !== main && !Array.from(embedded.get(id) ?? []).some(occurrence => occurrence.visible())) continue
        const received = record.completedTurn === 0 || view.binding.eventSource.getSnapshot().entries.some(({ event }) =>
          (event.type === 'turn/end' && event.data.turn >= record.completedTurn)
          || (event.type === 'turn/start' && event.data.turn > record.completedTurn))
        if (!received) continue
        const clearManual = view.entered
        view.attemptedTurn = record.completedTurn
        view.entered = false
        pending.set(id, reading.acknowledge(id, record.completedTurn, clearManual).catch((error: unknown) => {
          console.error('[session-status] Reading acknowledgement could not be confirmed. Reopen the Session to refresh its state:', error)
        }).finally(() => { pending.delete(id); schedule() }))
      }
    })
  }
  const settleEntries = (): void => {
    const snapshot = reading.state.getSnapshot()
    if (!snapshot.ready) return
    for (const [id, view] of views) {
      if (!snapshot.items[id]?.manualUnread) view.entered = false
    }
  }
  const update = (): void => {
    main = Object.values(sessions.list.getSnapshot().byId).find(row => (row.retainedBy.mainView ?? 0) > 0)?.id
    const selected = new Set(embedded.keys())
    if (main !== undefined) selected.add(main)
    for (const [id, view] of views) {
      if (selected.has(id)) continue
      view.release()
      views.delete(id)
    }
    for (const id of selected) {
      const binding = sessions.binding(id)
      const previous = views.get(id)
      if (binding === previous?.binding) continue
      previous?.release()
      if (binding === undefined) { views.delete(id); continue }
      const session = binding.session.subscribe(schedule)
      const events = binding.eventSource.subscribe(schedule)
      views.set(id, {
        binding, entered: previous?.entered ?? true, attemptedTurn: undefined,
        release: () => { session(); events() },
      })
    }
    settleEntries()
    schedule()
  }
  const focus = (): void => {
    for (const view of views.values()) view.attemptedTurn = undefined
    schedule()
  }
  ctx.effect(() => {
    const releaseList = sessions.list.subscribe(update)
    const releaseReading = reading.state.subscribe(() => { settleEntries(); schedule() })
    document.addEventListener('visibilitychange', focus)
    window.addEventListener('focus', focus)
    window.addEventListener('blur', focus)
    update()
    return async () => {
      active = false
      releaseList()
      releaseReading()
      for (const view of views.values()) view.release()
      views.clear()
      embedded.clear()
      document.removeEventListener('visibilitychange', focus)
      window.removeEventListener('focus', focus)
      window.removeEventListener('blur', focus)
      if (frame !== undefined) cancelAnimationFrame(frame)
      await Promise.all(pending.values())
    }
  }, 'session-status: visible reading acknowledgement')
  return (id, visible) => {
    if (!active) return () => {}
    const occurrence = { visible }
    const occurrences = embedded.get(id) ?? new Set<typeof occurrence>()
    embedded.set(id, occurrences)
    occurrences.add(occurrence)
    update()
    return () => {
      if (!active || !occurrences.delete(occurrence)) return
      if (occurrences.size === 0) embedded.delete(id)
      update()
    }
  }
}
