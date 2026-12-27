import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  addDays,
  dayInWeek,
  dayOfMonth,
  hasSlotPassed,
  isoWeekKey,
  monthOf,
  parseDay,
  slotEndHour,
  slotForHour,
  slotOrder,
  slotStartHour,
  weekdayIndex,
  weekPosition,
} from './date'
import { REPEAT_STEP, buildDayPlan, readHabits } from './plan'
import { DEFAULT_BREAK_PLAN, cleanBreak, cleanBreakPlan } from './break'
import { addStep, repeatStep } from './step'
import { inWindow } from './window'
import { deviceZone, nowIn } from './zone'
import type { AppState, BreakPlan, FixedBreak, Task, TaskInput } from './types'

const STORAGE_KEY = 'smarttask.v1'

const EMPTY: AppState = {
  tasks: [],
  completions: [],
  dice: null,
  skips: [],
  breaks: [],
  breakPlan: DEFAULT_BREAK_PLAN,
}

/** Older tasks have no steps yet, so give them the plain repeat. */
function upgrade(task: Task): Task {
  if (task.doneStep && task.missStep) return task
  const base = repeatStep(task.repeat)
  return {
    ...task,
    doneStep: base,
    missStep: { ...base, amount: Math.max(1, task.pushEvery ?? 1) },
  }
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as Partial<AppState>
    return {
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks.map(upgrade) : [],
      completions: Array.isArray(parsed.completions) ? parsed.completions : [],
      dice: parsed.dice ?? null,
      skips: Array.isArray(parsed.skips) ? parsed.skips : [],
      breaks: Array.isArray(parsed.breaks)
        ? parsed.breaks.map(cleanBreak).filter((offer): offer is FixedBreak => offer !== null)
        : [],
      breakPlan: cleanBreakPlan(parsed.breakPlan),
    }
  } catch {
    return EMPTY
  }
}

/** A finished one time task that left the list, kept only in the done history. */
export function isArchived(task: Task): boolean {
  return task.repeat === 'none' && Boolean(task.finishedOn) && task.finishMode !== 'keep'
}

export interface DayItem {
  task: Task
  done: boolean
  /** Instances of an hourly task that are already done today. */
  count: number
  /** Fixed start for this day, when the task is waiting for a set moment. */
  at?: number
}

/** True when the task belongs to this day, before any time of day is checked. */
export function onDay(task: Task, day: string): boolean {
  if (task.showAt && day < task.showAt.day) return false
  // A task may wait for chosen weekdays, for example only on work days.
  if (task.repeat !== 'none' && task.days && task.days.length > 0) {
    if (!task.days.includes(weekPosition(day))) return false
  }
  // A dated task stays away until its season opens, then every day counts.
  if (task.window) return inWindow(task.window, task.repeat, day)
  if (task.repeat === 'daily') return true
  if (task.repeat === 'hourly' || task.repeat === 'halfHourly') return true
  // A day choice already says when it comes back, so it replaces the day it was made.
  if (task.days && task.days.length > 0) return true
  if (task.repeat === 'weekly') return weekdayIndex(task.createdDate) === weekdayIndex(day)
  if (task.repeat === 'monthly') return dayOfMonth(task.createdDate) === dayOfMonth(day)
  if (task.repeat === 'yearly') {
    return (
      monthOf(task.createdDate) === monthOf(day) && dayOfMonth(task.createdDate) === dayOfMonth(day)
    )
  }
  return task.dueDate === day
}

/** True when no instance of an hourly task is left inside its slot today. */
function finishedForDay(item: DayItem, notBefore?: number): boolean {
  const step = REPEAT_STEP[item.task.repeat]
  if (!step) return false
  const base = slotStartHour(item.task.slot) * 60 + item.count * step
  const start = Math.max(base, notBefore ?? 0)
  return start + Math.max(item.task.minutes, 5) > slotEndHour(item.task.slot) * 60
}

/**
 * The heart of the app: a task never stays behind.
 * A one time task that missed its day moves on by its step. A repeat task
 * waits for the moment its step gives, and is never shown before it.
 */
