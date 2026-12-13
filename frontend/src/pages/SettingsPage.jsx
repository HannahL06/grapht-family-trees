import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { errorMessage, getMe, logout, updateMe } from '../api/auth'
import ChangePasswordDialog from '../components/ChangePasswordDialog'
import DeleteAccountDialog from '../components/DeleteAccountDialog'
import EditableSetting from '../components/EditableSetting'
import { AppShell, Button, PillToggle } from '../components/ui'
import { useTheme } from '../theme'

const sectionTitle = 'mb-1 text-xs font-bold tracking-[0.08em] text-muted uppercase'

/** A ruled "label ... control" row; add new settings as more <Setting> rows. */
function Setting({ label, hint, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-rule py-[18px]">
      <div>
        <div className="text-base">{label}</div>
        {hint && <div className="mt-1 text-[13px] text-muted">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

export default function SettingsPage() {
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()
  const [me, setMe] = useState(null)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [changingPassword, setChangingPassword] = useState(false)
  const [passwordChanged, setPasswordChanged] = useState(false)

  useEffect(() => {
    getMe()
      .then(setMe)
      .catch((err) => setError(errorMessage(err)))
  }, [])

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <AppShell>
      <h1 className="mb-9 font-display text-5xl leading-none font-medium tracking-[-0.01em]">
        Settings
      </h1>

      <section className="mb-12 max-w-2xl">
        <h2 className={sectionTitle}>Account</h2>
        {error && (
          <p role="alert" className="py-4 text-sm">
            {error}
          </p>
        )}
        <EditableSetting
          label="Name"
          autoComplete="name"
          value={me?.name}
          onSave={async (name) => setMe(await updateMe({ name }))}
        />
        <EditableSetting
          label="Email"
          type="email"
          autoComplete="email"
          value={me?.email}
          onSave={async (email) => setMe(await updateMe({ email }))}
        />
        <Setting label="Password" hint={passwordChanged ? 'Your password was changed.' : undefined}>
          <Button
            variant="soft"
            onClick={() => {
              setPasswordChanged(false)
              setChangingPassword(true)
            }}
          >
            Change password
          </Button>
        </Setting>
        <Setting label="Log out" hint="Sign out of Grapht on this device.">
          <Button variant="soft" onClick={handleLogout}>
            Log out
          </Button>
        </Setting>
        <Setting label="Delete account" hint="Permanently removes your account and your trees.">
          <Button variant="soft" disabled={!me} onClick={() => setDeleting(true)}>
            Delete account
          </Button>
        </Setting>
        <Link to="/contact" className="inline-block py-[18px] text-base text-accent">
          Contact us
        </Link>
      </section>

      <section className="max-w-2xl">
        <h2 className={sectionTitle}>Appearance</h2>
        <Setting label="Theme" hint="Saved on this device.">
          <PillToggle
            label="Theme"
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </Setting>
      </section>

      {changingPassword && (
        <ChangePasswordDialog
          onChanged={() => setPasswordChanged(true)}
          onClose={() => setChangingPassword(false)}
        />
      )}
      {deleting && (
        <DeleteAccountDialog
          onDeleted={() => navigate('/', { replace: true })}
          onClose={() => setDeleting(false)}
        />
      )}
    </AppShell>
  )
}
