import { SLOTS, slotEndHour, slotStartHour, type Slot } from './date'
import { DEFAULT_BREAK_PLAN, breaksOn, freeStart } from './break'
import type { DayItem } from './store'
import type { BreakPlan, Completion, FixedBreak, Repeat, Task } from './types'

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
  /** For each task: how many times it was done, and how many times it slid. */
  taskRate: Record<string, { done: number; missed: number }>
  /** For each part of the day: done marks, and the total of every done mark. */
  slotRate: Record<Slot, { done: number; total: number }>
}

export interface TaskBlock {
  kind: 'task'
  item: DayItem
  slot: Slot
  /** Minutes from midnight. */
  start: number
  minutes: number
  /** The app moved this task to take the place of a steadier one. */
  suggested?: boolean
}

export interface RestBlock {
  kind: 'rest'
  slot: Slot
  start: number
  minutes: number
  label: string
}

export type Block = TaskBlock | RestBlock

export interface PlanOptions {
  /** The day the plan is for. The breaks of this day are used. */
  day?: string
  /** Breaks the user set, for example work or lunch. */
  breaks?: FixedBreak[]
  /** How the app places its own breaks. */
  breakPlan?: BreakPlan
  /** For today: no instance may start before this minute of the day. */
  notBefore?: number
  /** Tasks the app moved to a calmer part of the day. */
  moves?: Map<string, Slot>
  /** The one task that takes the place of a steadier one. */
  suggested?: string
}

const LONG = 45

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

  const taskRate: Habits['taskRate'] = {}
  for (const task of tasks) taskRate[task.id] = { done: 0, missed: Math.max(0, task.pushes) }
  for (const entry of completions) {
    const row = taskRate[entry.taskId]
    if (row) row.done += entry.count ?? 1
  }

  const slotRate: Habits['slotRate'] = {
    morning: { done: 0, total: 0 },
    afternoon: { done: 0, total: 0 },
    evening: { done: 0, total: 0 },
  }
  let marks = 0
  for (const task of tasks) {
    const done = taskRate[task.id]?.done ?? 0
    slotRate[task.slot].done += done
    marks += done
  }
  for (const slot of SLOTS) slotRate[slot].total = marks

  return { usualTasks, averagePushes, activeDays, taskRate, slotRate }
}

/** How often the user finishes this task, from 0 to 1. A new task sits in the middle. */
export function doneRate(habits: Habits | undefined, task: Task): number {
  const row = habits?.taskRate[task.id]
  if (!row) return 0.5
  return (row.done + 1) / (row.done + row.missed + 2)
}

export function missRate(habits: Habits | undefined, task: Task): number {
  return 1 - doneRate(habits, task)
}

/** Share of all done marks that fall in this part of the day. */
export function slotShare(habits: Habits, slot: Slot): number {
  const row = habits.slotRate[slot]
  return row.total === 0 ? 0 : row.done / row.total
}

/** The part of the day where the user gets the most done. */
export function bestSlot(habits: Habits | undefined): Slot | undefined {
  if (!habits) return undefined
  let best: Slot | undefined
  for (const slot of SLOTS) {
    if (habits.slotRate[slot].done === 0) continue
    if (!best || slotShare(habits, slot) > slotShare(habits, best)) best = slot
  }
  return best
}