export function rollForward(state: AppState, today: string, minutesNow: number): AppState {
  const hour = Math.floor(minutesNow / 60)
  const week = isoWeekKey(parseDay(today))
  const done = (taskId: string) =>
    state.completions.some((entry) => entry.taskId === taskId && entry.day === today)
  const countOf = (taskId: string) =>
    state.completions.find((entry) => entry.taskId === taskId && entry.day === today)?.count ?? 0

  const items: DayItem[] = state.tasks
    .filter((task) => onDay(task, today))
    .map((task) => ({
      task,
      done: done(task.id) && !REPEAT_STEP[task.repeat],
      count: countOf(task.id),
      at: task.showAt?.day === today ? task.showAt.minute : undefined,
    }))
  const diceId = state.dice?.week === week ? state.dice.taskId : undefined
  const plan = buildDayPlan(items, diceId, readHabits(state.completions, state.tasks), {
    day: today,
    breaks: state.breaks ?? [],
    breakPlan: state.breakPlan,
    notBefore: minutesNow,
  })

  const finishes = new Map<string, number>()
  for (const block of plan) {
    if (block.kind === 'task') finishes.set(block.item.task.id, block.start + block.minutes)
  }

  let changed = false
  const tasks = state.tasks.map((task) => {
    // An hourly task comes back on its own, so it is never pushed away.
    if (REPEAT_STEP[task.repeat]) return task
    // A finished one time task stays finished. It never moves on.
    if (task.finishedOn) return task

    const finish = finishes.get(task.id)
    const past = finish === undefined ? hasSlotPassed(task.slot, hour) : finish <= minutesNow
    const missStep = task.missStep ?? repeatStep(task.repeat)

    if (task.repeat !== 'none') {
      if (done(task.id) || !onDay(task, today) || !past) return task
      changed = true
      return {
        ...task,
        showAt: addStep({ day: today, minute: minutesNow }, missStep, task.slot),
        pushes: task.pushes + 1,
      }
    }

    if (task.dueDate < today) {
      changed = true
      const next = addStep({ day: today, minute: minutesNow }, missStep, task.slot)
      return {
        ...task,
        dueDate: hasSlotPassed(task.slot, hour) ? next.day : today,
        pushes: task.pushes + 1,
      }
    }

    if (task.dueDate !== today || done(task.id) || !past) return task

    changed = true
    const next = addStep({ day: today, minute: minutesNow }, missStep, task.slot)
    return {
      ...task,
      dueDate: next.day > today ? next.day : addDays(today, 1),
      pushes: task.pushes + 1,
    }
  })

  return changed ? { ...state, tasks } : state
}

function nextDayForSlot(slot: Task['slot'], today: string, hour: number): string {
  return hasSlotPassed(slot, hour) ? addDays(today, 1) : today
}

