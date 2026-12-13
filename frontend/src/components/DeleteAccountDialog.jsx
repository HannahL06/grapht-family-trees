import { useState } from 'react'
import { deleteAccount, errorMessage } from '../api/auth'
import { Button, Dialog, TextField } from './ui'

/**
 * Deleting an account can't be undone, so it asks for the email and password
 * again; the server checks both. The email isn't filled in or shown here.
 */
export default function DeleteAccountDialog({ onDeleted, onClose }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function onSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await deleteAccount(email, password)
      onDeleted()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog title="Delete your account?" onClose={onClose}>
      <p className="mb-5 text-sm leading-relaxed text-muted">
        This permanently deletes your account, all your trees and everyone in them, and the messages
        you sent us. This cannot be undone.
      </p>
      <form onSubmit={onSubmit} className="grid gap-4">
        <TextField
          label="Email"
          type="email"
          autoComplete="off"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="soft" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!email || !password || busy}>
            {busy ? 'Deleting…' : 'Delete account'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
