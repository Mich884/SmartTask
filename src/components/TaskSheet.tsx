import { useState } from 'react'
import { SLOTS, SLOT_HINT, SLOT_LABEL } from '../lib/date'
import type { Repeat, Slot, Task, TaskInput } from '../lib/types'

const REPEAT_OPTIONS: { value: Repeat; label: string }[] = [
  { value: 'none', label: 'One time' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
]

const MINUTES = [5, 15, 30, 45, 60]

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

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    onSave({ title, description, minutes, slot, repeat })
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
            maxLength={300}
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
                onClick={() => setRepeat(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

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
