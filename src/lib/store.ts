import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  addDays,
  dayInWeek,
  hasSlotPassed,
  isoWeekKey,
  parseDay,
  slotForHour,
  slotOrder,
  weekdayIndex,
} from './date'
import { buildDayPlan, readHabits } from './plan'
import { deviceZone, nowIn } from './zone'
import type { AppState, Skip, Task, TaskInput } from './types'

const STORAGE_KEY = 'smarttask.v1'

const EMPTY: AppState = { tasks: [], completions: [], dice: null }

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as Partial<AppState>
    return {
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      completions: Array.isArray(parsed.completions) ? parsed.completions : [],
      dice: parsed.dice ?? null,
      skips: Array.isArray(parsed.skips) ? parsed.skips : [],
    }
  } catch {
    return EMPTY
  }
}

function onDay(task: Task, day: string): boolean {
  if (task.repeat === 'daily') return true
  if (task.repeat === 'weekly') return weekdayIndex(task.createdDate) === weekdayIndex(day)
  return task.dueDate === day
}

/**
 * The heart of the app: a task never stays behind.
 * A one time task that missed its day moves to the next open day. A task
 * whose planned hour and minutes are gone today moves to tomorrow, so no
 * slot ever shows work that is already in the past.
 */
export function rollForward(state: AppState, today: string, minutesNow: number): AppState {
  const hour = Math.floor(minutesNow / 60)
  const week = isoWeekKey(parseDay(today))
  const skips = state.skips ?? []
  const keptSkips = skips.filter((skip) => skip.day >= today)
  const newSkips: Skip[] = []
  const done = (taskId: string) =>
    state.completions.some((entry) => entry.taskId === taskId && entry.day === today)
  const skipped = (taskId: string) =>
    keptSkips.some((skip) => skip.taskId === taskId && skip.day === today) ||
    newSkips.some((skip) => skip.taskId === taskId)

  const items: DayItem[] = state.tasks
    .filter((task) => onDay(task, today) && !skipped(task.id))
    .map((task) => ({ task, done: done(task.id) }))
  const diceId = state.dice?.week === week ? state.dice.taskId : undefined
  const plan = buildDayPlan(items, diceId, readHabits(state.completions, state.tasks))

  const finishes = new Map<string, number>()
  for (const block of plan) {
    if (block.kind === 'task') finishes.set(block.item.task.id, block.start + block.minutes)
  }

  let changed = keptSkips.length !== skips.length
  const tasks = state.tasks.map((task) => {
    // A repeat cannot move its day, so the whole part of the day has to pass
    // before its instance is pushed past today.
    if (task.repeat !== 'none') {
      if (!onDay(task, today) || done(task.id) || skipped(task.id)) return task
      if (!hasSlotPassed(task.slot, hour)) return task
      changed = true
      newSkips.push({ taskId: task.id, day: today })
      return { ...task, pushes: task.pushes + 1 }
    }

    if (task.dueDate < today) {
      changed = true
      const target = hasSlotPassed(task.slot, hour) ? addDays(today, 1) : today
      return { ...task, dueDate: target, pushes: task.pushes + 1 }
    }

    if (task.dueDate !== today || done(task.id)) return task

    const finish = finishes.get(task.id)
    const past = finish === undefined ? hasSlotPassed(task.slot, hour) : finish <= minutesNow
    if (!past) return task

    changed = true
    return { ...task, dueDate: addDays(today, 1), pushes: task.pushes + 1 }
  })

  if (!changed) return state
  return { ...state, tasks, skips: [...keptSkips, ...newSkips] }
}

function nextDayForSlot(slot: Task['slot'], today: string, hour: number): string {
  return hasSlotPassed(slot, hour) ? addDays(today, 1) : today
}

export interface DayItem {
  task: Task
  done: boolean
}