/** How many times the user missed a task for good, not by accident. */
export function oftenMissed(habits: Habits | undefined): number {
  if (!habits) return 0
  return Object.values(habits.taskRate).filter((row) => row.missed >= 2).length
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

interface Laid {
  blocks: Block[]
  /** The last minute used in each part of the day. */
  ends: Partial<Record<Slot, number>>
}

/** The rest that follows a task, or 0 for none. */
function restLength(
  minutes: number,
  plan: BreakPlan,
  rests: number,
  sinceRest: number,
  last: boolean,
  lastOfDay: boolean,
): number {
  let rest = 0
  if (minutes >= LONG) rest = plan.maxMinutes
  else if (!last && sinceRest >= 2) rest = plan.minMinutes
  // The user asked for at least this many breaks a day.
  if (rests < plan.minCount && !lastOfDay) rest = Math.max(rest, plan.minMinutes)
  return rest
}

/**
 * Lay the day out on the clock: tasks start one after another inside their
 * time slot, and a rest is added after long tasks and after every two tasks.
 * A task never starts inside a break the user set. Free time at the end of a
 * slot goes to tasks of the next slot, when they fit before it starts.
 */
function layout(
  items: DayItem[],
  diceId: string | undefined,
  options: PlanOptions,
): Laid {
  const plan = options.breakPlan ?? DEFAULT_BREAK_PLAN
  const fixed = options.breaks && options.day ? breaksOn(options.breaks, options.day) : []
  const notBefore = options.notBefore
  const slotOf = (item: DayItem) => options.moves?.get(item.task.id) ?? item.task.slot
  const planned = items.reduce((sum, item) => sum + item.task.minutes, 0)
  // A break after the very last task of the day has no use.
  const lastSlot = [...SLOTS].reverse().find((slot) => items.some((item) => slotOf(item) === slot))
  const blocks: Block[] = []
  const ends: Partial<Record<Slot, number>> = {}
  // Tasks already put on the clock, so none takes two places.
  const used = new Set<string>()
  let rests = 0
  let sinceRest = 0
  let cursor = slotStartHour('morning') * 60

  for (const slot of SLOTS) {
    // A task that waits for a moment keeps its place on the clock. The other
    // tasks fill the time around it, starting with the first of them.
    const slotStart = slotStartHour(slot) * 60
    const slotItems = orderItems(
      items.filter((item) => slotOf(item) === slot && !used.has(item.task.id)),
      diceId,
    ).sort((a, b) => (a.at ?? slotStart) - (b.at ?? slotStart))
    let minute = Math.max(cursor, slotStart)

    for (const [index, item] of slotItems.entries()) {
      const minutes = Math.max(item.task.minutes, 5)
      // An hourly task keeps its own place on the clock, one instance at a time.
      const step = REPEAT_STEP[item.task.repeat]
      // A moment the task waits for is a lower bound, so two tasks that wait
      // for the same moment never sit on top of each other.
      // A task moved to another part of the day drops its old moment.
      const movedAway = options.moves?.has(item.task.id) === true
      const wanted = movedAway
        ? minute
        : (item.at ??
          (step
            ? Math.max(minute, slotStartHour(slot) * 60 + item.count * step, notBefore ?? 0)
            : minute))
      const start = freeStart(Math.max(wanted, minute), minutes, fixed)
      // A break can take the whole day, so a task with no room waits for its next time.
      if (start + minutes > 24 * 60) continue

      blocks.push({
        kind: 'task',
        item,
        slot,
        start,
        minutes,
        suggested: options.suggested === item.task.id,
      })
      used.add(item.task.id)
      minute = start + minutes
      sinceRest += 1

      const last = index === slotItems.length - 1
      const lastOfDay = last && slot === lastSlot
      let rest = restLength(item.task.minutes, plan, rests, sinceRest, last, lastOfDay)
      if (last && slot === 'morning' && planned >= 180) {
        rest = Math.max(rest, Math.round((plan.minMinutes + plan.maxMinutes) / 2))
      }

      if (rest > 0 && rests < plan.maxCount) {
        blocks.push({
          kind: 'rest',
          slot,
          start: minute,
          minutes: rest,
          label: rest >= 30 ? 'Longer break' : 'Break',
        })
        rests += 1
        sinceRest = 0
        minute += rest
      }
    }

    // The free time before the next slot starts can hold tasks of that slot
    // that fit, in the usual order. Tasks with a set moment, tasks that are
    // done and repeating tasks keep their own place, and breaks still win.
    const nextSlot = SLOTS[SLOTS.indexOf(slot) + 1]
    if (nextSlot && slotItems.length > 0) {
      const limit = slotEndHour(slot) * 60
      const spare = orderItems(
        items.filter(
          (item) =>
            slotOf(item) === nextSlot &&
            !used.has(item.task.id) &&
            !item.done &&
            item.at === undefined &&
            !REPEAT_STEP[item.task.repeat],
        ),
        diceId,
      )
      for (const item of spare) {
        const minutes = Math.max(item.task.minutes, 5)
        const start = freeStart(Math.max(minute, notBefore ?? 0), minutes, fixed)
        if (start + minutes > limit) continue

        blocks.push({
          kind: 'task',
          item,
          slot,
          start,
          minutes,
          suggested: options.suggested === item.task.id,
        })
        used.add(item.task.id)
        minute = start + minutes
        sinceRest += 1

        // A rest that would run into the next slot is left out.
        const rest = restLength(minutes, plan, rests, sinceRest, false, false)
        if (rest > 0 && rests < plan.maxCount && minute + rest <= limit) {
          blocks.push({
            kind: 'rest',
            slot,
            start: minute,
            minutes: rest,
            label: rest >= 30 ? 'Longer break' : 'Break',
          })
          rests += 1
          sinceRest = 0
          minute += rest
        }
      }
    }

    ends[slot] = minute
    cursor = minute
  }

  return { blocks, ends }
}

/**
 * A full part of the day cannot hold its tasks. Give the place to a task the
 * user keeps missing, and let a task the user finishes well wait in the next
 * part of the day that has room. Only one task moves, so the day stays calm.
 */
function rebalance(
  laid: Laid,
  items: DayItem[],
  habits: Habits | undefined,
  options: PlanOptions,
): PlanOptions | null {
  if (!habits) return null

  const slotOf = (item: DayItem) => options.moves?.get(item.task.id) ?? item.task.slot
  const full = SLOTS.find((slot) => (laid.ends[slot] ?? 0) > slotEndHour(slot) * 60)
  if (!full) return null

  // Hourly tasks keep their own place, so they take no part in this.
  const there = items.filter((item) => slotOf(item) === full && !REPEAT_STEP[item.task.repeat])
  if (there.length < 2) return null

  const missed = [...there]
    .filter((item) => (habits.taskRate[item.task.id]?.missed ?? 0) >= 2)
    .sort((a, b) => missRate(habits, b.task) - missRate(habits, a.task))[0]
  if (!missed) return null

  const steady = [...there]
    .filter((item) => item.task.id !== missed.task.id && item.task.repeat !== 'none')
    .filter((item) => (habits.taskRate[item.task.id]?.done ?? 0) >= 2)
    .sort((a, b) => doneRate(habits, b.task) - doneRate(habits, a.task))[0]
  if (!steady) return null

  // Room is counted from the tasks of that part alone. The overrun of the
  // full part says nothing about the parts after it.
  const own = (slot: Slot) =>
    items
      .filter((item) => slotOf(item) === slot)
      .reduce((sum, item) => sum + Math.max(item.task.minutes, 5), 0)

  const target = SLOTS.filter((slot) => SLOTS.indexOf(slot) > SLOTS.indexOf(full))
    .filter((slot) => {
      const length = (slotEndHour(slot) - slotStartHour(slot)) * 60
      return own(slot) + steady.task.minutes + 10 <= length
    })
    .sort((a, b) => slotShare(habits, b) - slotShare(habits, a))[0]
  if (!target) return null

  const moves = new Map(options.moves ?? [])
  moves.set(steady.task.id, target)
  return { ...options, moves, suggested: missed.task.id }
}

export function buildDayPlan(
  items: DayItem[],
  diceId: string | undefined,
  habits: Habits | undefined,
  options: PlanOptions = {},
): Block[] {
  const first = layout(items, diceId, options)
  const moved = rebalance(first, items, habits, options)
  return (moved ? layout(items, diceId, moved) : first).blocks
}
