import type { Slot } from './date'

export type { Slot }

/** none = one time, daily = every day, weekly = same weekday each week */
export type Repeat = 'none' | 'daily' | 'weekly'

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
  createdAt: string
}

export interface Completion {
  taskId: string
  day: string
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
}

export interface TaskInput {
  title: string
  description: string
  minutes: number
  slot: Slot
  repeat: Repeat
}
