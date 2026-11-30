// @vitest-environment jsdom
/** Linux launcher counts follow Host-confirmed reading positions. */
import { beforeEach, expect, it, vi } from 'vitest'
import { createTaskbarBadge } from '../src/linux-taskbar-badge.ts'

beforeEach(() => localStorage.clear())

const record = (sessionId: string, completedTurn: number, readTurn = 0) => ({ sessionId, completedTurn, readTurn })

it('counts unseen turns and clears only the turns the Host confirms as read', () => {
  const display = vi.fn()
  const badge = createTaskbarBadge(() => localStorage, display)
  badge.observe([record('existing', 50, 50)], true)
  badge.observe([record('first', 31, 30)], false)
  badge.observe([record('first', 32, 30)], false)
  badge.observe([record('first', 32, 31)], false)
  badge.observe([record('other', 1)], false)
  badge.observe([record('first', 32, 32)], false)
  badge.observe([record('other', 1, 1)], false)
  badge.observe([record('other', 1, 1)], false)
  expect(display.mock.calls.flat()).toEqual([0, 1, 2, 1, 2, 1, 0])
})

it('keeps pending turns through refresh and clears old counts from a new baseline', () => {
  const display = vi.fn()
  const badge = createTaskbarBadge(() => localStorage, display)
  badge.observe([record('first', 20)], true)
  badge.observe([record('first', 21)], false)
  badge.observe([record('other', 1)], false)
  const refreshed = createTaskbarBadge(() => localStorage, display)
  refreshed.observe([record('first', 21), record('other', 1, 1)], true)
  refreshed.observe([], true)
  createTaskbarBadge(() => localStorage, display).observe([], true)
  expect(display.mock.calls.flat()).toEqual([1, 2, 3, 2, 0, 0])
})

it('counts missed completions only past the Host read position', () => {
  const display = vi.fn()
  const badge = createTaskbarBadge(() => localStorage, display)
  badge.observe([record('first', 40, 39)], true)
  badge.observe([record('first', 43, 41)], true)
  badge.observe([record('first', 43, 43), record('new', 42, 42)], true)
  badge.observe([record('new', 43, 43)], false)
  expect(display.mock.calls.flat()).toEqual([1, 2, 0])
})

it('recovers an unread completion consumed by a click in the saved counter', () => {
  localStorage.setItem('dsh.desktop.taskbarCompletions.v1', JSON.stringify([['first', 31, 0]]))
  const display = vi.fn()
  const badge = createTaskbarBadge(() => localStorage, display)
  badge.observe([record('first', 31, 30)], true)
  badge.observe([record('first', 31, 31)], false)
  expect(display.mock.calls.flat()).toEqual([1, 0])
})
