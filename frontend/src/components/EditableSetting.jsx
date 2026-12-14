import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { Button, TextField } from './ui'

/** A settings row that shows a value and can switch to editing it in place. */
export default function EditableSetting({ label, value, onSave, needsPassword = false, ...inputProps }) {
  const [draft, setDraft] = useState(null) // null = not editing
  const [error, setError] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  function stopEditing() {
    setDraft(null)
    setPassword('')
    setError('')
  }

  async function onSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onSave(draft, password)
      stopEditing()
    } catch (err) {
      setError(errorMessage(err))
    }
    setBusy(false)
  }

  return (
    <div className="border-b border-rule py-[18px]">
      {draft === null ? (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="text-base">{label}</div>
          <div className="flex items-center gap-4">
            <span className="text-base break-all">{value ?? '—'}</span>
            <Button
              variant="soft"
              aria-label={`Edit ${label.toLowerCase()}`}
              disabled={value === undefined}
              onClick={() => setDraft(value)}
            >
              Edit
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
          <TextField
            label={label}
            className="min-w-48 flex-1"
            required
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            {...inputProps}
          />
          {needsPassword && (
            <TextField
              label="Current password"
              type="password"
              autoComplete="current-password"
              className="min-w-48 flex-1"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
          <Button variant="soft" onClick={stopEditing}>
            Cancel
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm">
          {error}
        </p>
      )}
    </div>
  )
}
