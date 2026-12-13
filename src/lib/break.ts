import { parseDay, WEEKDAY_SHORT, weekPosition } from './date'
import type { BreakPlan, FixedBreak } from './types'

/** How the app places its own breaks until the user changes it. */
export const DEFAULT_BREAK_PLAN: BreakPlan = {
  minCount: 1,
  maxCount: 4,
  minMinutes: 5,
  maxMinutes: 15,
}

export const WHOLE_DAY = 24 * 60

/** Every weekday, Monday first. */
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** A length of the day, in minutes from midnight. */
export interface Span {
  from: number
  to: number
}

/** A break as the calendar draws it. */
export interface BreakBlock extends Span {
  label: string
}

function clamp(value: unknown, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(0, Math.round(value)))
}

/** Read one break from a file or from storage. Returns null when it is of no use. */
export function cleanBreak(raw: unknown): FixedBreak | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const from = clamp(value.from, WHOLE_DAY, 12 * 60)
  const to = clamp(value.to, WHOLE_DAY, 13 * 60)
  if (to <= from) return null
  const label = typeof value.label === 'string' ? value.label.trim().slice(0, 40) : ''
  const days = Array.isArray(value.days)
    ? [
        ...new Set(
          value.days
            .filter((day): day is number => typeof day === 'number' && day >= 0 && day <= 6)
            .map((day) => Math.round(day)),
        ),
      ].sort((a, b) => a - b)
    : []
  const dateFrom = typeof value.dateFrom === 'string' && DATE.test(value.dateFrom) ? value.dateFrom : undefined
  const dateTo = typeof value.dateTo === 'string' && DATE.test(value.dateTo) ? value.dateTo : undefined
  const dated = dateFrom && dateTo && dateTo >= dateFrom
  return {
    id: typeof value.id === 'string' && value.id ? value.id : crypto.randomUUID(),
    label: label || 'Break',
    days: days.length > 0 ? days : ALL_DAYS,
    from,
    to,
    dateFrom: dated ? dateFrom : undefined,
    dateTo: dated ? dateTo : undefined,
  }
}

/** Keep the automatic break range inside what the app can use. */
export function cleanBreakPlan(raw: unknown): BreakPlan {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const minCount = clamp(value.minCount, 8, DEFAULT_BREAK_PLAN.minCount)
  const maxCount = Math.max(minCount, clamp(value.maxCount, 8, DEFAULT_BREAK_PLAN.maxCount))
  const minMinutes = clamp(value.minMinutes, 120, DEFAULT_BREAK_PLAN.minMinutes)
  const maxMinutes = Math.max(minMinutes, clamp(value.maxMinutes, 120, DEFAULT_BREAK_PLAN.maxMinutes))
  return { minCount, maxCount, minMinutes, maxMinutes }
}

function mergeSpans(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.from - b.from)
  const out: Span[] = []
  for (const span of sorted) {
    const last = out[out.length - 1]
    if (last && span.from <= last.to) last.to = Math.max(last.to, span.to)
    else out.push({ ...span })
  }
  return out
}

/** True when this break covers the day. */
function onThisDay(offer: FixedBreak, day: string): boolean {
  if (!offer.days.includes(weekPosition(day))) return false
  if (offer.dateFrom && offer.dateTo) return day >= offer.dateFrom && day <= offer.dateTo
  return true
}

/** The times of this day that a break takes, joined where they touch. */
export function breaksOn(breaks: FixedBreak[], day: string): Span[] {
  return mergeSpans(
    breaks.filter((offer) => onThisDay(offer, day)).map(({ from, to }) => ({ from, to })),
  )
}

/** The breaks of this day, each with its name, for the calendar. */
export function breakBlocks(breaks: FixedBreak[], day: string): BreakBlock[] {
  return breaks
    .filter((offer) => onThisDay(offer, day))
    .map(({ from, to, label }) => ({ from, to, label }))
}

/**
 * Move a start out of the breaks. A task may not start inside a break, nor
 * run into one.
 */
export function freeStart(start: number, minutes: number, fixed: Span[]): number {
  let next = start
  for (const span of fixed) {
    if (next < span.to && next + minutes > span.from) next = span.to
  }
  return next
}

/** True when this moment is inside a break. */
export function insideBreak(minute: number, fixed: Span[]): boolean {
  return fixed.some((span) => minute >= span.from && minute < span.to)
}

function timeText(minute: number): string {
  const hour = Math.floor(minute / 60) % 24
  const rest = Math.round(minute % 60)
  return `${String(hour).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

/** For example "Mon to Fri", or "Mon, Wed, Fri". */
export function daysText(days: number[]): string {
  if (days.length === 0 || days.length === 7) return 'Every day'
  const sorted = [...days].sort((a, b) => a - b)
  const inRow = sorted.every((day, index) => day === index)
  if (inRow && sorted.length > 1) {
    return `${WEEKDAY_SHORT[sorted[0]]} to ${WEEKDAY_SHORT[sorted[sorted.length - 1]]}`
  }
  return sorted.map((day) => WEEKDAY_SHORT[day]).join(', ')
}

/** For example "Mon to Fri · 09:00 – 17:00". */
export function breakText(offer: FixedBreak): string {
  const hours =
    offer.from <= 0 && offer.to >= WHOLE_DAY
      ? 'the whole day'
      : `${timeText(offer.from)} – ${timeText(offer.to)}`
  const when =
    offer.dateFrom && offer.dateTo
      ? `${parseDay(offer.dateFrom).toLocaleDateString(undefined, {
          day: 'numeric',
          month: 'short',
        })} to ${parseDay(offer.dateTo).toLocaleDateString(undefined, {
          day: 'numeric',
          month: 'short',
        })}`
      : daysText(offer.days)
  return `${when} · ${hours}`
}
