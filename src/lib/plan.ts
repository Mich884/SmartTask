import { SLOTS, slotStartHour, type Slot } from './date'
import type { DayItem } from './store'
import type { Completion, Repeat, Task } from './types'

/** Minutes between two instances of a repeat that comes back within the day. */
export const REPEAT_STEP: Partial<Record<Repeat, number>> = { hourly: 60, halfHourly: 30 }

/** What the app has learned about the user from done marks and moved tasks. */
export interface Habits {
  /** Tasks the user finishes on a normal day. */
  usualTasks: number
  /** How often a task slides to a later day. */
  averagePushes: number
  /** Days with at least one done mark. */
  activeDays: number
}

export interface TaskBlock {
  kind: 'task'
  item: DayItem
  slot: Slot
  /** Minutes from midnight. */
  start: number
  minutes: number
}

export interface RestBlock {
  kind: 'rest'
  slot: Slot
  start: number
  minutes: number
  label: string
}

export type Block = TaskBlock | RestBlock

const LONG = 45
const MAX_RESTS = 4

/** Minutes from midnight as 12:00. */
export function clock(minutes: number): string {
  const hour = Math.floor(minutes / 60) % 24
  const minute = Math.round(minutes % 60)
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function readHabits(completions: Completion[], tasks: Task[]): Habits {
  const days = new Set(completions.map((entry) => entry.day))
  const activeDays = Math.max(1, days.size)
  const usualTasks = Math.max(1, Math.round(completions.length / activeDays))
  const oneTime = tasks.filter((task) => task.repeat === 'none')
  const averagePushes =
    oneTime.length === 0
      ? 0
      : oneTime.reduce((sum, task) => sum + task.pushes, 0) / oneTime.length
  return { usualTasks, averagePushes, activeDays }
}

/**
 * Suggested order for one day. A lower score comes first.
 * Rules: the dice pick first, tasks that keep sliding next, hard work
 * early in the day, light work in the evening.
 */
function score(item: DayItem, diceId?: string): number {
  const { task } = item
  let value = 0
  if (task.id === diceId) value -= 100
  value -= Math.min(task.pushes, 5) * 10
  if (task.slot === 'evening') value += task.minutes * 0.3
  else value -= task.minutes * 0.2
  return value
}

export function orderItems(items: DayItem[], diceId?: string): DayItem[] {
  return [...items].sort(
    (a, b) => score(a, diceId) - score(b, diceId) || a.task.createdAt.localeCompare(b.task.createdAt),
  )
}

/**
 * Keep only the next version of each task across the days. A daily task then
 * fills one place on the week, not seven, and the calendar stays calm.
 */
export function nextOnly(plans: Block[][]): Block[][] {
  const shown = new Set<string>()
  return plans.map((blocks) => {
    const kept: Block[] = []
    // True while the block before this one is still on show.
    let lastKept = false
    for (const block of blocks) {
      if (block.kind === 'rest') {
        if (lastKept) kept.push(block)
        lastKept = false
        continue
      }
      if (shown.has(block.item.task.id)) {
        lastKept = false
        continue
      }
      shown.add(block.item.task.id)
      kept.push(block)
      lastKept = true
    }
    return kept
  })
}

/**
 * Lay the day out on the clock: tasks start one after another inside their
 * time slot, and a rest is added after long tasks and after every two tasks.
 */
export function buildDayPlan(
  items: DayItem[],
  diceId: string | undefined,
  habits: Habits | undefined,
  /** For today: no instance may start before this minute of the day. */
  notBefore?: number,
): Block[] {
  const planned = items.reduce((sum, item) => sum + item.task.minutes, 0)
  const restAfterLong = habits && habits.averagePushes >= 1.5 ? 15 : 10
  const blocks: Block[] = []
  let rests = 0
  let sinceRest = 0
  let cursor = slotStartHour('morning') * 60

  for (const slot of SLOTS) {
    const slotItems = orderItems(
      items.filter((item) => item.task.slot === slot),
      diceId,
    )
    if (slotItems.length === 0) continue

    let minute = Math.max(cursor, slotStartHour(slot) * 60)
    for (const [index, item] of slotItems.entries()) {
      const minutes = Math.max(item.task.minutes, 5)
      // An hourly task keeps its own place on the clock, one instance at a time.
      const step = REPEAT_STEP[item.task.repeat]
      const start =
        item.at ??
        (step
          ? Math.max(minute, slotStartHour(slot) * 60 + item.count * step, notBefore ?? 0)
          : minute)
      blocks.push({ kind: 'task', item, slot, start, minutes })
      minute = start + minutes
      sinceRest += 1

      const last = index === slotItems.length - 1
      let rest = 0
      if (item.task.minutes >= LONG) rest = restAfterLong
      else if (!last && sinceRest >= 2) rest = 5
      if (last && slot === 'morning' && planned >= 180) rest = Math.max(rest, 15)

      if (rest > 0 && rests < MAX_RESTS) {
        blocks.push({
          kind: 'rest',
          slot,
          start: minute,
          minutes: rest,
          label: rest >= 15 ? 'Longer break' : 'Break',
        })
        rests += 1
        sinceRest = 0
        minute += rest
      }
    }
    cursor = minute
  }

  return blocks
}
