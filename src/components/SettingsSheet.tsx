import { useState } from 'react'
import { ALL_DAYS, WHOLE_DAY, breakText, cleanBreak, cleanBreakPlan, daysText } from '../lib/break'
import { SLOT_LABEL, WEEKDAY_SHORT, dayKey } from '../lib/date'
import { bestSlot, oftenMissed, type Habits } from '../lib/plan'
import type { BreakPlan, FixedBreak } from '../lib/types'

interface Draft {
  label: string
  days: number[]
  allDay: boolean
  from: string
  to: string
  dated: boolean
  dateFrom: string
  dateTo: string
}

function toMinutes(text: string): number {
  const [hour, minute] = text.split(':').map(Number)
  if (!Number.isFinite(hour)) return 0
  return Math.max(0, Math.min(WHOLE_DAY, (hour || 0) * 60 + (minute || 0)))
}

function emptyDraft(today: string): Draft {
  return {
    label: '',
    days: [...ALL_DAYS],
    allDay: false,
    from: '12:00',
    to: '13:00',
    dated: false,
    dateFrom: today,
    dateTo: today,
  }
}

function NumberField({
  label,
  value,
  max,
  onChange,
}: {
  label: string
  value: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <label className="range-field">
      <span>{label}</span>
      <input
        type="number"
        min={0}
        max={max}
        inputMode="numeric"
        value={value}
        onChange={(event) =>
          onChange(Math.min(max, Math.max(0, Math.round(Number(event.target.value) || 0))))
        }
      />
    </label>
  )
}

interface Props {
  breaks: FixedBreak[]
  breakPlan: BreakPlan
  habits: Habits
  onSave: (breaks: FixedBreak[], breakPlan: BreakPlan) => void
  onClose: () => void
}

