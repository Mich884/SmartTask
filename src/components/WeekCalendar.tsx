import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { addDays, dayNumber, formatWeekRange, shortWeekday, weekDays } from '../lib/date'
import type { BreakBlock } from '../lib/break'
import { clock, nextOnly } from '../lib/plan'
import type { Block, TaskBlock } from '../lib/plan'
import type { Task } from '../lib/types'

/** How long a finger stays down before a release shows the time note. */
const HOLD_MS = 450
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
  const [tip, setTip] = useState<Tip | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const holdRef = useRef<{
    timer: number
    fired: boolean
    taskId: string
    x: number
    y: number
    show: () => void
  } | null>(null)
  // The click that follows a long press must not open the task.
  const skipClick = useRef<{ taskId: string; until: number } | null>(null)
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

  function showTip(el: HTMLElement, task: Task, block: TaskBlock) {
    const rect = el.getBoundingClientRect()
    const above = rect.top > 96
    setTip({
      key: `${task.id}@${block.start}`,
      title: task.title,
      time: `${clock(block.start)} – ${clock(block.start + block.minutes)}`,
      minutes: block.minutes,
      x: rect.left + rect.width / 2,
      y: above ? rect.top : rect.bottom,
      above,
    })
  }

  function cancelHold() {
    const hold = holdRef.current
    if (hold) window.clearTimeout(hold.timer)
    holdRef.current = null
  }

  function startHold(e: React.PointerEvent<HTMLDivElement>, task: Task, block: TaskBlock) {
    if (e.pointerType === 'mouse') return
    if ((e.target as HTMLElement).closest('.cal-check')) return
    cancelHold()
    const el = e.currentTarget
    const x = e.clientX
    const y = e.clientY
    const timer = window.setTimeout(() => {
      // The hold is long enough now, so the release will show the note.
      if (holdRef.current) holdRef.current.fired = true
    }, HOLD_MS)
    holdRef.current = {
      timer,
      fired: false,
      taskId: task.id,
      x,
      y,
      show: () => showTip(el, task, block),
    }
  }

  function moveHold(e: React.PointerEvent<HTMLDivElement>) {
    const hold = holdRef.current
    if (!hold) return
    // A finger that slides is scrolling, not holding.
    if (Math.abs(e.clientX - hold.x) > 10 || Math.abs(e.clientY - hold.y) > 10) cancelHold()
  }

  function endHold() {
    const hold = holdRef.current
    if (!hold) return
    window.clearTimeout(hold.timer)
    holdRef.current = null
    if (!hold.fired) return
    // The release shows the note, so the click after it must not open the task.
    skipClick.current = { taskId: hold.taskId, until: Date.now() + 700 }
    hold.show()
  }

  function openTask(task: Task) {
    const skip = skipClick.current
    if (skip && skip.taskId === task.id && Date.now() < skip.until) {
      skipClick.current = null
      return
    }
    setTip(null)
    onOpen(task)
  }

  useEffect(() => () => cancelHold(), [])

  // Switching weeks removes a note that no longer points at a task.
  useEffect(() => {
    setTip(null)
  }, [days])

  // A note shown by touch closes when the user taps elsewhere or resizes.
  useEffect(() => {
    if (!tip) return
    function onDown(e: PointerEvent) {
      const target = e.target as HTMLElement | null
      if (e.pointerType === 'mouse' && target?.closest('.cal-block')) return
      setTip(null)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setTip(null)
    }
    function onResize() {
      setTip(null)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [tip])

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

      <div className="cal-scroll" ref={scrollRef} onScroll={() => setTip(null)}>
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
                    // Hover on a laptop, or hold and release on a phone,
                    // shows the full name and the exact time.
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'mouse') showTip(e.currentTarget, task, block)
                    }}
                    onPointerLeave={(e) => {
                      if (e.pointerType === 'mouse') setTip(null)
                    }}
                    onPointerDown={(e) => startHold(e, task, block)}
                    onPointerMove={moveHold}
                    onPointerUp={endHold}
                    onPointerCancel={cancelHold}
                    onContextMenu={(e) => {
                      if (holdRef.current) e.preventDefault()
                    }}
                  >
                    <button className="cal-open" onClick={() => openTask(task)}>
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

      {tip && createPortal(<CalTip key={tip.key} tip={tip} />, document.body)}
    </section>
  )
}

interface Tip {
  key: string
  title: string
  /** Exact start and end on the clock, for example "09:15 – 09:30". */
  time: string
  minutes: number
  /** Viewport point the note points at. */
  x: number
  y: number
  above: boolean
}

/** A small note with the full task name and its exact time. */
function CalTip({ tip }: { tip: Tip }) {
  const ref = useRef<HTMLDivElement>(null)
  const [left, setLeft] = useState(tip.x)
  const [place, setPlace] = useState({ top: tip.above ? tip.y - 8 : tip.y + 8, above: tip.above })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const pad = 8
    const half = el.offsetWidth / 2
    // Keep the note on the screen, even when the block is near an edge.
    setLeft(Math.min(Math.max(tip.x, pad + half), window.innerWidth - pad - half))
    const above = tip.above && tip.y - el.offsetHeight - 8 >= pad
    setPlace({ top: above ? tip.y - 8 : tip.y + 8, above })
  }, [tip])

  return (
    <div
      ref={ref}
      role="tooltip"
      className={`cal-tip ${place.above ? '' : 'is-below'}`}
      style={{ left, top: place.top }}
    >
      <span className="cal-tip-title">{tip.title}</span>
      <span className="cal-tip-time">
        {tip.time} · {tip.minutes} min
      </span>
    </div>
  )
}
