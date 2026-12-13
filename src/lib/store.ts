import { useCallback, useEffect, useState } from 'react'
import {
  addDays,
  dayInWeek,
  dayKey,
  hasSlotPassed,
  isoWeekKey,
  slotOrder,
  weekdayIndex,
} from './date'
import type { AppState, Task, TaskInput } from './types'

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
    }
  } catch {
    return EMPTY
  }
}

/**
 * The heart of the app: a task never stays behind.
 * A one time task that missed its day moves to the next open
 * day and time slot, and counts how often it moved.
 */
export function rollForward(state: AppState, now: Date): AppState {
  const today = dayKey(now)
  let changed = false

  const tasks = state.tasks.map((task) => {
    if (task.repeat !== 'none' || task.dueDate >= today) return task
    changed = true
    const target = hasSlotPassed(task.slot, now) ? addDays(today, 1) : today
    return { ...task, dueDate: target, pushes: task.pushes + 1 }
  })

  return changed ? { ...state, tasks } : state
}

function nextDayForSlot(slot: Task['slot'], now: Date): string {
  const today = dayKey(now)
  return hasSlotPassed(slot, now) ? addDays(today, 1) : today
}

export interface DayItem {
  task: Task
  done: boolean
}

export function useSmartTask() {
  const [now, setNow] = useState(() => new Date())
  const [state, setState] = useState<AppState>(() => rollForward(loadState(), new Date()))

  const today = dayKey(now)
  const week = isoWeekKey(now)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    setState((current) => rollForward(current, new Date()))
  }, [today])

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

  const addTask = useCallback((input: TaskInput) => {
    const created = new Date()
    const task: Task = {
      id: crypto.randomUUID(),
      title: input.title.trim(),
      description: input.description.trim() || undefined,
      minutes: input.minutes,
      slot: input.slot,
      repeat: input.repeat,
      dueDate: nextDayForSlot(input.slot, created),
      createdDate: dayKey(created),
      pushes: 0,
      createdAt: created.toISOString(),
    }
    setState((current) => ({ ...current, tasks: [...current.tasks, task] }))
  }, [])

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
  const replaceState = useCallback((next: AppState) => {
    setState(rollForward(next, new Date()))
  }, [])

  const sendToToday = useCallback((id: string) => {
    const target = dayKey(new Date())
    setState((current) => ({
      ...current,
      tasks: current.tasks.map((task) => (task.id === id ? { ...task, dueDate: target } : task)),
    }))
  }, [])

  const tasksForDay = useCallback(
    (day: string): DayItem[] =>
      state.tasks
        .filter((task) => {
          if (task.repeat === 'daily') return true
          if (task.repeat === 'weekly') return weekdayIndex(task.createdDate) === weekdayIndex(day)
          return task.dueDate === day
        })
        .sort(
          (a, b) => slotOrder(a.slot) - slotOrder(b.slot) || a.createdAt.localeCompare(b.createdAt),
        )
        .map((task) => ({
          task,
          done: state.completions.some((entry) => entry.taskId === task.id && entry.day === day),
        })),
    [state.tasks, state.completions],
  )

  const plansForDay = useCallback(
    (day: string): Task[] =>
      state.tasks
        .filter((task) => {
          if (task.repeat === 'daily') return true
          if (task.repeat === 'weekly') return weekdayIndex(task.createdDate) === weekdayIndex(day)
          return task.dueDate === day
        })
        .sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot)),
    [state.tasks],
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
    tasks: state.tasks,
    completions: state.completions,
    dice: state.dice,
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