export function useSmartTask() {
  const zone = useMemo(() => deviceZone(), [])
  const [now, setNow] = useState(() => new Date())
  const parts = nowIn(zone, now)
  const today = parts.day
  const minutesNow = parts.hour * 60 + parts.minute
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
    setState((current) => rollForward(current, today, minutesNow))
  }, [today, minutesNow])

  // Pick one task at random each week. It gets extra attention for that week.
  useEffect(() => {
    const live = state.tasks.filter((task) => !isArchived(task))
    if (live.length === 0) {
      if (state.dice) setState((current) => ({ ...current, dice: null }))
      return
    }
    if (state.dice?.week === week && live.some((task) => task.id === state.dice!.taskId)) {
      return
    }
    const pick = live[Math.floor(Math.random() * live.length)]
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
        finishMode: input.repeat === 'none' ? (input.finishMode ?? 'complete') : undefined,
        doneStep: input.doneStep,
        missStep: input.missStep,
        window: input.window,
        days: input.days && input.days.length > 0 ? [...input.days].sort() : undefined,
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
              finishMode: input.repeat === 'none' ? (input.finishMode ?? 'complete') : undefined,
              doneStep: input.doneStep,
              missStep: input.missStep,
              window: input.window,
              days: input.days && input.days.length > 0 ? [...input.days].sort() : undefined,
              showAt: task.slot === input.slot ? task.showAt : undefined,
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

  const toggleDone = useCallback(
    (id: string, day: string) => {
      setState((current) => {
        const task = current.tasks.find((item) => item.id === id)
        if (!task) return current
        const exists = current.completions.some(
          (entry) => entry.taskId === id && entry.day === day,
        )
        const step = REPEAT_STEP[task.repeat]

        // One instance at a time: a tick finishes one, and the next one shows.
        if (step) {
          return {
            ...current,
            completions: exists
              ? current.completions.map((entry) =>
                  entry.taskId === id && entry.day === day
                    ? { ...entry, count: (entry.count ?? 0) + 1 }
                    : entry,
                )
              : [...current.completions, { taskId: id, day, count: 1 }],
          }
        }

        const nowParts = nowIn(zone, new Date())
        const showAt =
          !exists && task.repeat !== 'none'
            ? addStep(
                { day, minute: nowParts.hour * 60 + nowParts.minute },
                task.doneStep ?? repeatStep(task.repeat),
                task.slot,
              )
            : undefined

        return {
          ...current,
          tasks: current.tasks.map((item) => {
            if (item.id !== id) return item
            // A finished one time task records its day, so it never moves on.
            // It keeps its time on the clock, so it stays in place as done.
            if (item.repeat === 'none') {
              return { ...item, finishedOn: exists ? undefined : day }
            }
            return { ...item, showAt: exists ? undefined : showAt }
          }),
          completions: exists
            ? current.completions.filter((entry) => !(entry.taskId === id && entry.day === day))
            : [...current.completions, { taskId: id, day }],
        }
      })
    },
    [zone],
  )

  /** Move a task to the next day by hand. */
  const sendToTomorrow = useCallback((id: string, fromDay: string) => {
    setState((current) => ({
      ...current,
      tasks: current.tasks.map((task) =>
        task.id === id
          ? {
              ...task,
              dueDate: addDays(fromDay, 1),
              showAt: { day: addDays(fromDay, 1), minute: slotStartHour(task.slot) * 60 },
              pushes: task.pushes + 1,
            }
          : task,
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

  /** Keep the breaks and the way the app places its own breaks. */
  const saveSettings = useCallback((breaks: FixedBreak[], breakPlan: BreakPlan) => {
    setState((current) => ({ ...current, breaks, breakPlan: cleanBreakPlan(breakPlan) }))
  }, [])

  const sendToToday = useCallback(
    (id: string) => {
      const target = nowIn(zone, new Date()).day
      setState((current) => ({
        ...current,
        tasks: current.tasks.map((task) =>
          task.id === id ? { ...task, dueDate: target, showAt: undefined, finishedOn: undefined } : task,
        ),
      }))
    },
    [zone],
  )

  const tasksForDay = useCallback(
    (day: string): DayItem[] =>
      state.tasks
        .filter((task) => !isArchived(task) && onDay(task, day))
        .sort(
          (a, b) => slotOrder(a.slot) - slotOrder(b.slot) || a.createdAt.localeCompare(b.createdAt),
        )
        .map((task) => {
          const entry = state.completions.find(
            (item) => item.taskId === task.id && item.day === day,
          )
          return {
            task,
            done: Boolean(entry) && !REPEAT_STEP[task.repeat],
            count: entry?.count ?? 0,
            at: task.showAt?.day === day ? task.showAt.minute : undefined,
          }
        })
        .filter((item) => !finishedForDay(item, day === today ? minutesNow : undefined)),
    [state.tasks, state.completions, today, minutesNow],
  )

  const plansForDay = useCallback(
    (day: string): Task[] =>
      state.tasks
        .filter((task) => onDay(task, day))
        .sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot)),
    [state.tasks],
  )

  const diceTask = state.tasks.find(
    (task) =>
      state.dice?.week === week && task.id === state.dice.taskId && !isArchived(task),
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
    minutesNow,
    period: slotForHour(parts.hour),
    tasks: state.tasks,
    completions: state.completions,
    dice: state.dice,
    skips: state.skips ?? [],
    diceTask,
    diceDoneThisWeek,
    doneThisWeek,
    breaks: state.breaks ?? [],
    breakPlan: state.breakPlan ?? DEFAULT_BREAK_PLAN,
    tasksForDay,
    plansForDay,
    addTask,
    updateTask,
    deleteTask,
    saveSettings,
    toggleDone,
    sendToTomorrow,
    sendToToday,
    replaceState,
  }
}
