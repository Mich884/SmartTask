import { useState } from 'react'
import { dayKey, SLOTS, SLOT_HINT, SLOT_LABEL, WEEKDAY_SHORT } from '../lib/date'
import { STEP_UNITS, UNIT_LABEL, repeatStep, stepText } from '../lib/step'
import { daysText } from '../lib/break'
import {
  MONTH_NAMES,
  defaultWindow,
  windowText,
  windowUnit,
  type WindowUnit,
} from '../lib/window'
import type {
  FinishMode,
  Repeat,
  Slot,
  Step,
  StepUnit,
  Task,
  TaskInput,
  Window,
} from '../lib/types'

const REPEAT_OPTIONS: { value: Repeat; label: string }[] = [
  { value: 'none', label: 'One time' },
  { value: 'halfHourly', label: 'Every half hour' },
  { value: 'hourly', label: 'Every hour' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
  { value: 'yearly', label: 'Every year' },
]

/** A one time task has no day to come back to, so only days and longer. */
const DAY_UNITS: StepUnit[] = ['day', 'week', 'month']

const MINUTES = [5, 15, 30, 45, 60]

const DAYS = Array.from({ length: 31 }, (_, index) => index + 1)

/** One end of a date range, written the way the repeat counts days. */
function WindowEnd({
  unit,
  value,
  onChange,
}: {
  unit: WindowUnit
  value: number
  onChange: (value: number) => void
}) {
  if (unit === 'weekday') {
    return (
      <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {WEEKDAY_SHORT.map((name, index) => (
          <option key={name} value={index}>
            {name}
          </option>
        ))}
      </select>
    )
  }
  if (unit === 'dayOfMonth') {
    return (
      <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {DAYS.map((day) => (
          <option key={day} value={day}>
            {day}
          </option>
        ))}
      </select>
    )
  }
  return (
    <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
      {MONTH_NAMES.flatMap((name, month) =>
        DAYS.map((day) => (
          <option key={month * 100 + day} value={month * 100 + day}>
            {day} {name}
          </option>
        )),
      )}
    </select>
  )
}

function sameStep(a: Step, b: Step): boolean {
  return a.amount === b.amount && a.unit === b.unit
}

interface StepFieldProps {
  label: string
  step: Step
  units: StepUnit[]
  onChange: (step: Step) => void
}

function StepField({ label, step, units, onChange }: StepFieldProps) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="step-row">
        <input
          type="number"
          min={1}
          max={99}
          inputMode="numeric"
          value={step.amount}
          onChange={(event) =>
            onChange({ ...step, amount: Math.min(99, Math.max(1, Number(event.target.value) || 1)) })
          }
        />
        <select
          value={step.unit}
          onChange={(event) => onChange({ ...step, unit: event.target.value as StepUnit })}
        >
          {units.map((unit) => (
            <option key={unit} value={unit}>
              {UNIT_LABEL[unit]}
              {step.amount === 1 ? '' : 's'}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}

interface Props {
  task?: Task
  onSave: (input: TaskInput) => void
  onDelete?: () => void
  onClose: () => void
}

export default function TaskSheet({ task, onSave, onDelete, onClose }: Props) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [minutes, setMinutes] = useState(task?.minutes ?? 15)
  const [slot, setSlot] = useState<Slot>(task?.slot ?? 'morning')
  const [repeat, setRepeat] = useState<Repeat>(task?.repeat ?? 'none')
  const [doneStep, setDoneStep] = useState<Step>(task?.doneStep ?? repeatStep(task?.repeat ?? 'none'))
  const [missStep, setMissStep] = useState<Step>(task?.missStep ?? repeatStep(task?.repeat ?? 'none'))
  const [finishMode, setFinishMode] = useState<FinishMode>(task?.finishMode ?? 'complete')
  const today = dayKey(new Date())
  const [dated, setDated] = useState(Boolean(task?.window))
  const [dates, setDates] = useState<Window>(
    task?.window ?? defaultWindow(task?.repeat ?? 'none', today),
  )
  const [days, setDays] = useState<number[]>(task?.days ?? [])
  const datesUnit = windowUnit(repeat)

  /** A new repeat resets the steps only if they were still the plain ones. */
  function chooseRepeat(next: Repeat) {
    const before = repeatStep(repeat)
    const after = repeatStep(next)
    if (sameStep(doneStep, before)) setDoneStep(after)
    if (sameStep(missStep, before)) setMissStep(after)
    // A range counts days differently, so start a fresh one.
    if (dated && windowUnit(next) !== datesUnit) setDates(defaultWindow(next, today))
    if (next === 'none') setDated(false)
    setRepeat(next)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    onSave({
      title,
      description,
      minutes,
      slot,
      repeat,
      doneStep,
      missStep,
      window: dated && datesUnit ? dates : undefined,
      days: repeat === 'none' ? undefined : days,
      finishMode: repeat === 'none' ? finishMode : undefined,
    })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" onClick={(event) => event.stopPropagation()} onSubmit={submit}>
        <div className="sheet-grip" />
        <h2>{task ? 'Edit task' : 'New task'}</h2>

        <label className="field">
          <span className="field-label">What is it?</span>
          <input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Water the plants"
            maxLength={80}
          />
        </label>

        <label className="field">
          <span className="field-label">Details (optional)</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Fill the blue can, not the green one"
            rows={3}
            maxLength={1500}
          />
        </label>

        <div className="field">
          <span className="field-label">Time slot</span>
          <div className="chips">
            {SLOTS.map((option) => (
              <button
                type="button"
                key={option}
                className={`chip ${slot === option ? 'is-on' : ''}`}
                onClick={() => setSlot(option)}
              >
                {SLOT_LABEL[option]}
                <small>{SLOT_HINT[option]}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field-label">How long?</span>
          <div className="chips chips-wrap">
            {MINUTES.map((option) => (
              <button
                type="button"
                key={option}
                className={`chip chip-small ${minutes === option ? 'is-on' : ''}`}
                onClick={() => setMinutes(option)}
              >
                {option} min
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field-label">How often?</span>
          <div className="chips chips-wrap">
            {REPEAT_OPTIONS.map((option) => (
              <button
                type="button"
                key={option.value}
                className={`chip chip-small ${repeat === option.value ? 'is-on' : ''}`}
                onClick={() => chooseRepeat(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {repeat !== 'none' && (
          <div className="field">
            <span className="field-label">Days it can show</span>
            <div className="chips chips-wrap">
              <button
                type="button"
                className={`chip chip-small ${days.length === 0 ? 'is-on' : ''}`}
                onClick={() => setDays([])}
              >
                Any day
              </button>
              {WEEKDAY_SHORT.map((name, index) => (
                <button
                  type="button"
                  key={name}
                  className={`chip chip-small ${days.includes(index) ? 'is-on' : ''}`}
                  onClick={() =>
                    setDays((current) =>
                      current.includes(index)
                        ? current.filter((day) => day !== index)
                        : [...current, index].sort((a, b) => a - b),
                    )
                  }
                >
                  {name}
                </button>
              ))}
            </div>
            <p className="field-hint">
              {days.length === 0
                ? 'It can show on any day.'
                : `It only shows on ${daysText(days)}.`}
            </p>
          </div>
        )}

        {datesUnit && (
          <div className="field">
            <span className="field-label">Dates</span>
            <div className="chips">
              <button
                type="button"
                className={`chip chip-small ${dated ? '' : 'is-on'}`}
                onClick={() => setDated(false)}
              >
                Any day
              </button>
              <button
                type="button"
                className={`chip chip-small ${dated ? 'is-on' : ''}`}
                onClick={() => {
                  setDates(defaultWindow(repeat, today))
                  setDated(true)
                }}
              >
                Only a set range
              </button>
            </div>
            {dated && (
              <>
                <div className="window-row">
                  <WindowEnd
                    unit={datesUnit}
                    value={dates.from}
                    onChange={(from) => setDates({ ...dates, from })}
                  />
                  <span className="window-to">to</span>
                  <WindowEnd
                    unit={datesUnit}
                    value={dates.to}
                    onChange={(to) => setDates({ ...dates, to })}
                  />
                </div>
                <p className="field-hint">Shows only from {windowText(dates, repeat)}.</p>
              </>
            )}
          </div>
        )}

        {repeat !== 'none' && (
          <StepField
            label="When you finish it"
            step={doneStep}
            units={STEP_UNITS}
            onChange={setDoneStep}
          />
        )}

        {repeat === 'none' && (
          <div className="field">
            <span className="field-label">When you finish it</span>
            <div className="chips chips-wrap">
              <button
                type="button"
                className={`chip chip-small ${finishMode === 'complete' ? 'is-on' : ''}`}
                onClick={() => setFinishMode('complete')}
              >
                Complete it
              </button>
              <button
                type="button"
                className={`chip chip-small ${finishMode === 'keep' ? 'is-on' : ''}`}
                onClick={() => setFinishMode('keep')}
              >
                Keep it on the list
              </button>
            </div>
            <p className="field-hint">
              {finishMode === 'complete'
                ? 'It leaves your list and stays in your done history. It will not roll over.'
                : 'It stays on your list, marked done. It will not roll over.'}
            </p>
          </div>
        )}

        <StepField
          label="When you miss it"
          step={missStep}
          units={repeat === 'none' ? DAY_UNITS : STEP_UNITS}
          onChange={setMissStep}
        />

        <p className="field-hint">
          {repeat === 'none'
            ? `A missed task moves on by ${stepText(missStep)}. A finished task does not.`
            : `Done: back after ${stepText(doneStep)}. Missed: moves on by ${stepText(missStep)}.`}
        </p>

        <div className="sheet-actions">
          {onDelete && (
            <button type="button" className="ghost danger" onClick={onDelete}>
              Delete
            </button>
          )}
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!title.trim()}>
            Save
          </button>
        </div>
      </form>
    </div>
  )
}
