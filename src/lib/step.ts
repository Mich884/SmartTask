import { addDays, addMonths, slotStartHour, type Slot } from './date'
import type { Repeat, Step, StepUnit } from './types'

export const STEP_UNITS: StepUnit[] = ['minute', 'hour', 'day', 'week', 'month']

export const UNIT_LABEL: Record<StepUnit, string> = {
  minute: 'minute',
  hour: 'hour',
  day: 'day',
  week: 'week',
  month: 'month',
}

/** One step of the task's own repeat. A year counts as twelve months. */
export function repeatStep(repeat: Repeat): Step {
  if (repeat === 'halfHourly') return { amount: 1, unit: 'minute' }
  if (repeat === 'hourly') return { amount: 1, unit: 'hour' }
  if (repeat === 'weekly') return { amount: 1, unit: 'week' }
  if (repeat === 'monthly') return { amount: 1, unit: 'month' }
  if (repeat === 'yearly') return { amount: 12, unit: 'month' }
  return { amount: 1, unit: 'day' }
}

export interface Moment {
  /** YYYY-MM-DD */
  day: string
  /** Minutes from midnight. */
  minute: number
}

/** Move a moment forward by one step, and keep the clock time on whole days. */
export function addStep(from: Moment, step: Step, slot: Slot): Moment {
  const amount = Math.max(1, Math.round(step.amount))

  if (step.unit === 'minute' || step.unit === 'hour') {
    const total = from.minute + amount * (step.unit === 'hour' ? 60 : 1)
    return {
      day: addDays(from.day, Math.floor(total / (24 * 60))),
      minute: total % (24 * 60),
    }
  }

  const day =
    step.unit === 'week'
      ? addDays(from.day, amount * 7)
      : step.unit === 'month'
        ? addMonths(from.day, amount)
        : addDays(from.day, amount)

  return { day, minute: slotStartHour(slot) * 60 }
}

export function stepText(step: Step): string {
  const amount = Math.max(1, Math.round(step.amount))
  const unit = UNIT_LABEL[step.unit]
  return `${amount} ${unit}${amount === 1 ? '' : 's'}`
}
