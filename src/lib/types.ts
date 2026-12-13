import type { Slot } from './date'

export type { Slot }

/**
 * none = one time. The others come back on their own schedule.
 * weekly = the weekday of the created day, monthly = its day of the month,
 * yearly = its day and month. hourly and halfHourly give one instance at a
 * time inside the chosen slot.
 */
export type Repeat =
  | 'none'
  | 'halfHourly'
  | 'hourly'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'

export type StepUnit = 'minute' | 'hour' | 'day' | 'week' | 'month'

/**
 * What a one time task does after you finish it.
 * complete = it leaves the list and stays in your done history.
 * keep = it stays on the list, marked done.
 * Both never move on to another day.
 */
export type FinishMode = 'complete' | 'keep'

/** A length of time, used to say when a task comes back. */
export interface Step {
  amount: number
  unit: StepUnit
}

/**
 * The days a task may show on. What each end means depends on the repeat:
 * weekly uses a weekday, monthly a day of the month, the rest month and day.
 */
export interface Window {
  from: number
  to: number
}

/**
 * A break the user sets: work hours, lunch, a day off, a holiday.
 * A whole day break runs from 0 to 1440.
 */
export interface FixedBreak {
  id: string
  label: string
  /** Weekdays, Monday first 0 to 6. */
  days: number[]
  /** Minutes from midnight. */
  from: number
  to: number
  /** Only these dates. Missing means every week. */
  dateFrom?: string
  dateTo?: string
}

/** How the app places its own breaks between tasks. */
export interface BreakPlan {
  /** At least this many breaks a day. */
  minCount: number
  /** At most this many breaks a day. */
  maxCount: number
  /** Shortest break, in minutes. */
  minMinutes: number
  /** Longest break, in minutes. */
  maxMinutes: number
}

export interface Task {
  id: string
  title: string
  /** Free note about the task. Not used by the schedule. */
  description?: string
  minutes: number
  slot: Slot
  repeat: Repeat
  /** Day the task is planned on. Used by one time tasks. */
  dueDate: string
  /** Day the task was created. Used by weekly tasks. */
  createdDate: string
  /** How many times the task moved to a later day. */
  pushes: number
  /** Older setting, kept so old saved tasks still load. */
  pushEvery?: number
  /** How long after you finish it the task comes back. */
  doneStep?: Step
  /** How far a missed task moves on. */
  missStep?: Step
  /** The exact next moment this repeat task may show again. */
  showAt?: { day: string; minute: number }
  /** Days the task only shows on, for seasonal and dated tasks. */
  window?: Window
  /** Weekdays the task may show on, Monday first 0 to 6. Missing means any day. */
  days?: number[]
  /** One time tasks only: what happens after you finish it. */
  finishMode?: FinishMode
  /** The day a one time task was finished. It does not move on after this. */
  finishedOn?: string
  createdAt: string
}

export interface Completion {
  taskId: string
  day: string
  /** How many instances of an hourly task are done. */
  count?: number
}

/** A repeat task that does not happen on this day, because its time went. */
export interface Skip {
  taskId: string
  day: string
}

export interface DicePick {
  week: string
  taskId: string
}

export interface AppState {
  tasks: Task[]
  completions: Completion[]
  dice: DicePick | null
  /** Days a repeat task was pushed past. */
  skips?: Skip[]
  /** Breaks the user set. */
  breaks?: FixedBreak[]
  /** How the app places its own breaks. */
  breakPlan?: BreakPlan
}

export interface TaskInput {
  title: string
  description: string
  minutes: number
  slot: Slot
  repeat: Repeat
  doneStep: Step
  missStep: Step
  window?: Window
  days?: number[]
  finishMode?: FinishMode
}
