import { useEffect, useMemo, useRef, useState } from 'react'
import { addDays, dayNumber, formatWeekRange, shortWeekday, weekDays } from '../lib/date'
import type { BreakBlock } from '../lib/break'
import { clock, nextOnly } from '../lib/plan'
import type { Block } from '../lib/plan'
import type { Task } from '../lib/types'

const START_HOUR = 6
const END_HOUR = 22
/** Keep in step with the 64px row in index.css. */
const HOUR_HEIGHT = 64
const HOURS = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, index) => START_HOUR + index)
const COLUMN_HEIGHT = HOURS.length * HOUR_HEIGHT
const PIXELS_PER_MINUTE = HOUR_HEIGHT / 60
const START_MINUTE = START_HOUR * 60

interface Props {
  today: string
  nowMinutes: number
  diceId?: string
  planForDay: (day: string) => Block[]
  /** Breaks the user set, drawn behind the tasks. */
  breaksForDay?: (day: string) => BreakBlock[]
  onOpen: (task: Task) => void
  /** Mark a task done, or not done, from the calendar. */
  onToggle?: (task: Task, day: string) => void
}

export default function WeekCalendar({
  today,
  nowMinutes,
  diceId,
  planForDay,
  breaksForDay,
  onOpen,
  onToggle,
}: Props) {
  const [offset, setOffset] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const days = useMemo(() => weekDays(addDays(today, offset * 7)), [today, offset])
  // Each task shows at its next time only, so the week stays light.
  const plans = nextOnly(days.map((day) => planForDay(day)))
  const planned = plans.reduce((total, blocks) => total + blocks.length, 0)

  // On a phone the week is wider than the screen, so bring today into view.
  useEffect(() => {
    const container = scrollRef.current
    const index = days.indexOf(today)
    if (!container || index < 0) return
    const width = container.querySelector<HTMLElement>('.cal-day')?.offsetWidth ?? 92
    const hourColumn = 44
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

          <div className="cal-hours" style={{ height: COLUMN_HEIGHT }}>
            {HOURS.map((hour) => (
              <span key={hour} style={{ top: (hour - START_HOUR) * HOUR_HEIGHT + 2 }}>
                {clock(hour * 60)}
              </span>
            ))}
          </div>

          {days.map((day, index) => (
            <div
              key={day}
              className={`cal-col ${day === today ? 'is-today' : ''}`}
              style={{ height: COLUMN_HEIGHT }}
            >
              {(breaksForDay?.(day) ?? []).map((span, position) => {
                // A break may start before the grid or run past it.
                const end = Math.min(span.to, START_MINUTE + COLUMN_HEIGHT / PIXELS_PER_MINUTE)
                const top = Math.max(0, (span.from - START_MINUTE) * PIXELS_PER_MINUTE)
                const height = (end - Math.max(span.from, START_MINUTE)) * PIXELS_PER_MINUTE
                if (height <= 0) return null
                return (
                  <div
                    key={`fixed-${position}`}
                    className="cal-fixed"
                    style={{ top, height }}
                    title={`${span.label}, ${clock(span.from)} to ${clock(span.to)}`}
                  >
                    <span>{span.label}</span>
                  </div>
                )
              })}

              {plans[index].map((block, position) => {
                // Long days can run past 22:00, so keep every block inside the grid.
                const top = Math.min(
                  Math.max(0, (block.start - START_MINUTE) * PIXELS_PER_MINUTE),
                  COLUMN_HEIGHT - 14,
                )
                const height = Math.min(
                  Math.max(block.minutes * PIXELS_PER_MINUTE, 14),
                  COLUMN_HEIGHT - top,
                )

                if (block.kind === 'rest') {
                  return (
                    <div
                      key={`rest-${position}`}
                      className="cal-rest"
                      style={{ top, height }}
                      title={`${block.label}, ${block.minutes} min`}
                    >
                      <span>{block.minutes}m</span>
                    </div>
                  )
                }

                const { task, done } = block.item
                const compact = height < 30
                return (
                  <div
                    key={task.id}
                    className={`cal-block ${done ? 'is-done' : ''} ${
                      diceId === task.id ? 'is-dice' : ''
                    } ${block.suggested ? 'is-suggested' : ''} ${compact ? 'is-compact' : ''}`}
                    style={{ top, height }}
                  >
                    <button className="cal-open" onClick={() => onOpen(task)}>
                      {compact ? (
                        <span className="cal-block-title">
                          {diceId === task.id && '⚄ '}
                          {block.suggested && '◆ '}
                          {task.title}
                        </span>
                      ) : (
                        <>
                          <span className="cal-block-time">
                            {clock(block.start)}
                            {diceId === task.id && ' ⚄'}
                          </span>
                          <span className="cal-block-title">
                            {block.suggested && '◆ '}
                            {task.title}
                          </span>
                        </>
                      )}
                    </button>
                    {onToggle && day === today && (
                      <button
                        className={`cal-check ${done ? 'is-done' : ''}`}
                        aria-label={done ? 'Mark as not done' : 'Mark as done'}
                        onClick={() => onToggle(task, day)}
                      >
                        <span className="cal-check-dot">{done ? '✓' : ''}</span>
                      </button>
                    )}
                  </div>
                )
              })}

              {day === today &&
                nowMinutes >= START_MINUTE &&
                nowMinutes <= START_MINUTE + COLUMN_HEIGHT / PIXELS_PER_MINUTE && (
                  <div
                    className="cal-now"
                    style={{ top: (nowMinutes - START_MINUTE) * PIXELS_PER_MINUTE }}
                    aria-hidden="true"
                  />
                )}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
