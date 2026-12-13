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

export function weekdayIndex(key: string): number {
  return parseDay(key).getDay()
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

/** True when the slot window of that slot is already in the past for this date. */
export function hasSlotPassed(slot: Slot, now: Date): boolean {
  return now.getHours() >= slotEndHour(slot)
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