export default function SettingsSheet({ breaks, breakPlan, habits, onSave, onClose }: Props) {
  const today = dayKey(new Date())
  const [list, setList] = useState<FixedBreak[]>(breaks)
  const [plan, setPlan] = useState<BreakPlan>(breakPlan)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [note, setNote] = useState('')

  const goodPart = bestSlot(habits)
  const missedCount = oftenMissed(habits)

  function addDraft() {
    if (!draft) return
    const offer = cleanBreak({
      id: crypto.randomUUID(),
      label: draft.label || 'Break',
      days: draft.days,
      from: draft.allDay ? 0 : toMinutes(draft.from),
      to: draft.allDay ? WHOLE_DAY : toMinutes(draft.to),
      dateFrom: draft.dated ? draft.dateFrom : undefined,
      dateTo: draft.dated ? draft.dateTo : undefined,
    })
    if (!offer) {
      setNote('The end must come after the start.')
      return
    }
    setList([...list, offer])
    setDraft(null)
    setNote('')
  }

  function remove(id: string) {
    setList(list.filter((offer) => offer.id !== id))
  }

  function save() {
    onSave(list, cleanBreakPlan(plan))
    onClose()
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-grip" />
        <h2>Settings</h2>

        <section className="settings-part">
          <h3>Breaks in your day</h3>
          <p className="field-hint">
            Mark the times you are busy: work, lunch, a day off, a holiday. The app keeps tasks out
            of these times.
          </p>

          {list.length > 0 && (
            <ul className="break-list">
              {list.map((offer) => (
                <li className="break-item" key={offer.id}>
                  <div>
                    <strong>{offer.label}</strong>
                    <span>{breakText(offer)}</span>
                  </div>
                  <button className="later" aria-label="Remove break" onClick={() => remove(offer.id)}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}

          {draft ? (
            <div className="break-form">
              <label className="field">
                <span className="field-label">What is it?</span>
                <input
                  autoFocus
                  value={draft.label}
                  maxLength={40}
                  placeholder="Work"
                  onChange={(event) => setDraft({ ...draft, label: event.target.value })}
                />
              </label>

              <div className="field">
                <span className="field-label">Days</span>
                <div className="chips chips-wrap">
                  {WEEKDAY_SHORT.map((name, index) => (
                    <button
                      type="button"
                      key={name}
                      className={`chip chip-small ${draft.days.includes(index) ? 'is-on' : ''}`}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          days: draft.days.includes(index)
                            ? draft.days.filter((day) => day !== index)
                            : [...draft.days, index].sort((a, b) => a - b),
                        })
                      }
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <p className="field-hint">{daysText(draft.days)}</p>
              </div>

              <div className="field">
                <span className="field-label">Time</span>
                <div className="chips chips-wrap">
                  <button
                    type="button"
                    className={`chip chip-small ${draft.allDay ? 'is-on' : ''}`}
                    onClick={() => setDraft({ ...draft, allDay: !draft.allDay })}
                  >
                    The whole day
                  </button>
                </div>
                {!draft.allDay && (
                  <div className="window-row">
                    <input
                      type="time"
                      value={draft.from}
                      onChange={(event) => setDraft({ ...draft, from: event.target.value })}
                    />
                    <span className="window-to">to</span>
                    <input
                      type="time"
                      value={draft.to}
                      onChange={(event) => setDraft({ ...draft, to: event.target.value })}
                    />
                  </div>
                )}
              </div>

              <div className="field">
                <span className="field-label">When</span>
                <div className="chips chips-wrap">
                  <button
                    type="button"
                    className={`chip chip-small ${draft.dated ? '' : 'is-on'}`}
                    onClick={() => setDraft({ ...draft, dated: false })}
                  >
                    Every week
                  </button>
                  <button
                    type="button"
                    className={`chip chip-small ${draft.dated ? 'is-on' : ''}`}
                    onClick={() => setDraft({ ...draft, dated: true })}
                  >
                    Only these dates
                  </button>
                </div>
                {draft.dated && (
                  <div className="window-row">
                    <input
                      type="date"
                      value={draft.dateFrom}
                      onChange={(event) => setDraft({ ...draft, dateFrom: event.target.value })}
                    />
                    <span className="window-to">to</span>
                    <input
                      type="date"
                      value={draft.dateTo}
                      onChange={(event) => setDraft({ ...draft, dateTo: event.target.value })}
                    />
                  </div>
                )}
              </div>

              <div className="sheet-actions">
                <button type="button" className="ghost" onClick={() => setDraft(null)}>
                  Cancel
                </button>
                <button type="button" className="primary" onClick={addDraft}>
                  Add break
                </button>
              </div>
            </div>
          ) : (
            <button
              className="ghost break-add"
              onClick={() => {
                setNote('')
                setDraft(emptyDraft(today))
              }}
            >
              + Add a break
            </button>
          )}

          {note && <p className="backup-note">{note}</p>}
        </section>

        <section className="settings-part">
          <h3>Breaks between tasks</h3>
          <p className="field-hint">
            How many breaks the app adds in a day, and how long each one is.
          </p>
          <div className="range-row">
            <NumberField
              label="At least"
              value={plan.minCount}
              max={8}
              onChange={(minCount) =>
                setPlan({ ...plan, minCount, maxCount: Math.max(plan.maxCount, minCount) })
              }
            />
            <NumberField
              label="At most"
              value={plan.maxCount}
              max={8}
              onChange={(maxCount) =>
                setPlan({ ...plan, maxCount, minCount: Math.min(plan.minCount, maxCount) })
              }
            />
            <span className="range-word">a day</span>
          </div>
          <div className="range-row">
            <NumberField
              label="Short"
              value={plan.minMinutes}
              max={120}
              onChange={(minMinutes) =>
                setPlan({ ...plan, minMinutes, maxMinutes: Math.max(plan.maxMinutes, minMinutes) })
              }
            />
            <NumberField
              label="Long"
              value={plan.maxMinutes}
              max={120}
              onChange={(maxMinutes) =>
                setPlan({ ...plan, maxMinutes, minMinutes: Math.min(plan.minMinutes, maxMinutes) })
              }
            />
            <span className="range-word">minutes</span>
          </div>
        </section>

        <section className="settings-part">
          <h3>What the app learned</h3>
          <p className="field-hint">
            {goodPart
              ? `You finish most tasks in the ${SLOT_LABEL[goodPart].toLowerCase()}.`
              : 'A few done marks will show the times that work best for you.'}
          </p>
          <p className="field-hint">
            {missedCount > 0
              ? `${missedCount} task${missedCount === 1 ? '' : 's'} you often miss can take the place of one you finish well, when a part of the day is full.`
              : 'Tasks you often miss will get a suggested place when a part of the day is full.'}
          </p>
        </section>

        <div className="sheet-actions">
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={save}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