export function useSmartTask() {
  const zone = useMemo(() => deviceZone(), [])
  const [now, setNow] = useState(() => new Date())
  const parts = nowIn(zone, now)
  const today = parts.day
  const week = isoWeekKey(parseDay(today))

  const [state, setState] = useState<AppState>(() => {
    const start = nowIn(zone, new Date())
    return rollForward(loadState(), start.day, start.hour * 60 + start.minute)
  })

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])

  // Runs again when a task's own time passes, so nothing past stays on view.
  useEffect(() => {
    setState((current) => rollForward(current, today, parts.hour * 60 + parts.minute))
  }, [today, parts.hour, parts.minute])

  // Pick one task at random each week. It gets extra attention for that week.
  useEffect(() => {
    if (state.tasks.length === 0) {
      if (state.dice) setState((current) => ({ ...current, dice: null }))
      return
    }
    if (state.dice?.week === week && state.tasks.some((task) => task.id === state.dice!.taskId)) {
      return
    }
    const pick = state.tasks[Math.floor(Math.random() * state.tasks.length)]
    setState((current) => ({ ...current, dice: { week, taskId: pick.id } }))
  }, [state.tasks, state.dice, week])

  const addTask = useCallback(
    (input: TaskInput) => {
    const created = new Date()
    const createdParts = nowIn(zone, created)
    const task: Task = {
      id: crypto.randomUUID(),
      title: input.title.trim(),
      description: input.description.trim() || undefined,
      minutes: input.minutes,
      slot: input.slot,
      repeat: input.repeat,
      dueDate: nextDayForSlot(input.slot, createdParts.day, createdParts.hour),
      createdDate: createdParts.day,
      pushes: 0,
      createdAt: created.toISOString(),
    }
    setState((current) => ({ ...current, tasks: [...current.tasks, task] }))
    },
    [zone],
  )

  const updateTask = useCallback((id: string, input: TaskInput) => {
    setState((current) => ({
      ...current,
      tasks: current.tasks.map((task) =>
        task.id === id
          ? {
              ...task,
              title: input.title.trim(),
              description: input.description.trim() || undefined,
              minutes: input.minutes,
              slot: input.slot,
              repeat: input.repeat,
            }
          : task,
      ),
    }))
  }, [])

  const deleteTask = useCallback((id: string) => {
    setState((current) => ({
      ...current,
      tasks: current.tasks.filter((task) => task.id !== id),
      completions: current.completions.filter((entry) => entry.taskId !== id),
      dice: current.dice?.taskId === id ? null : current.dice,
      skips: (current.skips ?? []).filter((skip) => skip.taskId !== id),
    }))
  }, [])

  const toggleDone = useCallback((id: string, day: string) => {
    setState((current) => {
      const exists = current.completions.some((entry) => entry.taskId === id && entry.day === day)
      return {
        ...current,
        completions: exists
          ? current.completions.filter((entry) => !(entry.taskId === id && entry.day === day))
          : [...current.completions, { taskId: id, day }],
      }
    })
  }, [])

  /** Move a task to the next day by hand. */
  const sendToTomorrow = useCallback((id: string, fromDay: string) => {
    setState((current) => ({
      ...current,
      tasks: current.tasks.map((task) =>
        task.id === id ? { ...task, dueDate: addDays(fromDay, 1), pushes: task.pushes + 1 } : task,
      ),
    }))
  }, [])

  /** Put a whole backup in place of the current list. */
  const replaceState = useCallback(
    (next: AppState) => {
      const current = nowIn(zone, new Date())
      setState(rollForward(next, current.day, current.hour * 60 + current.minute))
    },
    [zone],
  )

  const sendToToday = useCallback(
    (id: string) => {
      const target = nowIn(zone, new Date()).day
      setState((current) => ({
        ...current,
        tasks: current.tasks.map((task) => (task.id === id ? { ...task, dueDate: target } : task)),
      }))
    },
    [zone],
  )

  const tasksForDay = useCallback(
    (day: string): DayItem[] =>
      state.tasks
        .filter((task) => onDay(task, day))
        .filter(
          (task) =>
            !(state.skips ?? []).some((skip) => skip.taskId === task.id && skip.day === day),
        )
        .sort(
          (a, b) => slotOrder(a.slot) - slotOrder(b.slot) || a.createdAt.localeCompare(b.createdAt),
        )
        .map((task) => ({
          task,
          done: state.completions.some((entry) => entry.taskId === task.id && entry.day === day),
        })),
    [state.tasks, state.completions, state.skips],
  )

  const plansForDay = useCallback(
    (day: string): Task[] =>
      state.tasks
        .filter((task) => onDay(task, day))
        .filter(
          (task) =>
            !(state.skips ?? []).some((skip) => skip.taskId === task.id && skip.day === day),
        )
        .sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot)),
    [state.tasks, state.skips],
  )

  const diceTask = state.tasks.find(
    (task) => state.dice?.week === week && task.id === state.dice.taskId,
  )
  const diceDoneThisWeek = diceTask
    ? state.completions.some((entry) => entry.taskId === diceTask.id && dayInWeek(entry.day, week))
    : false

  const doneThisWeek = (id: string) =>
    state.completions.some((entry) => entry.taskId === id && dayInWeek(entry.day, week))

  return {
    now,
    today,
    week,
    zone,
    zoneLabel: parts.zoneLabel,
    minutesNow: parts.hour * 60 + parts.minute,
    period: slotForHour(parts.hour),
    tasks: state.tasks,
    completions: state.completions,
    dice: state.dice,
    skips: state.skips ?? [],
    diceTask,
    diceDoneThisWeek,
    doneThisWeek,
    tasksForDay,
    plansForDay,
    addTask,
    updateTask,
    deleteTask,
    toggleDone,
    sendToTomorrow,
    sendToToday,
    replaceState,
  }
}
