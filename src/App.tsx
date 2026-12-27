import { useEffect, useRef, useState } from 'react'
import type { Slot } from './lib/date'
import { formatDay, relativeDay, SLOTS, SLOT_LABEL } from './lib/date'
import { downloadBackup, parseBackup } from './lib/backup'
import { breakBlocks } from './lib/break'
import { buildDayPlan, clock, readHabits } from './lib/plan'
import type { TaskBlock } from './lib/plan'
import type { DayItem } from './lib/store'
import { isArchived, useSmartTask } from './lib/store'
import type { AppState, Repeat, Task, TaskInput } from './lib/types'
import SettingsSheet from './components/SettingsSheet'
import TaskSheet from './components/TaskSheet'
import WeekCalendar from './components/WeekCalendar'

const VIEW_KEY = 'smarttask.view'

const REPEAT_LABEL: Record<Repeat, string> = {
  none: 'One time',
  halfHourly: 'Every half hour',
  hourly: 'Every hour',
  daily: 'Every day',
  weekly: 'Every week',
  monthly: 'Every month',
  yearly: 'Every year',
}

function count(amount: number, word: string): string {
  return `${amount} ${word}${amount === 1 ? '' : 's'}`
}

export default function App() {
  const app = useSmartTask()
  const [tab, setTab] = useState<'today' | 'tasks'>('today')
  const [sheet, setSheet] = useState<{ task?: Task } | null>(null)
  const [view, setView] = useState<'slots' | 'calendar'>(() =>
    localStorage.getItem(VIEW_KEY) === 'calendar' ? 'calendar' : 'slots',
  )
  const [openSlot, setOpenSlot] = useState<Slot | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  useEffect(() => {
    localStorage.setItem(VIEW_KEY, view)
  }, [view])

  // One calm set of colours for each part of the day. Opening a part of the
  // day shows its colours, so the change is easy to see.
  const themePeriod = view === 'slots' ? (openSlot ?? app.period) : app.period

  useEffect(() => {
    document.documentElement.dataset.period = themePeriod
    const meta = document.querySelector('meta[name="theme-color"]')
    const background = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
    if (meta && background) meta.setAttribute('content', background)
  }, [themePeriod])

  const items = app.tasksForDay(app.today)
  const habits = readHabits(app.completions, app.tasks)
  const plan = buildDayPlan(items, app.diceTask?.id, habits, {
    day: app.today,
    breaks: app.breaks,
    breakPlan: app.breakPlan,
    notBefore: app.minutesNow,
  })
  const done = items.filter((item) => item.done).length
  const moved = items.filter((item) => !item.done && item.task.pushes > 0).length
  const percent = items.length === 0 ? 0 : Math.round((done / items.length) * 100)

  function save(input: TaskInput) {
    if (sheet?.task) app.updateTask(sheet.task.id, input)
    else app.addTask(input)
    setSheet(null)
  }

  function remove() {
    if (sheet?.task) app.deleteTask(sheet.task.id)
    setSheet(null)
  }

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <p className="eyebrow">SmartTask</p>
          <h1>{formatDay(app.today)}</h1>
        </div>
        <div className="topbar-side">
          <button className="week-badge" onClick={() => setSettingsOpen(true)}>
            Settings
          </button>
          <div className="week-badge" title="Week number">
            {app.week.split('-W')[1] ? `Week ${Number(app.week.split('-W')[1])}` : ''}
          </div>
          <p className="clock">
            {clock(app.minutesNow)} · {app.zoneLabel}
          </p>
        </div>
      </header>

      <main>
        {tab === 'today' ? (
          <>
            <div className="view-switch">
              <button
                className={view === 'slots' ? 'is-on' : ''}
                onClick={() => setView('slots')}
              >
                Time slots
              </button>
              <button
                className={view === 'calendar' ? 'is-on' : ''}
                onClick={() => setView('calendar')}
              >
                Calendar
              </button>
            </div>

            <section className="summary">
              <div className="summary-line">
                <strong>
                  {done} of {items.length}
                </strong>
                <span>{items.length === 0 ? 'open' : done === items.length ? 'all clear' : 'done today'}</span>
              </div>
              <div className="bar">
                <div className="bar-fill" style={{ width: `${percent}%` }} />
              </div>
              <p className="hint">
                {moved > 0
                  ? `${moved} task${moved === 1 ? '' : 's'} moved to today. Nothing here is late.`
                  : 'Tasks that miss their day move to the next one. Nothing here is late.'}
              </p>
            </section>

            {app.diceTask && (
              <section className="dice">
                <div className="dice-head">
                  <span className="dice-icon" aria-hidden="true">⚄</span>
                  <div>
                    <p className="dice-title">Dice pick of the week</p>
                    <p className="dice-sub">
                      {app.diceDoneThisWeek
                        ? 'Done this week. Nice.'
                        : 'One random task from your list gets extra pull this week.'}
                    </p>
                  </div>
                </div>
                <div className="dice-task">
                  <button
                    className={`check ${app.diceDoneThisWeek ? 'is-done' : ''}`}
                    aria-label={app.diceDoneThisWeek ? 'Mark as not done' : 'Mark as done'}
                    onClick={() => app.toggleDone(app.diceTask!.id, app.today)}
                  >
                    {app.diceDoneThisWeek ? '✓' : ''}
                  </button>
                  <button className="row-main" onClick={() => setSheet({ task: app.diceTask })}>
                    <span className={`row-title ${app.diceDoneThisWeek ? 'is-done' : ''}`}>
                      {app.diceTask.title}
                    </span>
                    {app.diceTask.description && (
                      <span className="row-desc">{app.diceTask.description}</span>
                    )}
                    <span className="row-meta">
                      {app.diceTask.minutes} min · {SLOT_LABEL[app.diceTask.slot]}
                    </span>
                  </button>
                </div>
              </section>
            )}

            {view === 'slots' ? (
              SLOTS.map((slot) => {
                const isOpen = (openSlot ?? app.period) === slot
                const isNow = app.period === slot
                const slotBlocks = plan.filter((block) => block.slot === slot)
                const slotTasks = slotBlocks.filter((block): block is TaskBlock => block.kind === 'task')
                // The plan's next item may be a task or a break. A done task
                // gives its place to what comes after it.
                const nextBlock = slotBlocks.find(
                  (block) => block.kind === 'rest' || !block.item.done,
                )
                const peek =
                  nextBlock?.kind === 'rest'
                    ? `${nextBlock.label} · ${nextBlock.minutes} min`
                    : nextBlock?.item.task.title
                return (
                  <section
                    className={`slot ${isOpen ? 'is-open' : 'is-closed'} ${
                      isNow ? 'is-now' : ''
                    }`}
                    key={slot}
                  >
                    <button
                      className="slot-head"
                      aria-expanded={isOpen}
                      onClick={() => setOpenSlot(isOpen ? null : slot)}
                    >
                      <span className="slot-name">{SLOT_LABEL[slot]}</span>
                      {isNow && <span className="slot-now">now</span>}
                      {!isOpen && peek && <span className="slot-peek">{peek}</span>}
                      <span className="slot-count">
                        {slotTasks.filter((block) => block.item.done).length}/{slotTasks.length}
                      </span>
                      <span className="slot-caret" aria-hidden="true">
                        {isOpen ? '–' : '+'}
                      </span>
                    </button>
                    {isOpen &&
                      (slotBlocks.length === 0 ? (
                        <p className="slot-empty">Free</p>
                      ) : (
                        <ul className="rows">
                          {slotBlocks.map((block) =>
                            block.kind === 'rest' ? (
                              <li
                                className={`rest-row ${nextBlock === block ? 'is-next' : ''}`}
                                key={`rest-${block.start}`}
                              >
                                {block.label} · {block.minutes} min
                              </li>
                            ) : (
                              <TaskRow
                                key={block.item.task.id}
                                item={block.item}
                                time={clock(block.start)}
                                isNext={nextBlock === block}
                                isDice={app.diceTask?.id === block.item.task.id}
                                isSuggested={block.suggested === true}
                                onToggle={() => app.toggleDone(block.item.task.id, app.today)}
                                onOpen={() => setSheet({ task: block.item.task })}
                                onLater={
                                  block.item.task.repeat === 'none'
                                    ? () => app.sendToTomorrow(block.item.task.id, app.today)
                                    : undefined
                                }
                              />
                            ),
                          )}
                        </ul>
                      ))}
                  </section>
                )
              })
            ) : (
              <WeekCalendar
                today={app.today}
                nowMinutes={app.minutesNow}
                diceId={app.diceTask?.id}
                planForDay={(day) => {
                  // Past days and past hours stay off the week, so the calendar
                  // only shows work that can still be done.
                  if (day < app.today) return []
                  const blocks = buildDayPlan(app.tasksForDay(day), app.diceTask?.id, habits, {
                    day,
                    breaks: app.breaks,
                    breakPlan: app.breakPlan,
                    notBefore: day === app.today ? app.minutesNow : undefined,
                  })
                  if (day > app.today) return blocks
                  return blocks.filter((block) => block.start + block.minutes > app.minutesNow)
                }}
                breaksForDay={(day) => (day < app.today ? [] : breakBlocks(app.breaks, day))}
                onOpen={(task) => setSheet({ task })}
                onToggle={(task, day) => app.toggleDone(task.id, day)}
              />
            )}
          </>
        ) : (
          <TasksView
            tasks={app.tasks.filter((task) => !isArchived(task))}
            today={app.today}
            diceId={app.diceTask?.id}
            onOpen={(task) => setSheet({ task })}
            onToday={app.sendToToday}
            onNew={() => setSheet({})}
            onSaveCopy={() =>
              downloadBackup({
                tasks: app.tasks,
                completions: app.completions,
                dice: app.dice,
                skips: app.skips,
                breaks: app.breaks,
                breakPlan: app.breakPlan,
              })
            }
            onLoadCopy={app.replaceState}
          />
        )}
      </main>

      <nav className="tabs">
        <button className={tab === 'today' ? 'is-on' : ''} onClick={() => setTab('today')}>
          Today
        </button>
        <button className={tab === 'tasks' ? 'is-on' : ''} onClick={() => setTab('tasks')}>
          All tasks
        </button>
        <button className="tab-add" aria-label="New task" onClick={() => setSheet({})}>
          +
        </button>
      </nav>

      {sheet && (
        <TaskSheet
          key={sheet.task?.id ?? 'new'}
          task={sheet.task}
          onSave={save}
          onDelete={sheet.task ? remove : undefined}
          onClose={() => setSheet(null)}
        />
      )}

      {settingsOpen && (
        <SettingsSheet
          breaks={app.breaks}
          breakPlan={app.breakPlan}
          habits={habits}
          onSave={app.saveSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  )
}

interface RowProps {
  item: DayItem
  time: string
  isNext: boolean
  isDice: boolean
  isSuggested: boolean
  onToggle: () => void
  onOpen: () => void
  onLater?: () => void
}

function TaskRow({ item, time, isNext, isDice, isSuggested, onToggle, onOpen, onLater }: RowProps) {
  const { task, done } = item
  return (
    <li
      className={`row ${done ? 'is-done' : ''} ${isNext ? 'is-next' : ''} ${
        isSuggested ? 'is-suggested' : ''
      }`}
    >
      <button
        className={`check ${done ? 'is-done' : ''}`}
        aria-label={done ? 'Mark as not done' : 'Mark as done'}
        onClick={onToggle}
      >
        {done ? '✓' : ''}
      </button>
      <button className="row-main" onClick={onOpen}>
        <span className="row-title">
          {isDice && <span className="dice-mark" aria-hidden="true">⚄</span>}
          {task.title}
        </span>
        {task.description && <span className="row-desc">{task.description}</span>}
        <span className="row-meta">
          {time} · {task.minutes} min
          {task.repeat !== 'none' && ` · ${REPEAT_LABEL[task.repeat]}`}
          {(task.repeat === 'hourly' || task.repeat === 'halfHourly') &&
            item.count > 0 &&
            ` · ${item.count} done`}
          {task.pushes > 0 && ` · moved ${task.pushes}×`}
          {isSuggested && ' · Suggested'}
        </span>
      </button>
      {onLater && (
        <button className="later" aria-label="Move to tomorrow" onClick={onLater}>
          →
        </button>
      )}
    </li>
  )
}

interface TasksViewProps {
  tasks: Task[]
  today: string
  diceId?: string
  onOpen: (task: Task) => void
  onToday: (id: string) => void
  onNew: () => void
  onSaveCopy: () => string
  onLoadCopy: (state: AppState) => void
}

function TasksView({
  tasks,
  today,
  diceId,
  onOpen,
  onToday,
  onNew,
  onSaveCopy,
  onLoadCopy,
}: TasksViewProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState('')
  const [pending, setPending] = useState<AppState | null>(null)

  async function loadFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const next = parseBackup(await file.text())
    if (!next) {
      setPending(null)
      setNote('That file is not a SmartTask backup. Your tasks did not change.')
      return
    }
    setNote('')
    setPending(next)
  }
  const groups = [
    { repeat: 'halfHourly', label: 'Every half hour' },
    { repeat: 'hourly', label: 'Every hour' },
    { repeat: 'daily', label: 'Every day' },
    { repeat: 'weekly', label: 'Every week' },
    { repeat: 'monthly', label: 'Every month' },
    { repeat: 'yearly', label: 'Every year' },
    { repeat: 'none', label: 'One time' },
  ] as const

  return (
    <>
      <section className="summary">
        <div className="summary-line">
          <strong>{tasks.length} task{tasks.length === 1 ? '' : 's'}</strong>
          <span>in your list</span>
        </div>
        <p className="hint">Add only what feels light. A short list is a good list.</p>
      </section>

      {tasks.length === 0 && (
        <section className="empty">
          <p>Your list is empty.</p>
          <button className="primary" onClick={onNew}>
            Add your first task
          </button>
        </section>
      )}

      {groups.map((group) => {
        const groupTasks = tasks.filter((task) => task.repeat === group.repeat)
        if (groupTasks.length === 0) return null
        return (
          <section className="slot" key={group.repeat}>
            <div className="slot-head">
              <h2>{group.label}</h2>
              <span className="slot-count">{groupTasks.length}</span>
            </div>
            <ul className="rows">
              {groupTasks.map((task) => (
                <li className="row" key={task.id}>
                  <button className="row-main" onClick={() => onOpen(task)}>
                    <span className="row-title">
                      {diceId === task.id && <span className="dice-mark" aria-hidden="true">⚄</span>}
                      {task.title}
                    </span>
                    {task.description && <span className="row-desc">{task.description}</span>}
                    <span className="row-meta">
                      {task.minutes} min · {SLOT_LABEL[task.slot]}
                      {task.repeat === 'none' && ` · ${relativeDay(task.dueDate, today)}`}
                      {task.pushes > 0 && ` · moved ${task.pushes}×`}
                    </span>
                  </button>
                  {task.repeat === 'none' && task.dueDate !== today && (
                    <button className="later" aria-label="Move to today" onClick={() => onToday(task.id)}>
                      ↺
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )
      })}

      <section className="backup">
        <h2>Backup</h2>
        <p className="hint">
          Save your tasks to a file, or load them in another browser or on your phone.
        </p>
        <div className="backup-actions">
          <button className="ghost" onClick={() => setNote(`Saved ${onSaveCopy()} to your downloads.`)}>
            Save a copy
          </button>
          <button className="ghost" onClick={() => fileRef.current?.click()}>
            Load a copy
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={loadFile}
          />
        </div>

        {pending && (
          <div className="backup-ask">
            <p>
              This file has {count(pending.tasks.length, 'task')}. Loading it replaces your{' '}
              {count(tasks.length, 'task')}.
            </p>
            <div className="backup-actions">
              <button
                className="primary"
                onClick={() => {
                  onLoadCopy(pending)
                  setNote(`Loaded ${count(pending.tasks.length, 'task')}.`)
                  setPending(null)
                }}
              >
                Load and replace
              </button>
              <button
                className="ghost"
                onClick={() => {
                  setPending(null)
                  setNote('Nothing loaded.')
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {note && <p className="backup-note">{note}</p>}
      </section>
    </>
  )
}
