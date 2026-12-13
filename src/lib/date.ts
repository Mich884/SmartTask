export type Slot = 'morning' | 'afternoon' | 'evening'

export const SLOTS: Slot[] = ['morning', 'afternoon', 'evening']

export const SLOT_LABEL: Record<Slot, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
}

export const SLOT_HINT: Record<Slot, string> = {
  morning: '6:00 – 12:00',
  afternoon: '12:00 – 17:00',
  evening: '17:00 – 22:00',
}

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseDay(key: string): Date {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, (month ?? 1) - 1, day ?? 1)
}

export function addDays(key: string, amount: number): string {
  const date = parseDay(key)
  date.setDate(date.getDate() + amount)
  return dayKey(date)
}

/** Add whole months. A 31st in a short month becomes its last day. */
export function addMonths(key: string, months: number): string {
  const date = parseDay(key)
  const wanted = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + months)
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(wanted, lastDay))
  return dayKey(date)
}

export function addYears(key: string, years: number): string {
  return addMonths(key, years * 12)
}

export function dayOfMonth(key: string): number {
  return parseDay(key).getDate()
}

export function monthOf(key: string): number {
  return parseDay(key).getMonth()
}

export function weekdayIndex(key: string): number {
  return parseDay(key).getDay()
}

/** Monday first position in the week, 0 to 6. */
export function weekPosition(key: string): number {
  return (weekdayIndex(key) + 6) % 7
}

export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function shortWeekday(key: string): string {
  return WEEKDAY_SHORT[weekPosition(key)]
}

export function dayNumber(key: string): number {
  return parseDay(key).getDate()
}

/** The seven days of the week that holds this day, Monday first. */
export function weekDays(key: string): string[] {
  const monday = addDays(key, -weekPosition(key))
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

/** Short range for a week, for example "8 – 14 Dec". */
export function formatWeekRange(days: string[]): string {
  const first = parseDay(days[0])
  const last = parseDay(days[days.length - 1])
  const month = (date: Date) => date.toLocaleDateString(undefined, { month: 'short' })
  if (first.getMonth() === last.getMonth()) {
    return `${first.getDate()} – ${last.getDate()} ${month(last)}`
  }
  return `${first.getDate()} ${month(first)} – ${last.getDate()} ${month(last)}`
}

export function formatDay(key: string): string {
  return parseDay(key).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })
}

export function relativeDay(key: string, today: string): string {
  if (key === today) return 'Today'
  if (key === addDays(today, 1)) return 'Tomorrow'
  if (key === addDays(today, -1)) return 'Yesterday'
  return formatDay(key)
}

export function slotEndHour(slot: Slot): number {
  if (slot === 'morning') return 12
  if (slot === 'afternoon') return 17
  return 22
}

/** Hour when the time slot starts. Used by the calendar view. */
export function slotStartHour(slot: Slot): number {
  if (slot === 'morning') return 6
  if (slot === 'afternoon') return 12
  return 17
}

/** True when the slot window of that slot is already in the past for this hour. */
export function hasSlotPassed(slot: Slot, hour: number): boolean {
  return hour >= slotEndHour(slot)
}

/** The time slot that holds this hour of the day. Night counts as evening. */
export function slotForHour(hour: number): Slot {
  if (hour >= 12 && hour < 17) return 'afternoon'
  if (hour >= 17 || hour < 5) return 'evening'
  return 'morning'
}

export function slotOrder(slot: Slot): number {
  return SLOTS.indexOf(slot)
}

/** ISO week key, for example 2026-W50. */
export function isoWeekKey(date: Date): string {
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const dayNumber = (target.getDay() + 6) % 7
  target.setDate(target.getDate() - dayNumber + 3)
  const firstThursday = new Date(target.getFullYear(), 0, 4)
  const firstDayNumber = (firstThursday.getDay() + 6) % 7
  firstThursday.setDate(firstThursday.getDate() - firstDayNumber + 3)
  const week = 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 24 * 3600 * 1000))
  return `${target.getFullYear()}-W${String(week).padStart(2, '0')}`
}

export function dayInWeek(key: string, week: string): boolean {
  return isoWeekKey(parseDay(key)) === week
}
