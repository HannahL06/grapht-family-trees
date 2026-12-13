import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { sendContactMessage } from '../api/contact'
import { AccentRule, AppShell, Button, Card, TextArea } from '../components/ui'

export default function ContactPage() {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await sendContactMessage(message)
      setMessage('')
      setSent(true)
    } catch (err) {
      setError(errorMessage(err))
    }
    setBusy(false)
  }

  return (
    <AppShell>
      <Card className="mx-auto max-w-lg">
        <AccentRule className="mb-4" />
        <h1 className="mb-6 font-display text-4xl leading-none font-medium">Contact us</h1>
        {sent ? (
          <>
            <p role="status" className="mb-6">
              Thank you. Your message has been received.
            </p>
            <Button variant="soft" onClick={() => setSent(false)}>
              Send another
            </Button>
          </>
        ) : (
          <form onSubmit={onSubmit} className="grid gap-4">
            <TextArea
              label="Message"
              rows={6}
              required
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            {error && (
              <p role="alert" className="text-ink">
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? 'Sending…' : 'Send message'}
            </Button>
          </form>
        )}
      </Card>
    </AppShell>
  )
}
