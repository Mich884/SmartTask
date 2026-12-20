import { dayKey } from './date'
import { repeatStep } from './step'
import { cleanWindow } from './window'
import { DEFAULT_BREAK_PLAN, cleanBreak, cleanBreakPlan } from './break'
import type {
  AppState,
  Completion,
  DicePick,
  FixedBreak,
  Repeat,
  Skip,
  Step,
  StepUnit,
  Task,
  Window,
} from './types'

const UNITS: StepUnit[] = ['minute', 'hour', 'day', 'week', 'month']

function cleanStep(raw: unknown, fallback: Step): Step {
  if (!raw || typeof raw !== 'object') return fallback
  const value = raw as Record<string, unknown>
  const amount = typeof value.amount === 'number' ? Math.round(value.amount) : fallback.amount
  const unit =
    typeof value.unit === 'string' && UNITS.includes(value.unit as StepUnit)
      ? (value.unit as StepUnit)
      : fallback.unit
  return { amount: Math.min(99, Math.max(1, amount)), unit }
}

function cleanDates(raw: unknown, repeat: Repeat): Window | undefined {
  if (repeat === 'none' || !raw || typeof raw !== 'object') return undefined
  const value = raw as Record<string, unknown>
  if (typeof value.from !== 'number' || typeof value.to !== 'number') return undefined
  if (!Number.isFinite(value.from) || !Number.isFinite(value.to)) return undefined
  return cleanWindow({ from: value.from, to: value.to }, repeat)
}

const REPEATS = ['none', 'halfHourly', 'hourly', 'daily', 'weekly', 'monthly', 'yearly']

/** Weekdays the task may show on, Monday first. Missing means any day. */
function cleanDays(raw: unknown, repeat: Repeat): number[] | undefined {
  if (repeat === 'none' || !Array.isArray(raw)) return undefined
  const days = [
    ...new Set(
      raw
        .filter((day): day is number => typeof day === 'number' && day >= 0 && day <= 6)
        .map((day) => Math.round(day)),
    ),
  ].sort((a, b) => a - b)
  return days.length > 0 && days.length < 7 ? days : undefined
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** Keep only what the app can use, so a broken file cannot break the app. */
function cleanTask(raw: unknown, today: string): Task | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = text(value.title)
  if (!title) return null

  const slot = value.slot === 'afternoon' ? 'afternoon' : value.slot === 'evening' ? 'evening' : 'morning'
  const repeat: Repeat =
    typeof value.repeat === 'string' && REPEATS.includes(value.repeat)
      ? (value.repeat as Repeat)
      : 'none'
  const minutes =
    typeof value.minutes === 'number' && value.minutes > 0 ? Math.round(value.minutes) : 15
  const dueDate = text(value.dueDate)
  const createdDate = text(value.createdDate)
  const createdAt = text(value.createdAt)
  const description = text(value.description)
  const base = repeatStep(repeat)
  const showAtValue =
    value.showAt && typeof value.showAt === 'object'
      ? (value.showAt as Record<string, unknown>)
      : null
  const showAtDay = showAtValue ? text(showAtValue.day) : ''
  const showAtMinute = showAtValue && typeof showAtValue.minute === 'number' ? showAtValue.minute : 0

  return {
    id: text(value.id) || crypto.randomUUID(),
    title: title.slice(0, 80),
    description: description ? description.slice(0, 1500) : undefined,
    minutes,
    slot,
    repeat,
    dueDate: DATE.test(dueDate) ? dueDate : today,
    createdDate: DATE.test(createdDate) ? createdDate : today,
    pushes: typeof value.pushes === 'number' && value.pushes > 0 ? Math.round(value.pushes) : 0,
    doneStep: cleanStep(value.doneStep, base),
    missStep: cleanStep(value.missStep, base),
    window: cleanDates(value.window, repeat),
    days: cleanDays(value.days, repeat),
    finishMode:
      repeat === 'none' ? (value.finishMode === 'keep' ? 'keep' : 'complete') : undefined,
    finishedOn:
      repeat === 'none' && DATE.test(text(value.finishedOn)) ? text(value.finishedOn) : undefined,
    showAt: DATE.test(showAtDay)
      ? { day: showAtDay, minute: Math.min(24 * 60 - 1, Math.max(0, Math.round(showAtMinute))) }
      : undefined,
    createdAt: createdAt || new Date().toISOString(),
  }
}

function cleanSkip(raw: unknown): Skip | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const taskId = text(value.taskId)
  const day = text(value.day)
  if (!taskId || !DATE.test(day)) return null
  return { taskId, day }
}

function cleanCompletion(raw: unknown): Completion | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const taskId = text(value.taskId)
  const day = text(value.day)
  if (!taskId || !DATE.test(day)) return null
  return { taskId, day }
}

/** Read a backup file. Returns null when the file is not a SmartTask backup. */
export function parseBackup(raw: string): AppState | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== 'object') return null

  const value = data as Record<string, unknown>
  if (!Array.isArray(value.tasks)) return null

  const today = dayKey(new Date())
  const tasks = value.tasks
    .map((item) => cleanTask(item, today))
    .filter((task): task is Task => task !== null)
  const kept = new Set(tasks.map((task) => task.id))

  const completions = Array.isArray(value.completions)
    ? value.completions
        .map(cleanCompletion)
        .filter((entry): entry is Completion => entry !== null && kept.has(entry.taskId))
    : []

  const diceValue =
    value.dice && typeof value.dice === 'object' ? (value.dice as Record<string, unknown>) : null
  const diceTaskId = diceValue ? text(diceValue.taskId) : ''
  const diceWeek = diceValue ? text(diceValue.week) : ''
  const dice: DicePick | null =
    diceWeek && diceTaskId && kept.has(diceTaskId) ? { week: diceWeek, taskId: diceTaskId } : null

  const skips = Array.isArray(value.skips)
    ? value.skips
        .map(cleanSkip)
        .filter((skip): skip is Skip => skip !== null && kept.has(skip.taskId))
    : []

  const breaks = Array.isArray(value.breaks)
    ? value.breaks.map(cleanBreak).filter((offer): offer is FixedBreak => offer !== null)
    : []

  return {
    tasks,
    completions,
    dice,
    skips,
    breaks,
    breakPlan: cleanBreakPlan(value.breakPlan ?? DEFAULT_BREAK_PLAN),
  }
}

/** Save the whole list to a file in the downloads folder. Returns the file name. */
export function downloadBackup(state: AppState): string {
  const payload = {
    app: 'SmartTask',
    version: 1,
    savedAt: new Date().toISOString(),
    tasks: state.tasks,
    completions: state.completions,
    dice: state.dice,
    skips: state.skips ?? [],
    breaks: state.breaks ?? [],
    breakPlan: state.breakPlan ?? DEFAULT_BREAK_PLAN,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const name = `smarttask-${dayKey(new Date())}.json`
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  return name
}
