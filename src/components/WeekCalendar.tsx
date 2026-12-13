import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import {
  addDays,
  dayNumber,
  formatWeekRange,
  shortWeekday,
  slotStartHour,
  weekDays,
} from '../lib/date'
import type { DayItem } from '../lib/store'
import type { Task } from '../lib/types'

/** Rows of the grid: 6:00 up to 21:00. Every time slot starts inside this range. */
const HOURS = Array.from({ length: 16 }, (_, index) => index + 6)

interface Props {
  today: string
  diceId?: string
  itemsForDay: (day: string) => DayItem[]
  onOpen: (task: Task) => void
}

export default function WeekCalendar({ today, diceId, itemsForDay, onOpen }: Props) {
  const [offset, setOffset] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const days = useMemo(() => weekDays(addDays(today, offset * 7)), [today, offset])
  const columns = days.map((day) => itemsForDay(day))
  const planned = columns.reduce((total, items) => total + items.length, 0)

  // On a phone the week is wider than the screen, so bring today into view.
  useEffect(() => {
    const container = scrollRef.current
    const index = days.indexOf(today)
    if (!container || index < 0) return
    const width = container.querySelector<HTMLElement>('.cal-day')?.offsetWidth ?? 88
    const hourColumn = 40
    container.scrollLeft = Math.max(
      0,
      index * width + hourColumn - (container.clientWidth - width) / 2,
    )
  }, [days, today])

  return (
    <section className="week-cal">
      <div className="cal-head">
        <button className="cal-nav" aria-label="Week before" onClick={() => setOffset(offset - 1)}>
          ‹
        </button>
        <div className="cal-title">
          <p className="cal-range">{formatWeekRange(days)}</p>
          {offset !== 0 && (
            <button className="cal-this-week" onClick={() => setOffset(0)}>
              Back to this week
            </button>
          )}
        </div>
        <button className="cal-nav" aria-label="Week after" onClick={() => setOffset(offset + 1)}>
          ›
        </button>
      </div>

      {planned === 0 && <p className="cal-empty">Nothing planned this week.</p>}

      <div className="cal-scroll" ref={scrollRef}>
        <div className="cal-grid">
          <div className="cal-corner" />
          {days.map((day) => (
            <div key={day} className={`cal-day ${day === today ? 'is-today' : ''}`}>
              <span className="cal-dow">{shortWeekday(day)}</span>
              <span className="cal-dnum">{dayNumber(day)}</span>
            </div>
          ))}

          {HOURS.map((hour) => (
            <Fragment key={hour}>
              <div className="cal-hour">{String(hour).padStart(2, '0')}:00</div>
              {days.map((day, index) => {
                const items = columns[index].filter(
                  (item) => slotStartHour(item.task.slot) === hour,
                )
                return (
                  <div key={day} className={`cal-cell ${day === today ? 'is-today' : ''}`}>
                    {items.map((item) => (
                      <button
                        key={item.task.id}
                        className={`cal-task ${item.done ? 'is-done' : ''} ${
                          diceId === item.task.id ? 'is-dice' : ''
                        }`}
                        onClick={() => onOpen(item.task)}
                      >
                        {diceId === item.task.id && <span aria-hidden="true">⚄ </span>}
                        {item.task.title}
                      </button>
                    ))}
                  </div>
                )
              })}
            </Fragment>
          ))}
        </div>
      </div>
    </section>
  )
}
