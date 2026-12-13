import { addDays, dayOfMonth, monthOf, weekPosition, WEEKDAY_SHORT } from './date'
import type { Repeat, Window } from './types'

/** What the two ends of a window mean for a repeat. */
export type WindowUnit = 'dayOfMonth' | 'weekday' | 'monthDay'

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** A one time task has its own day, so it needs no window. */
export function windowUnit(repeat: Repeat): WindowUnit | null {
  if (repeat === 'none') return null
  if (repeat === 'monthly') return 'dayOfMonth'
  if (repeat === 'weekly') return 'weekday'
  return 'monthDay'
}

function valueOf(unit: WindowUnit, day: string): number {
  if (unit === 'weekday') return weekPosition(day)
  if (unit === 'dayOfMonth') return dayOfMonth(day)
  // Month and day in one number, for example 1 November is 1001.
  return monthOf(day) * 100 + dayOfMonth(day)
}

/** True when the day is inside the window. A window may wrap a month or a year. */
export function inWindow(window: Window, repeat: Repeat, day: string): boolean {
  const unit = windowUnit(repeat)
  if (!unit) return true
  const value = valueOf(unit, day)
  const { from, to } = window
  return from <= to ? value >= from && value <= to : value >= from || value <= to
}

/** A window of about one month, starting on this day. */
export function defaultWindow(repeat: Repeat, today: string): Window {
  const unit = windowUnit(repeat) ?? 'monthDay'
  return { from: valueOf(unit, today), to: valueOf(unit, addDays(today, 30)) }
}

/** Keep both ends inside the range the unit allows. */
export function cleanWindow(window: Window, repeat: Repeat): Window {
  const unit = windowUnit(repeat) ?? 'monthDay'
  const max = unit === 'weekday' ? 6 : unit === 'dayOfMonth' ? 31 : 1131
  const min = unit === 'weekday' ? 0 : 1
  const clamp = (value: number) => Math.min(max, Math.max(min, Math.round(value)))
  return { from: clamp(window.from), to: clamp(window.to) }
}

function monthDayText(value: number): string {
  return `${value % 100} ${MONTH_NAMES[Math.floor(value / 100)] ?? 'January'}`
}

/** Short text for a window, for example "1 November to 25 December". */
export function windowText(window: Window, repeat: Repeat): string {
  const unit = windowUnit(repeat)
  if (!unit) return 'any day'
  if (unit === 'weekday') return `${WEEKDAY_SHORT[window.from]} to ${WEEKDAY_SHORT[window.to]}`
  if (unit === 'dayOfMonth') return `day ${window.from} to ${window.to} of the month`
  return `${monthDayText(window.from)} to ${monthDayText(window.to)}`
}
